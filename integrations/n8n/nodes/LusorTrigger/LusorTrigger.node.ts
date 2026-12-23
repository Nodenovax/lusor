import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import {
	extractErrorMessage,
	isPlainObject,
	lusorHookApiRequest,
	parseCallbackUrl,
	sanitizeErrorPayload,
	toDataObject,
} from '../Lusor/transport';
import { verifyLusorWebhookSignature } from './webhook-signature';

type LusorWebhookEvent = 'run.completed' | 'run.failed';
type LusorWebhookKind = 'agent' | 'crawl' | 'scrape' | 'search';

const ALLOWED_EVENTS: readonly LusorWebhookEvent[] = ['run.completed', 'run.failed'];
const ALLOWED_KINDS: readonly LusorWebhookKind[] = ['agent', 'crawl', 'scrape', 'search'];
const SAFE_RUN_ID_RE = /^[A-Za-z0-9_.:-]{1,128}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MAX_SEEN_EVENT_IDS = 500;
const MAX_DEDUP_SLOTS = 256;

interface SlotDedupState {
	inFlight: Set<string>;
	recent: string[];
}

const dedupSlots = new Map<string, SlotDedupState>();

function getOrCreateDedupSlot(slotKey: string): SlotDedupState {
	const existing = dedupSlots.get(slotKey);
	if (existing) {
		dedupSlots.delete(slotKey);
		dedupSlots.set(slotKey, existing);
		return existing;
	}
	if (dedupSlots.size >= MAX_DEDUP_SLOTS) {
		let evictKey: string | undefined;
		for (const [key, entry] of dedupSlots) {
			if (entry.inFlight.size === 0) {
				evictKey = key;
				break;
			}
		}
		evictKey ??= dedupSlots.keys().next().value;
		if (evictKey !== undefined) {
			dedupSlots.delete(evictKey);
		}
	}
	const created: SlotDedupState = { inFlight: new Set<string>(), recent: [] };
	dedupSlots.set(slotKey, created);
	return created;
}

function getDedupSlotKey(
	ctx: IHookFunctions | IWebhookFunctions,
	webhookUrlOverride?: string,
): string {
	const slotMode = ctx.getMode() === 'manual' ? 'manual' : 'production';
	const rawUrl = webhookUrlOverride ?? ctx.getNodeWebhookUrl('default') ?? '';
	const normalizedUrl =
		typeof rawUrl === 'string' && rawUrl.trim().length > 0
			? normalizeComparableUrl(rawUrl)
			: ctx.getNode().id;
	return `${slotMode}:${normalizedUrl}`;
}

export function resetDedupSlotsForTest(): void {
	dedupSlots.clear();
}

interface TriggerOptions {
	workspaceId?: string;
	includeTestEvents: boolean;
	fetchFullResult: boolean;
}

interface TriggerConfig {
	events: LusorWebhookEvent[];
	kinds: LusorWebhookKind[];
	options: TriggerOptions;
}

interface StaticDataSlotKeys {
	webhookId: string;
	webhookUrl: string;
	signingSecret: string;
	workspaceId: string;
	seenEventIds: string;
}

interface WebhookSubscriptionSummary {
	id: string;
	url: string;
	events: string[];
	kinds: string[];
	active: boolean;
}

const PRODUCTION_SLOT_KEYS: StaticDataSlotKeys = {
	webhookId: 'webhookId',
	webhookUrl: 'webhookUrl',
	signingSecret: 'signingSecret',
	workspaceId: 'workspaceId',
	seenEventIds: 'seenEventIds',
};

const MANUAL_SLOT_KEYS: StaticDataSlotKeys = {
	webhookId: 'testWebhookId',
	webhookUrl: 'testWebhookUrl',
	signingSecret: 'testSigningSecret',
	workspaceId: 'testWorkspaceId',
	seenEventIds: 'testSeenEventIds',
};

function isAllowedEvent(value: unknown): value is LusorWebhookEvent {
	return typeof value === 'string' && (ALLOWED_EVENTS as readonly string[]).includes(value);
}

function isAllowedKind(value: unknown): value is LusorWebhookKind {
	return typeof value === 'string' && (ALLOWED_KINDS as readonly string[]).includes(value);
}

function getSlotKeys(ctx: IHookFunctions | IWebhookFunctions): StaticDataSlotKeys {
	return ctx.getMode() === 'manual' ? MANUAL_SLOT_KEYS : PRODUCTION_SLOT_KEYS;
}

