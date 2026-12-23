import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	IWebhookFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError, sleep } from 'n8n-workflow';

export type LusorHookContext = IHookFunctions | IWebhookFunctions;

export interface LusorCredentials {
	apiKey: string;
	baseUrl: string;
}

export interface LusorRequestOptions {
	method: IHttpRequestMethods;
	path: string;
	body?: IDataObject;
	qs?: IDataObject;
	headers?: Record<string, string>;
}

export interface PollTaskOptions {
	ctx: IExecuteFunctions;
	itemIndex: number;
	taskId: string;
	taskLabel: string;
	statusPath: string;
	workspaceId?: string;
	expiresIn?: number;
	pollIntervalSeconds: number;
	timeoutSeconds: number;
	terminalStatuses: ReadonlySet<string>;
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const SENSITIVE_HEADER_KEYS = new Set([
	'x-api-key',
	'authorization',
	'cookie',
	'set-cookie',
	'lusor-signature',
	'signingsecret',
]);
const MAX_CALLBACK_URL_LENGTH = 2_048;
const HTTPS_AUTHORITY_RE = /^https:\/\/([^/?#\\]*)/i;
const WHITESPACE_RE = /\s/;

function hasControlOrWhitespace(value: string): boolean {
	if (WHITESPACE_RE.test(value)) return true;
	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);
		if (code <= 0x1f || code === 0x7f) {
			return true;
		}
	}
	return false;
}

export const SCRAPE_TERMINAL_STATUSES: ReadonlySet<string> = new Set([
	'completed',
	'failed',
	'cancelled',
]);

export const CRAWL_TERMINAL_STATUSES: ReadonlySet<string> = new Set([
	'completed',
	'failed',
	'cancelled',
]);

export const AGENT_TERMINAL_STATUSES: ReadonlySet<string> = new Set([
	'completed',
	'failed',
	'cancelled',
	'awaiting_human',
]);

export function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function toDataObject(value: unknown, prefix?: IDataObject): IDataObject {
	if (isPlainObject(value)) {
		return {
			...(prefix ?? {}),
			...(value as IDataObject),
		};
	}
	return {
		...(prefix ?? {}),
		result: value === undefined || value === null ? null : String(value),
	};
}

export type BaseUrlValidationResult =
	| { ok: true; url: string }
	| { ok: false; error: string };

export function parseBaseUrl(raw: unknown): BaseUrlValidationResult {
	if (typeof raw !== 'string') {
		return { ok: false, error: 'Base URL must be a non-empty URL.' };
	}
	const trimmed = raw.trim();
	if (trimmed.length === 0) {
		return { ok: false, error: 'Base URL must be a non-empty URL.' };
	}

	let parsed: URL | null = null;
	try {
		parsed = new URL(trimmed);
	} catch {
		parsed = null;
	}
	if (parsed === null) {
		return { ok: false, error: 'Base URL is not a valid URL.' };
	}

	const normalizedForAuthority = trimmed.replace(/[\t\r\n]/g, '');
	const schemeEnd = normalizedForAuthority.indexOf(':');
	const authority =
		schemeEnd === -1
			? ''
			: normalizedForAuthority
					.slice(schemeEnd + 1)
					.replace(/^[/\\]+/, '')
					.split(/[/\\?#]/, 1)[0];

	if (parsed.username !== '' || parsed.password !== '' || authority.includes('@')) {
		return { ok: false, error: 'Base URL must not contain embedded credentials.' };
	}

	if (trimmed.includes('?') || trimmed.includes('#') || parsed.search !== '' || parsed.hash !== '') {
		return { ok: false, error: 'Base URL must not contain query parameters or fragments.' };
	}

	const isHttps = parsed.protocol === 'https:';
	const isLoopbackHttp =
		parsed.protocol === 'http:' && LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());

	if (!isHttps && !isLoopbackHttp) {
		return {
			ok: false,
			error:
				'Base URL must use HTTPS (or loopback HTTP such as http://127.0.0.1 or http://localhost).',
		};
	}

	return { ok: true, url: parsed.toString().replace(/\/+$/, '') };
}

export function validateBaseUrl(raw: unknown): string {
	const result = parseBaseUrl(raw);
	if (!result.ok) {
		throw new Error(result.error);
	}
	return result.url;
}

export function parseCallbackUrl(
	raw: unknown,
	fieldLabel = 'Callback URL',
): BaseUrlValidationResult {
	if (typeof raw !== 'string' || raw.length === 0) {
		return { ok: false, error: `${fieldLabel} must be a non-empty HTTPS URL.` };
	}
	if (raw.length > MAX_CALLBACK_URL_LENGTH) {
		return {
			ok: false,
			error: `${fieldLabel} must be at most ${MAX_CALLBACK_URL_LENGTH} characters.`,
		};
	}
	if (hasControlOrWhitespace(raw)) {
		return {
			ok: false,
			error: `${fieldLabel} must not contain whitespace or control characters.`,
		};
	}
	const authorityMatch = HTTPS_AUTHORITY_RE.exec(raw);
	if (!authorityMatch) {
		return { ok: false, error: `${fieldLabel} must use HTTPS.` };
	}
	if (authorityMatch[1].includes('@')) {
		return { ok: false, error: `${fieldLabel} must not contain embedded credentials.` };
	}

	let parsed: URL | null = null;
	try {
		parsed = new URL(raw);
	} catch {
		parsed = null;
	}
	if (parsed === null) {
		return { ok: false, error: `${fieldLabel} is not a valid HTTPS URL.` };
	}
	if (parsed.protocol !== 'https:') {
		return { ok: false, error: `${fieldLabel} must use HTTPS.` };
	}
	if (parsed.username !== '' || parsed.password !== '') {
		return { ok: false, error: `${fieldLabel} must not contain embedded credentials.` };
	}
	if (parsed.hostname.trim().length === 0) {
		return { ok: false, error: `${fieldLabel} must include a valid host.` };
	}

	const normalized = parsed.toString();
	if (normalized.length > MAX_CALLBACK_URL_LENGTH || hasControlOrWhitespace(normalized)) {
		return { ok: false, error: `${fieldLabel} is not a valid HTTPS URL.` };
	}
	return { ok: true, url: normalized };
}

export function validateCallbackUrl(raw: unknown, fieldLabel = 'Callback URL'): string {
	const result = parseCallbackUrl(raw, fieldLabel);
	if (!result.ok) {
		throw new Error(result.error);
	}
	return result.url;
}

export function redactSecret(text: string, secret: string): string {
	let output = text;
	const trimmed = secret.trim();
	if (trimmed.length > 0) {
		output = output.split(trimmed).join('[REDACTED]');
	}
	if (secret.length > 0 && secret !== trimmed) {
		output = output.split(secret).join('[REDACTED]');
	}
	output = output.replace(/(x-api-key\s*[:=]\s*)([^\s"',;]+)/gi, '$1[REDACTED]');
	output = output.replace(/(authorization\s*[:=]\s*bearer\s+)([^\s"',;]+)/gi, '$1[REDACTED]');
	output = output.replace(/(lusor-signature\s*[:=]\s*)([^\s"';]+)/gi, '$1[REDACTED]');
	output = output.replace(/whsec_[A-Za-z0-9_-]+/g, '[REDACTED]');
	return output;
}

function sanitizeValue(
	value: unknown,
	secret: string,
	depth = 0,
	seen = new WeakSet<object>(),
): unknown {
	if (depth > 8) return '[Truncated]';
	if (typeof value === 'string') return redactSecret(value, secret);
	if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value;
	if (value instanceof Error) {
		return {
			name: value.name,
			message: redactSecret(value.message, secret),
		};
	}
	if (typeof value === 'object' && value !== null) {
		if (seen.has(value)) return '[Circular]';
		seen.add(value);
	}
	if (Array.isArray(value)) {
		return value.map((entry) => sanitizeValue(entry, secret, depth + 1, seen));
	}
	if (isPlainObject(value)) {
		const sanitized: Record<string, unknown> = {};
		for (const [key, entry] of Object.entries(value)) {
			if (SENSITIVE_HEADER_KEYS.has(key.toLowerCase())) {
				sanitized[key] = '[REDACTED]';
			} else {
				sanitized[key] = sanitizeValue(entry, secret, depth + 1, seen);
			}
		}
		return sanitized;
	}
	return String(value);
}

export function sanitizeErrorPayload(error: unknown, secret: string): JsonObject {
	if (error instanceof Error) {
		const record: Record<string, unknown> = {
			name: error.name,
			message: redactSecret(error.message, secret),
		};
		const errorRecord = error as unknown as Record<string, unknown>;
		for (const key of ['statusCode', 'httpCode', 'code', 'description']) {
			const raw = errorRecord[key];
			if (raw !== undefined) {
				record[key] = sanitizeValue(raw, secret);
			}
		}
		const response = errorRecord.response;
		if (isPlainObject(response)) {
			const safeResponse: Record<string, unknown> = {};
			for (const key of ['status', 'statusCode', 'statusText', 'data', 'body']) {
				if (response[key] !== undefined) {
					safeResponse[key] = sanitizeValue(response[key], secret);
				}
			}
			if (Object.keys(safeResponse).length > 0) {
				record.response = safeResponse;
			}
		}
		return record as JsonObject;
	}
	if (isPlainObject(error)) {
		const cleaned = sanitizeValue(error, secret);
		if (isPlainObject(cleaned)) {
			return cleaned as JsonObject;
		}
	}
	return { message: redactSecret(String(error), secret) };
}

export function extractErrorMessage(error: unknown, secret: string): string {
	if (error instanceof Error) {
		return redactSecret(error.message, secret);
	}
	if (isPlainObject(error) && typeof error.message === 'string') {
		return redactSecret(error.message, secret);
	}
	return redactSecret(String(error), secret);
}

function parseCredentialsObject(raw: IDataObject): { ok: true; credentials: LusorCredentials } | { ok: false; error: string } {
	const apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '';
	if (apiKey.length === 0) {
		return { ok: false, error: 'Lusor API key is required.' };
	}
	const parsedBaseUrl = parseBaseUrl(raw.baseUrl ?? 'https://api.lusor.ai');
	if (!parsedBaseUrl.ok) {
		return { ok: false, error: parsedBaseUrl.error };
	}
	return { ok: true, credentials: { apiKey, baseUrl: parsedBaseUrl.url } };
}

export async function readCredentials(
	ctx: IExecuteFunctions,
	itemIndex: number,
): Promise<LusorCredentials> {
	const raw = await ctx.getCredentials('lusorApi', itemIndex);
	const parsed = parseCredentialsObject(raw);
	if (!parsed.ok) {
		throw new NodeOperationError(ctx.getNode(), parsed.error, { itemIndex });
	}
	return parsed.credentials;
}

export async function readHookCredentials(ctx: LusorHookContext): Promise<LusorCredentials> {
	const raw = await ctx.getCredentials('lusorApi');
	const parsed = parseCredentialsObject(raw);
	if (!parsed.ok) {
		throw new NodeOperationError(ctx.getNode(), parsed.error);
	}
	return parsed.credentials;
}

function buildHttpRequestOptions(
	baseUrl: string,
	request: LusorRequestOptions,
): IHttpRequestOptions {
	const options: IHttpRequestOptions = {
		method: request.method,
		url: `${baseUrl}${request.path}`,
		json: true,
		disableFollowRedirect: true,
	};
	if (request.qs && Object.keys(request.qs).length > 0) {
		options.qs = request.qs;
	}
	if (request.body !== undefined) {
		options.body = request.body;
	}
	if (request.headers && Object.keys(request.headers).length > 0) {
		options.headers = request.headers;
	}
	return options;
}

export async function lusorApiRequest(
	ctx: IExecuteFunctions,
	itemIndex: number,
	request: LusorRequestOptions,
): Promise<unknown> {
	const credentials = await readCredentials(ctx, itemIndex);
	const options = buildHttpRequestOptions(credentials.baseUrl, request);

	try {
		return await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'lusorApi', options);
	} catch (error) {
		const safePayload = sanitizeErrorPayload(error, credentials.apiKey);
		const safeMessage = extractErrorMessage(error, credentials.apiKey);
		throw new NodeApiError(ctx.getNode(), safePayload, {
			itemIndex,
			message: safeMessage,
		});
	}
}

export async function lusorHookApiRequest(
	ctx: LusorHookContext,
	request: LusorRequestOptions,
): Promise<unknown> {
	const credentials = await readHookCredentials(ctx);
	const options = buildHttpRequestOptions(credentials.baseUrl, request);

	try {
		return await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'lusorApi', options);
	} catch (error) {
		const safePayload = sanitizeErrorPayload(error, credentials.apiKey);
		const safeMessage = extractErrorMessage(error, credentials.apiKey);
		throw new NodeApiError(ctx.getNode(), safePayload, {
			message: safeMessage,
		});
	}
}

export function validatePollingBounds(
	ctx: IExecuteFunctions,
	itemIndex: number,
	pollIntervalSeconds: number,
	timeoutSeconds: number,
): { intervalMs: number; timeoutMs: number } {
	if (!Number.isFinite(pollIntervalSeconds) || pollIntervalSeconds < 1 || pollIntervalSeconds > 60) {
		throw new NodeOperationError(
			ctx.getNode(),
			'Poll interval must be between 1 and 60 seconds.',
			{ itemIndex },
		);
	}
	if (!Number.isFinite(timeoutSeconds) || timeoutSeconds < 1 || timeoutSeconds > 3600) {
		throw new NodeOperationError(
			ctx.getNode(),
			'Timeout must be between 1 and 3600 seconds.',
			{ itemIndex },
		);
	}
	return {
		intervalMs: Math.round(pollIntervalSeconds * 1000),
		timeoutMs: Math.round(timeoutSeconds * 1000),
	};
}

export async function pollLusorTask(options: PollTaskOptions): Promise<IDataObject> {
	const {
		ctx,
		itemIndex,
		taskId,
		taskLabel,
		statusPath,
		workspaceId,
		expiresIn,
		pollIntervalSeconds,
		timeoutSeconds,
		terminalStatuses,
	} = options;

	const { intervalMs, timeoutMs } = validatePollingBounds(
		ctx,
		itemIndex,
		pollIntervalSeconds,
		timeoutSeconds,
	);
	const deadlineMs = Date.now() + timeoutMs;
	const qs: IDataObject = {};
	if (workspaceId) qs.workspaceId = workspaceId;
	if (expiresIn !== undefined && expiresIn > 0) qs.expiresIn = expiresIn;

	let lastStatus = 'processing';
	for (;;) {
		const raw = await lusorApiRequest(ctx, itemIndex, {
			method: 'GET',
			path: statusPath,
			qs,
		});

		if (!isPlainObject(raw)) {
			throw new NodeOperationError(
				ctx.getNode(),
				`${taskLabel} ${taskId} returned an unexpected non-object response.`,
				{ itemIndex },
			);
		}

		const status = typeof raw.status === 'string' ? raw.status : '';
		if (status.length > 0) {
			lastStatus = status;
		}
		if (terminalStatuses.has(status)) {
			return {
				id: taskId,
				...(raw as IDataObject),
			};
		}

		const remainingMs = deadlineMs - Date.now();
		if (remainingMs <= 0) {
			throw new NodeOperationError(
				ctx.getNode(),
				`Timed out waiting for ${taskLabel} ${taskId} after ${timeoutSeconds}s (last status: ${lastStatus}).`,
				{ itemIndex },
			);
		}

		await sleep(Math.min(intervalMs, remainingMs));
	}
}

export function parseJsonField(
	ctx: IExecuteFunctions,
	itemIndex: number,
	raw: unknown,
	fieldName: string,
): unknown {
	if (typeof raw !== 'string') {
		return raw;
	}
	const trimmed = raw.trim();
	if (trimmed.length === 0) {
		return undefined;
	}
	try {
		return JSON.parse(trimmed) as unknown;
	} catch {
		throw new NodeOperationError(
			ctx.getNode(),
			`${fieldName} must be valid JSON.`,
			{ itemIndex },
		);
	}
}

export function parseJsonObjectField(
	ctx: IExecuteFunctions,
	itemIndex: number,
	raw: unknown,
	fieldName: string,
): IDataObject | undefined {
	const parsed = parseJsonField(ctx, itemIndex, raw, fieldName);
	if (parsed === undefined) return undefined;
	if (!isPlainObject(parsed)) {
		throw new NodeOperationError(
			ctx.getNode(),
			`${fieldName} must be a JSON object.`,
			{ itemIndex },
		);
	}
	return parsed as IDataObject;
}

export function parseStringList(raw: string): string[] {
	return raw
		.split(/[\n,]/)
		.map((entry) => entry.trim())
		.filter((entry) => entry.length > 0);
}

export function requireNonEmptyString(
	ctx: IExecuteFunctions,
	itemIndex: number,
	value: string,
	fieldName: string,
): string {
	const trimmed = value.trim();
	if (trimmed.length === 0) {
		throw new NodeOperationError(ctx.getNode(), `${fieldName} is required.`, { itemIndex });
	}
	return trimmed;
}

export function extractTaskId(
	ctx: IExecuteFunctions,
	itemIndex: number,
	response: unknown,
	taskLabel: string,
): string {
	if (isPlainObject(response) && typeof response.id === 'string' && response.id.trim().length > 0) {
		return response.id;
	}
	throw new NodeOperationError(
		ctx.getNode(),
		`${taskLabel} start response did not include a task id.`,
		{ itemIndex },
	);
}