function clearSlot(
	staticData: IDataObject,
	keys: StaticDataSlotKeys,
	dedupSlotKeys: readonly string[] = [],
): void {
	delete staticData[keys.webhookId];
	delete staticData[keys.webhookUrl];
	delete staticData[keys.signingSecret];
	delete staticData[keys.workspaceId];
	delete staticData[keys.seenEventIds];
	for (const slotKey of dedupSlotKeys) {
		dedupSlots.delete(slotKey);
	}
}

function readSeenEventIds(staticData: IDataObject, key: string): string[] {
	const raw = staticData[key];
	if (!Array.isArray(raw)) return [];
	return raw.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0);
}

export function recordSeenEventId(
	seenEventIds: readonly string[],
	eventId: string,
	maxEntries = MAX_SEEN_EVENT_IDS,
): string[] {
	if (maxEntries <= 0) return [];
	const filtered = seenEventIds.filter((entry) => entry !== eventId);
	filtered.push(eventId);
	if (filtered.length > maxEntries) {
		return filtered.slice(filtered.length - maxEntries);
	}
	return filtered;
}

export function mergeSeenEventIds(
	staticSeen: readonly string[],
	memoryRecent: readonly string[],
	maxEntries = MAX_SEEN_EVENT_IDS,
): string[] {
	if (maxEntries <= 0) return [];
	const merged: string[] = [];
	const seen = new Set<string>();
	const combined = [...staticSeen, ...memoryRecent];
	for (let i = combined.length - 1; i >= 0; i -= 1) {
		const id = combined[i];
		if (!id || seen.has(id)) continue;
		seen.add(id);
		merged.push(id);
		if (merged.length >= maxEntries) break;
	}
	merged.reverse();
	return merged;
}

function saveSlot(
	staticData: IDataObject,
	keys: StaticDataSlotKeys,
	data: {
		webhookId: string;
		webhookUrl: string;
		signingSecret: string;
		workspaceId?: string;
	},
): void {
	staticData[keys.webhookId] = data.webhookId;
	staticData[keys.webhookUrl] = data.webhookUrl;
	staticData[keys.signingSecret] = data.signingSecret;
	if (data.workspaceId) {
		staticData[keys.workspaceId] = data.workspaceId;
	} else {
		delete staticData[keys.workspaceId];
	}
}

function readOptionalString(record: Record<string, unknown>, key: string): string | undefined {
	const value = record[key];
	if (typeof value !== 'string') return undefined;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

function readTriggerConfig(ctx: IHookFunctions | IWebhookFunctions): TriggerConfig {
	const rawEvents = ctx.getNodeParameter('events', ['run.completed', 'run.failed']);
	const rawKinds = ctx.getNodeParameter('kinds', ['agent', 'crawl', 'scrape', 'search']);
	const rawAdditionalOptions = ctx.getNodeParameter('additionalOptions', {});
	const additionalOptionsObj = isPlainObject(rawAdditionalOptions) ? rawAdditionalOptions : {};

	const events = Array.isArray(rawEvents)
		? Array.from(new Set(rawEvents.filter(isAllowedEvent)))
		: [];
	const parsedKinds = Array.isArray(rawKinds)
		? Array.from(new Set(rawKinds.filter(isAllowedKind)))
		: [];
	const kinds = parsedKinds.length > 0 ? parsedKinds : [...ALLOWED_KINDS];

	return {
		events,
		kinds,
		options: {
			workspaceId: readOptionalString(additionalOptionsObj, 'workspaceId'),
			includeTestEvents:
				typeof additionalOptionsObj.includeTestEvents === 'boolean'
					? additionalOptionsObj.includeTestEvents
					: false,
			fetchFullResult:
				typeof additionalOptionsObj.fetchFullResult === 'boolean'
					? additionalOptionsObj.fetchFullResult
					: false,
		},
	};
}

function resolveHttpsWebhookUrl(ctx: IHookFunctions): string {
	const rawUrl = ctx.getNodeWebhookUrl('default');
	const parsed = parseCallbackUrl(rawUrl, 'Webhook URL');
	if (!parsed.ok) {
		throw new NodeOperationError(
			ctx.getNode(),
			`Lusor webhooks require a public HTTPS webhook URL (${parsed.error}). Configure n8n WEBHOOK_URL with an https:// address.`,
		);
	}
	return parsed.url;
}

function normalizeComparableUrl(rawUrl: string): string {
	const parsed = parseCallbackUrl(rawUrl, 'Webhook URL');
	return parsed.ok ? parsed.url : rawUrl.trim();
}

function sameStringSet(left: readonly string[], right: readonly string[]): boolean {
	const leftSet = new Set(left);
	const rightSet = new Set(right);
	if (leftSet.size !== rightSet.size) return false;
	for (const entry of leftSet) {
		if (!rightSet.has(entry)) return false;
	}
	return true;
}

function parseSubscriptionList(response: unknown): WebhookSubscriptionSummary[] {
	if (!isPlainObject(response) || !Array.isArray(response.data)) {
		return [];
	}
	const results: WebhookSubscriptionSummary[] = [];
	for (const item of response.data) {
		if (!isPlainObject(item)) continue;
		if (typeof item.id !== 'string' || typeof item.url !== 'string') continue;
		const events = Array.isArray(item.events)
			? item.events.filter((entry): entry is string => typeof entry === 'string')
			: [];
		const kinds = Array.isArray(item.kinds)
			? item.kinds.filter((entry): entry is string => typeof entry === 'string')
			: [];
		results.push({
			id: item.id,
			url: item.url,
			events,
			kinds,
			active: item.active === true,
		});
	}
	return results;
}

function isNotFoundError(error: unknown, depth = 0): boolean {
	if (depth > 2 || typeof error !== 'object' || error === null) return false;
	const record = error as Record<string, unknown>;
	if (
		record.httpCode === '404' ||
		record.httpCode === 404 ||
		record.statusCode === 404 ||
		record.status === 404
	) {
		return true;
	}
	if (isPlainObject(record.response)) {
		if (record.response.status === 404 || record.response.statusCode === 404) {
			return true;
		}
	}
	if (record.cause !== undefined && isNotFoundError(record.cause, depth + 1)) {
		return true;
	}
	return false;
}

function getHeaderValue(
	headers: Record<string, string | string[] | undefined>,
	targetName: string,
): string | string[] | undefined {
	const lower = targetName.toLowerCase();
	if (lower in headers) {
		return headers[lower];
	}
	for (const [key, value] of Object.entries(headers)) {
		if (key.toLowerCase() === lower) {
			return value;
		}
	}
	return undefined;
}

function getRequestRawBody(req: unknown): Buffer | Uint8Array | string | undefined {
	if (typeof req !== 'object' || req === null || !('rawBody' in req)) {
		return undefined;
	}
	const candidate: unknown = Reflect.get(req, 'rawBody');
	if (
		Buffer.isBuffer(candidate) ||
		candidate instanceof Uint8Array ||
		typeof candidate === 'string'
	) {
		return candidate;
	}
	return undefined;
}

async function ensureRequestRawBody(req: unknown): Promise<Buffer | Uint8Array | string | undefined> {
	const existing = getRequestRawBody(req);
	if (existing !== undefined) {
		return existing;
	}
	if (typeof req !== 'object' || req === null || !('readRawBody' in req)) {
		return undefined;
	}
	const readRawBody: unknown = Reflect.get(req, 'readRawBody');
	if (typeof readRawBody !== 'function') {
		return undefined;
	}
	try {
		await Promise.resolve(readRawBody.call(req));
	} catch {
		return undefined;
	}
	return getRequestRawBody(req);
}

function parseWebhookJsonPayload(
	rawBody: Buffer | Uint8Array | string | undefined,
): Record<string, unknown> | null {
	if (rawBody === undefined) {
		return null;
	}
	const rawText =
		typeof rawBody === 'string'
			? rawBody
			: Buffer.isBuffer(rawBody)
				? rawBody.toString('utf8')
				: Buffer.from(rawBody.buffer, rawBody.byteOffset, rawBody.byteLength).toString('utf8');
	if (rawText.trim().length === 0) {
		return null;
	}
	try {
		const parsed: unknown = JSON.parse(rawText);
		return isPlainObject(parsed) ? parsed : null;
	} catch {
		return null;
	}
}

function sendJsonResponse(
	ctx: IWebhookFunctions,
	statusCode: number,
	payload: Record<string, unknown>,
): IWebhookResponseData {
	const res = ctx.getResponseObject();
	if (typeof res.status === 'function') {
		res.status(statusCode).json(payload);
	} else {
		res.statusCode = statusCode;
		if (typeof res.setHeader === 'function') {
			res.setHeader('content-type', 'application/json');
		}
		if (typeof res.end === 'function') {
			res.end(JSON.stringify(payload));
		}
	}
	return { noWebhookResponse: true };
}

function resolveSigningSecretForRequest(
	ctx: IWebhookFunctions,
	staticData: IDataObject,
): string | undefined {
	const keys = getSlotKeys(ctx);
	return readOptionalString(staticData, keys.signingSecret);
}

export class LusorTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Lusor Trigger',
		name: 'lusorTrigger',
		icon: {
			light: 'file:lusor.svg',
			dark: 'file:lusor.dark.svg',
		},
		group: ['trigger'],
		version: 1,
		subtitle: '={{($parameter["events"] || []).join(", ")}}',
		description: 'Starts the workflow when a Lusor mobile run completes or fails',
		defaults: {
			name: 'Lusor Trigger',
		},
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'lusorApi',
				required: true,
			},
		],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				default: ['run.completed', 'run.failed'],
				description: 'Run lifecycle events that trigger this workflow',
				options: [
					{
						name: 'Run Completed',
						value: 'run.completed',
						description: 'Trigger when a Lusor run completes',
					},
					{
						name: 'Run Failed',
						value: 'run.failed',
						description: 'Trigger when a Lusor run fails',
					},
				],
			},
			{
				displayName: 'Run Kinds',
				name: 'kinds',
				type: 'multiOptions',
				required: true,
				default: ['agent', 'crawl', 'scrape', 'search'],
				description: 'Run kinds to subscribe to (select at least one)',
				options: [
					{
						name: 'Agent',
						value: 'agent',
					},
					{
						name: 'Crawl',
						value: 'crawl',
					},
					{
						name: 'Scrape',
						value: 'scrape',
					},
					{
						name: 'Search',
						value: 'search',
					},
				],
			},
			{
				displayName: 'Webhook Body Mode',
				name: 'options',
				type: 'hidden',
				default: {
					binaryData: true,
				},
			},
			{
				displayName: 'Options',
				name: 'additionalOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Fetch Full Result',
						name: 'fetchFullResult',
						type: 'boolean',
						default: false,
						description:
							'Whether to fetch the full run result from the Lusor API when the webhook payload is truncated',
					},
					{
						displayName: 'Include Test Events',
						name: 'includeTestEvents',
						type: 'boolean',
						default: false,
						description:
							'Whether to emit synthetic webhook.test events in active workflows (manual test mode always emits them)',
					},
					{
						displayName: 'Workspace ID',
						name: 'workspaceId',
						type: 'string',
						default: '',
						description: 'Optional workspace UUID for API keys that can reach multiple workspaces',
					},
				],
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const webhookUrl = resolveHttpsWebhookUrl(this);
				const config = readTriggerConfig(this);
				if (config.events.length === 0) {
					throw new NodeOperationError(this.getNode(), 'Select at least one webhook event.');
				}

				const staticData = this.getWorkflowStaticData('node');
				const slotKeys = getSlotKeys(this);
				const slotKey = getDedupSlotKey(this, webhookUrl);
				const qs: IDataObject = config.options.workspaceId
					? { workspaceId: config.options.workspaceId }
					: {};

				const response = await lusorHookApiRequest(this, {
					method: 'GET',
					path: '/v1/webhooks',
					qs,
				});
				const subscriptions = parseSubscriptionList(response);
				const match = subscriptions.find(
					(sub) => normalizeComparableUrl(sub.url) === webhookUrl,
				);

				if (!match) {
					clearSlot(staticData, slotKeys, [slotKey]);
					return false;
				}

				const eventsMatch = sameStringSet(match.events, config.events);
				const kindsMatch = sameStringSet(match.kinds, config.kinds);

				if (match.active && eventsMatch && kindsMatch) {
					const rotated = await lusorHookApiRequest(this, {
						method: 'POST',
						path: `/v1/webhooks/${encodeURIComponent(match.id)}/rotate-secret`,
						body: config.options.workspaceId ? { workspaceId: config.options.workspaceId } : {},
					});
					const rotatedSecret =
						isPlainObject(rotated) && typeof rotated.signingSecret === 'string'
							? rotated.signingSecret
							: '';
					if (rotatedSecret.length === 0) {
						throw new NodeOperationError(
							this.getNode(),
							'Lusor webhook secret rotation did not return a signing secret.',
						);
					}
					saveSlot(staticData, slotKeys, {
						webhookId: match.id,
						webhookUrl,
						signingSecret: rotatedSecret,
						workspaceId: config.options.workspaceId,
					});
					return true;
				}

				try {
					await lusorHookApiRequest(this, {
						method: 'DELETE',
						path: `/v1/webhooks/${encodeURIComponent(match.id)}`,
						qs,
					});
				} catch (error) {
					if (!isNotFoundError(error)) {
						throw new NodeApiError(this.getNode(), sanitizeErrorPayload(error, ''), {
							message: extractErrorMessage(error, ''),
						});
					}
				}
				clearSlot(staticData, slotKeys, [slotKey]);
				return false;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const webhookUrl = resolveHttpsWebhookUrl(this);
				const config = readTriggerConfig(this);
				if (config.events.length === 0) {
					throw new NodeOperationError(this.getNode(), 'Select at least one webhook event.');
				}

				const body: IDataObject = {
					url: webhookUrl,
					events: config.events,
					kinds: config.kinds,
				};
				if (config.options.workspaceId) {
					body.workspaceId = config.options.workspaceId;
				}

				const created = await lusorHookApiRequest(this, {
					method: 'POST',
					path: '/v1/webhooks',
					body,
				});

				const createdId =
					isPlainObject(created) &&
					isPlainObject(created.data) &&
					typeof created.data.id === 'string'
						? created.data.id.trim()
						: '';
				const signingSecret =
					isPlainObject(created) && typeof created.signingSecret === 'string'
						? created.signingSecret
						: '';

				if (createdId.length === 0 || signingSecret.length === 0) {
					throw new NodeOperationError(
						this.getNode(),
						'Lusor webhook creation response did not include a subscription ID and signing secret.',
					);
				}

				const staticData = this.getWorkflowStaticData('node');
				const slotKeys = getSlotKeys(this);
				saveSlot(staticData, slotKeys, {
					webhookId: createdId,
					webhookUrl,
					signingSecret,
					workspaceId: config.options.workspaceId,
				});
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const config = readTriggerConfig(this);
				const staticData = this.getWorkflowStaticData('node');
				const slotKeys = getSlotKeys(this);

				const workspaceId =
					readOptionalString(staticData, slotKeys.workspaceId) ?? config.options.workspaceId;
				const qs: IDataObject = workspaceId ? { workspaceId } : {};

				let webhookId = readOptionalString(staticData, slotKeys.webhookId);
				if (!webhookId) {
					const rawUrl = this.getNodeWebhookUrl('default');
					const parsed = parseCallbackUrl(rawUrl, 'Webhook URL');
					if (parsed.ok) {
						const response = await lusorHookApiRequest(this, {
							method: 'GET',
							path: '/v1/webhooks',
							qs,
						});
						const match = parseSubscriptionList(response).find(
							(sub) => normalizeComparableUrl(sub.url) === parsed.url,
						);
						if (match) {
							webhookId = match.id;
						}
					}
				}

				if (webhookId) {
					try {
						await lusorHookApiRequest(this, {
							method: 'DELETE',
							path: `/v1/webhooks/${encodeURIComponent(webhookId)}`,
							qs,
						});
					} catch (error) {
						if (!isNotFoundError(error)) {
							throw new NodeApiError(this.getNode(), sanitizeErrorPayload(error, ''), {
								message: extractErrorMessage(error, ''),
							});
						}
					}
				}

				const storedWebhookUrl = readOptionalString(staticData, slotKeys.webhookUrl);
				const keysToClear = [getDedupSlotKey(this)];
				if (storedWebhookUrl) {
					keysToClear.push(getDedupSlotKey(this, storedWebhookUrl));
				}
				clearSlot(staticData, slotKeys, keysToClear);
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const config = readTriggerConfig(this);
		const req = this.getRequestObject();
		const headers = this.getHeaderData() as Record<string, string | string[] | undefined>;
		const rawBody = await ensureRequestRawBody(req);
		const staticData = this.getWorkflowStaticData('node');
		const slotKeys = getSlotKeys(this);

		const signingSecret = resolveSigningSecretForRequest(this, staticData);
		const verification = verifyLusorWebhookSignature({
			rawBody,
			timestampHeader: getHeaderValue(headers, 'lusor-timestamp'),
			signatureHeader: getHeaderValue(headers, 'lusor-signature'),
			signingSecret,
		});
		if (!verification.ok) {
			return sendJsonResponse(this, 401, { error: 'Invalid webhook signature' });
		}

		const payload = parseWebhookJsonPayload(rawBody);
		if (payload === null) {
			return sendJsonResponse(this, 400, { error: 'Invalid JSON webhook payload' });
		}

		const eventType = typeof payload.type === 'string' ? payload.type : '';
		if (eventType === 'webhook.test') {
			if (this.getMode() !== 'manual' && !config.options.includeTestEvents) {
				return {
					webhookResponse: { ok: true, ignored: true },
				};
			}
		} else {
			if (!isAllowedEvent(eventType) || !config.events.includes(eventType)) {
				return {
					webhookResponse: { ok: true, ignored: true },
				};
			}
			const run = isPlainObject(payload.run) ? payload.run : null;
			const runKind = run && isAllowedKind(run.kind) ? run.kind : null;
			if (runKind === null || !config.kinds.includes(runKind)) {
				return {
					webhookResponse: { ok: true, ignored: true },
				};
			}
		}

		const verifiedEventId =
			typeof payload.id === 'string' && payload.id.trim().length > 0
				? payload.id.trim()
				: undefined;
		const slotKey = getDedupSlotKey(this);
		const slotMem = verifiedEventId !== undefined ? getOrCreateDedupSlot(slotKey) : undefined;
		if (verifiedEventId !== undefined && slotMem !== undefined) {
			const seenEventIds = readSeenEventIds(staticData, slotKeys.seenEventIds);
			if (
				seenEventIds.includes(verifiedEventId) ||
				slotMem.recent.includes(verifiedEventId)
			) {
				return sendJsonResponse(this, 200, { ok: true, duplicate: true });
			}
			if (slotMem.inFlight.has(verifiedEventId)) {
				return sendJsonResponse(this, 503, { error: 'Event delivery in progress; retry shortly' });
			}
			slotMem.inFlight.add(verifiedEventId);
		}

		let completed = false;
		try {
			const output: IDataObject = toDataObject(payload);

			if (
				config.options.fetchFullResult &&
				eventType !== 'webhook.test' &&
				isPlainObject(payload.run) &&
				payload.run.truncated === true
			) {
				const runKind = payload.run.kind;
				const runId = typeof payload.run.id === 'string' ? payload.run.id.trim() : '';
				if (
					isAllowedKind(runKind) &&
					SAFE_RUN_ID_RE.test(runId) &&
					!runId.includes('..')
				) {
					const rawPayloadWorkspaceId =
						typeof payload.workspaceId === 'string' ? payload.workspaceId.trim() : '';
					const payloadWorkspaceId = UUID_RE.test(rawPayloadWorkspaceId)
						? rawPayloadWorkspaceId
						: undefined;
					const fetchWorkspaceId = config.options.workspaceId ?? payloadWorkspaceId;
					const fullResult = await lusorHookApiRequest(this, {
						method: 'GET',
						path: `/v1/${runKind}/${encodeURIComponent(runId)}`,
						qs: fetchWorkspaceId ? { workspaceId: fetchWorkspaceId } : undefined,
					});
					output.fullResult = toDataObject(fullResult);
				}
			}

			const workflowData = [this.helpers.returnJsonArray([output])];

			if (verifiedEventId !== undefined && slotMem !== undefined) {
				slotMem.inFlight.delete(verifiedEventId);
				slotMem.recent = recordSeenEventId(slotMem.recent, verifiedEventId, MAX_SEEN_EVENT_IDS);
				const currentSeen = readSeenEventIds(staticData, slotKeys.seenEventIds);
				staticData[slotKeys.seenEventIds] = mergeSeenEventIds(
					currentSeen,
					slotMem.recent,
					MAX_SEEN_EVENT_IDS,
				);
			}
			completed = true;

			return { workflowData };
		} finally {
			if (!completed && verifiedEventId !== undefined && slotMem !== undefined) {
				slotMem.inFlight.delete(verifiedEventId);
			}
		}
	}
}
