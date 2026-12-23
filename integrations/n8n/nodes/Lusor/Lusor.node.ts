import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { fieldProperties, operationProperties, resourceProperty } from './descriptions';
import {
	buildDirectActionFromFields,
	parseDirectActionsJson,
	type DirectActionType,
	type TargetMode,
} from './interact-actions';
import {
	AGENT_TERMINAL_STATUSES,
	CRAWL_TERMINAL_STATUSES,
	SCRAPE_TERMINAL_STATUSES,
	extractErrorMessage,
	extractTaskId,
	isPlainObject,
	lusorApiRequest,
	parseCallbackUrl,
	parseJsonObjectField,
	parseStringList,
	pollLusorTask,
	readCredentials,
	requireNonEmptyString,
	sanitizeErrorPayload,
	toDataObject,
} from './transport';

type LusorResource = 'agent' | 'crawl' | 'device' | 'interact' | 'map' | 'scrape' | 'search';

function getOptionalString(collection: IDataObject, key: string): string | undefined {
	const value = collection[key];
	if (typeof value !== 'string') return undefined;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

function getOptionalPositiveInt(collection: IDataObject, key: string): number | undefined {
	const value = collection[key];
	if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
	return Math.trunc(value);
}

function getOptionalBoolean(collection: IDataObject, key: string): boolean | undefined {
	const value = collection[key];
	return typeof value === 'boolean' ? value : undefined;
}

function getOptionalCallbackUrl(
	ctx: IExecuteFunctions,
	itemIndex: number,
	collection: IDataObject,
): string | undefined {
	const raw = collection.callbackUrl;
	if (raw === undefined || raw === null || raw === '') return undefined;
	const parsed = parseCallbackUrl(raw, 'Callback URL');
	if (!parsed.ok) {
		throw new NodeOperationError(ctx.getNode(), parsed.error, { itemIndex });
	}
	return parsed.url;
}

function buildScrapeFormats(
	ctx: IExecuteFunctions,
	itemIndex: number,
	selected: string[],
	url: string,
): unknown[] {
	const formats: unknown[] = [];
	const isSystemRead =
		url.toLowerCase().startsWith('app://clipboard') ||
		url.toLowerCase().startsWith('app://notifications');

	for (const entry of selected) {
		if (entry === 'markdown' || entry === 'screenshot' || entry === 'video') {
			formats.push(entry);
		} else if (entry === 'screenshotFullPage') {
			formats.push({ type: 'screenshot', fullPage: true });
		} else if (entry === 'json') {
			if (isSystemRead) {
				formats.push('json');
			} else {
				const rawSchema = ctx.getNodeParameter('jsonSchema', itemIndex, '{}');
				const schema = parseJsonObjectField(ctx, itemIndex, rawSchema, 'JSON Schema');
				if (!schema || Object.keys(schema).length === 0) {
					throw new NodeOperationError(
						ctx.getNode(),
						'JSON Schema is required when JSON format is selected for screen scrapes.',
						{ itemIndex },
					);
				}
				const jsonPrompt = (ctx.getNodeParameter('jsonPrompt', itemIndex, '') as string).trim();
				const formatObj: IDataObject = { type: 'json', schema };
				if (jsonPrompt.length > 0) {
					formatObj.prompt = jsonPrompt;
				}
				formats.push(formatObj);
			}
		}
	}

	return formats.length > 0 ? formats : ['markdown'];
}

function buildDirectPayload(
	ctx: IExecuteFunctions,
	itemIndex: number,
	additional: IDataObject,
): IDataObject | IDataObject[] {
	const inputMode = ctx.getNodeParameter('directInputMode', itemIndex, 'builder') as string;
	if (inputMode === 'json') {
		const rawJson = ctx.getNodeParameter('directActionsJson', itemIndex);
		return parseDirectActionsJson(ctx, itemIndex, rawJson);
	}

	const actionType = ctx.getNodeParameter('directActionType', itemIndex) as DirectActionType;
	const targetMode = (
		actionType === 'fill'
			? ctx.getNodeParameter('fillTargetMode', itemIndex, 'ref')
			: ctx.getNodeParameter('targetMode', itemIndex, 'ref')
	) as TargetMode;
	const ref = (
		actionType === 'fill'
			? ctx.getNodeParameter('fillTargetRef', itemIndex, '')
			: ctx.getNodeParameter('targetRef', itemIndex, '')
	) as string;
	const selectorValue = (
		actionType === 'fill'
			? ctx.getNodeParameter('fillSelectorValue', itemIndex, '')
			: ctx.getNodeParameter('selectorValue', itemIndex, '')
	) as string;
	const rawSeq = ctx.getNodeParameter('targetSeq', itemIndex, -1) as number;
	const rawMatchIndex = ctx.getNodeParameter('matchIndex', itemIndex, -1) as number;

	return buildDirectActionFromFields(ctx, itemIndex, {
		actionType,
		targetMode,
		ref,
		seq: typeof rawSeq === 'number' && rawSeq >= 0 ? rawSeq : undefined,
		selectorValue,
		matchIndex: typeof rawMatchIndex === 'number' && rawMatchIndex >= 0 ? rawMatchIndex : undefined,
		x: ctx.getNodeParameter('tapX', itemIndex, 0) as number,
		y: ctx.getNodeParameter('tapY', itemIndex, 0) as number,
		text: ctx.getNodeParameter('actionText', itemIndex, '') as string,
		clearField: ctx.getNodeParameter('clearField', itemIndex, true) as boolean,
		stealth: getOptionalBoolean(additional, 'stealth') ?? false,
		startX: ctx.getNodeParameter('startX', itemIndex, 500) as number,
		startY: ctx.getNodeParameter('startY', itemIndex, 1500) as number,
		endX: ctx.getNodeParameter('endX', itemIndex, 500) as number,
		endY: ctx.getNodeParameter('endY', itemIndex, 500) as number,
		durationMs: ctx.getNodeParameter('swipeDurationMs', itemIndex, 300) as number,
		keyName: ctx.getNodeParameter('keyName', itemIndex, 'Enter') as string,
		appId: ctx.getNodeParameter('directAppId', itemIndex, '') as string,
		activity: ctx.getNodeParameter('directActivity', itemIndex, '') as string,
		openUrl: ctx.getNodeParameter('directOpenUrl', itemIndex, '') as string,
		clipboardText: ctx.getNodeParameter('clipboardText', itemIndex, '') as string,
		waitMs: ctx.getNodeParameter('waitMs', itemIndex, 1000) as number,
	});
}

async function executeScrape(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: string,
): Promise<IDataObject[]> {
	if (operation === 'getStatus') {
		const taskId = requireNonEmptyString(
			ctx,
			itemIndex,
			ctx.getNodeParameter('taskId', itemIndex) as string,
			'Task ID',
		);
		const options = ctx.getNodeParameter('options', itemIndex, {}) as IDataObject;
		const qs: IDataObject = {};
		const workspaceId = getOptionalString(options, 'workspaceId');
		const expiresIn = getOptionalPositiveInt(options, 'expiresIn');
		if (workspaceId) qs.workspaceId = workspaceId;
		if (expiresIn !== undefined) qs.expiresIn = expiresIn;

		const response = await lusorApiRequest(ctx, itemIndex, {
			method: 'GET',
			path: `/v1/scrape/${encodeURIComponent(taskId)}`,
			qs,
		});
		return [toDataObject(response, { id: taskId })];
	}

	const url = requireNonEmptyString(
		ctx,
		itemIndex,
		ctx.getNodeParameter('url', itemIndex) as string,
		'URL',
	);
	const selectedFormats = ctx.getNodeParameter('formats', itemIndex, ['markdown']) as string[];
	const waitForCompletion = ctx.getNodeParameter('waitForCompletion', itemIndex, true) as boolean;
	const additional = ctx.getNodeParameter('additionalFields', itemIndex, {}) as IDataObject;

	const formats = buildScrapeFormats(ctx, itemIndex, selectedFormats, url);
	const body: IDataObject = { url, formats };

	const app = getOptionalString(additional, 'app');
	const device = getOptionalString(additional, 'device');
	const workspaceId = getOptionalString(additional, 'workspaceId');
	const read = getOptionalString(additional, 'read');
	const maxScreens = getOptionalPositiveInt(additional, 'maxScreens');
	const maxSecondsPerVideo = getOptionalPositiveInt(additional, 'maxSecondsPerVideo');
	const expiresIn = getOptionalPositiveInt(additional, 'expiresIn');
	const freshLaunch = getOptionalBoolean(additional, 'freshLaunch');
	const captureCaptions = getOptionalBoolean(additional, 'captureCaptions');
	const callbackUrl = getOptionalCallbackUrl(ctx, itemIndex, additional);

	if (app) body.app = app;
	if (device) body.device = device;
	if (workspaceId) body.workspaceId = workspaceId;
	if (read) body.read = read;
	if (maxScreens !== undefined) body.maxScreens = maxScreens;
	if (selectedFormats.includes('video')) {
		if (maxSecondsPerVideo !== undefined) body.maxSecondsPerVideo = maxSecondsPerVideo;
		if (captureCaptions !== undefined) body.captureCaptions = captureCaptions;
	}
	if (expiresIn !== undefined) body.expiresIn = expiresIn;
	if (freshLaunch === true) body.freshLaunch = true;
	if (callbackUrl) body.callbackUrl = callbackUrl;

	const started = await lusorApiRequest(ctx, itemIndex, {
		method: 'POST',
		path: '/v1/scrape',
		body,
	});
	const taskId = extractTaskId(ctx, itemIndex, started, 'Scrape');
	if (!waitForCompletion) {
		return [isPlainObject(started) ? (started as IDataObject) : { id: taskId }];
	}

	const pollIntervalSeconds = (additional.pollIntervalSeconds as number | undefined) ?? 2;
	const timeoutSeconds = (additional.timeoutSeconds as number | undefined) ?? 300;
	const finalResult = await pollLusorTask({
		ctx,
		itemIndex,
		taskId,
		taskLabel: 'Scrape',
		statusPath: `/v1/scrape/${encodeURIComponent(taskId)}`,
		workspaceId,
		expiresIn,
		pollIntervalSeconds,
		timeoutSeconds,
		terminalStatuses: SCRAPE_TERMINAL_STATUSES,
	});

	if (finalResult.status === 'failed' || finalResult.status === 'cancelled') {
		const detail =
			typeof finalResult.error === 'string' && finalResult.error.length > 0
				? finalResult.error
				: `Scrape ${taskId} ended with status ${String(finalResult.status)}`;
		throw new NodeOperationError(ctx.getNode(), detail, { itemIndex });
	}
	return [finalResult];
}

async function executeSearch(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: string,
): Promise<IDataObject[]> {
	if (operation === 'getStatus') {
		const taskId = requireNonEmptyString(
			ctx,
			itemIndex,
			ctx.getNodeParameter('taskId', itemIndex) as string,
			'Task ID',
		);
		const options = ctx.getNodeParameter('options', itemIndex, {}) as IDataObject;
		const qs: IDataObject = {};
		const workspaceId = getOptionalString(options, 'workspaceId');
		const expiresIn = getOptionalPositiveInt(options, 'expiresIn');
		if (workspaceId) qs.workspaceId = workspaceId;
		if (expiresIn !== undefined) qs.expiresIn = expiresIn;

		const response = await lusorApiRequest(ctx, itemIndex, {
			method: 'GET',
			path: `/v1/search/${encodeURIComponent(taskId)}`,
			qs,
		});
		return [toDataObject(response, { id: taskId })];
	}

	const query = requireNonEmptyString(
		ctx,
		itemIndex,
		ctx.getNodeParameter('query', itemIndex) as string,
		'Query',
	);
	const appChoice = ctx.getNodeParameter('searchApp', itemIndex) as string;
	const app =
		appChoice === 'custom'
			? requireNonEmptyString(
					ctx,
					itemIndex,
					ctx.getNodeParameter('customSearchApp', itemIndex) as string,
					'Custom App ID',
				)
			: appChoice;
	const limit = ctx.getNodeParameter('searchLimit', itemIndex, 10) as number;
	const waitForCompletion = ctx.getNodeParameter('waitForCompletion', itemIndex, true) as boolean;
	const additional = ctx.getNodeParameter('additionalFields', itemIndex, {}) as IDataObject;

	const body: IDataObject = {
		query,
		app,
		format: 'video',
		limit,
	};

	const device = getOptionalString(additional, 'device');
	const workspaceId = getOptionalString(additional, 'workspaceId');
	const read = getOptionalString(additional, 'read');
	const maxSecondsPerVideo = getOptionalPositiveInt(additional, 'maxSecondsPerVideo');
	const expiresIn = getOptionalPositiveInt(additional, 'expiresIn');
	const freshLaunch = getOptionalBoolean(additional, 'freshLaunch');
	const captureCaptions = getOptionalBoolean(additional, 'captureCaptions');
	const callbackUrl = getOptionalCallbackUrl(ctx, itemIndex, additional);

	if (device) body.device = device;
	if (workspaceId) body.workspaceId = workspaceId;
	if (read) body.read = read;
	if (maxSecondsPerVideo !== undefined) body.maxSecondsPerVideo = maxSecondsPerVideo;
	if (captureCaptions !== undefined) body.captureCaptions = captureCaptions;
	if (freshLaunch === true) body.freshLaunch = true;
	if (expiresIn !== undefined) body.expiresIn = expiresIn;
	if (callbackUrl) body.callbackUrl = callbackUrl;

	const started = await lusorApiRequest(ctx, itemIndex, {
		method: 'POST',
		path: '/v1/search',
		body,
	});
	const taskId = extractTaskId(ctx, itemIndex, started, 'Search');
	if (!waitForCompletion) {
		return [isPlainObject(started) ? (started as IDataObject) : { id: taskId }];
	}

	const pollIntervalSeconds = (additional.pollIntervalSeconds as number | undefined) ?? 3;
	const timeoutSeconds = (additional.timeoutSeconds as number | undefined) ?? 600;
	const finalResult = await pollLusorTask({
		ctx,
		itemIndex,
		taskId,
		taskLabel: 'Search',
		statusPath: `/v1/search/${encodeURIComponent(taskId)}`,
		workspaceId,
		expiresIn,
		pollIntervalSeconds,
		timeoutSeconds,
		terminalStatuses: SCRAPE_TERMINAL_STATUSES,
	});

	if (finalResult.status === 'failed' || finalResult.status === 'cancelled') {
		const detail =
			typeof finalResult.error === 'string' && finalResult.error.length > 0
				? finalResult.error
				: `Search ${taskId} ended with status ${String(finalResult.status)}`;
		throw new NodeOperationError(ctx.getNode(), detail, { itemIndex });
	}
	return [finalResult];
}

async function executeCrawl(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: string,
): Promise<IDataObject[]> {
	if (operation === 'getStatus' || operation === 'getErrors') {
		const taskId = requireNonEmptyString(
			ctx,
			itemIndex,
			ctx.getNodeParameter('taskId', itemIndex) as string,
			'Task ID',
		);
		const options = ctx.getNodeParameter('options', itemIndex, {}) as IDataObject;
		const qs: IDataObject = {};
		const workspaceId = getOptionalString(options, 'workspaceId');
		const expiresIn = getOptionalPositiveInt(options, 'expiresIn');
		if (workspaceId) qs.workspaceId = workspaceId;
		if (operation === 'getStatus' && expiresIn !== undefined) qs.expiresIn = expiresIn;

		const suffix = operation === 'getErrors' ? '/errors' : '';
		const response = await lusorApiRequest(ctx, itemIndex, {
			method: 'GET',
			path: `/v1/crawl/${encodeURIComponent(taskId)}${suffix}`,
			qs,
		});
		return [toDataObject(response, { id: taskId })];
	}

	const url = requireNonEmptyString(
		ctx,
		itemIndex,
		ctx.getNodeParameter('url', itemIndex) as string,
		'Start URL',
	);
	const limit = ctx.getNodeParameter('crawlLimit', itemIndex, 10) as number;
	const waitForCompletion = ctx.getNodeParameter('waitForCompletion', itemIndex, true) as boolean;
	const additional = ctx.getNodeParameter('additionalFields', itemIndex, {}) as IDataObject;

	const body: IDataObject = { url, limit };

	const device = getOptionalString(additional, 'device');
	const workspaceId = getOptionalString(additional, 'workspaceId');
	const read = getOptionalString(additional, 'read');
	const continueFrom = getOptionalString(additional, 'continueFrom');
	const resume = getOptionalString(additional, 'resume');
	const includePathsRaw = getOptionalString(additional, 'includePaths');
	const excludePathsRaw = getOptionalString(additional, 'excludePaths');
	const crawlFormat = getOptionalString(additional, 'crawlFormat');
	const haltOnInterruption = getOptionalBoolean(additional, 'haltOnInterruption');
	const freshLaunch = getOptionalBoolean(additional, 'freshLaunch');
	const expiresIn = getOptionalPositiveInt(additional, 'expiresIn');
	const callbackUrl = getOptionalCallbackUrl(ctx, itemIndex, additional);

	if (typeof additional.maxDiscoveryDepth === 'number') {
		body.maxDiscoveryDepth = Math.trunc(additional.maxDiscoveryDepth);
	}
	if (haltOnInterruption !== undefined) body.haltOnInterruption = haltOnInterruption;
	if (freshLaunch === true) body.freshLaunch = true;
	if (includePathsRaw) body.includePaths = parseStringList(includePathsRaw);
	if (excludePathsRaw) body.excludePaths = parseStringList(excludePathsRaw);
	if (continueFrom) {
		body.continueFrom = continueFrom;
		if (resume) body.resume = resume;
	}
	if (crawlFormat) {
		const scrapeOptions: IDataObject = { formats: [crawlFormat] };
		if (crawlFormat === 'video') {
			const maxSecondsPerVideo = getOptionalPositiveInt(additional, 'maxSecondsPerVideo');
			const captureCaptions = getOptionalBoolean(additional, 'captureCaptions');
			if (maxSecondsPerVideo !== undefined) scrapeOptions.maxSecondsPerVideo = maxSecondsPerVideo;
			if (captureCaptions !== undefined) scrapeOptions.captureCaptions = captureCaptions;
		}
		body.scrapeOptions = scrapeOptions;
	}
	if (read) body.read = read;
	if (device) body.device = device;
	if (workspaceId) body.workspaceId = workspaceId;
	if (expiresIn !== undefined) body.expiresIn = expiresIn;
	if (callbackUrl) body.callbackUrl = callbackUrl;

	const started = await lusorApiRequest(ctx, itemIndex, {
		method: 'POST',
		path: '/v1/crawl',
		body,
	});
	const taskId = extractTaskId(ctx, itemIndex, started, 'Crawl');
	if (!waitForCompletion) {
		return [isPlainObject(started) ? (started as IDataObject) : { id: taskId }];
	}

	const pollIntervalSeconds = (additional.pollIntervalSeconds as number | undefined) ?? 5;
	const timeoutSeconds = (additional.timeoutSeconds as number | undefined) ?? 900;
	const finalResult = await pollLusorTask({
		ctx,
		itemIndex,
		taskId,
		taskLabel: 'Crawl',
		statusPath: `/v1/crawl/${encodeURIComponent(taskId)}`,
		workspaceId,
		expiresIn,
		pollIntervalSeconds,
		timeoutSeconds,
		terminalStatuses: CRAWL_TERMINAL_STATUSES,
	});
	return [finalResult];
}

async function executeMap(ctx: IExecuteFunctions, itemIndex: number): Promise<IDataObject[]> {
	const url = requireNonEmptyString(
		ctx,
		itemIndex,
		ctx.getNodeParameter('url', itemIndex) as string,
		'App URL',
	);
	const additional = ctx.getNodeParameter('additionalFields', itemIndex, {}) as IDataObject;

	const body: IDataObject = { url };
	const search = getOptionalString(additional, 'search');
	const device = getOptionalString(additional, 'device');
	const workspaceId = getOptionalString(additional, 'workspaceId');
	const limit = getOptionalPositiveInt(additional, 'limit');

	if (search) body.search = search;
	if (limit !== undefined) body.limit = limit;
	if (device) body.device = device;
	if (workspaceId) body.workspaceId = workspaceId;

	const response = await lusorApiRequest(ctx, itemIndex, {
		method: 'POST',
		path: '/v1/map',
		body,
	});
	return [toDataObject(response)];
}

async function executeInteract(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: string,
): Promise<IDataObject[]> {
	if (operation === 'getState') {
		const taskId = requireNonEmptyString(
			ctx,
			itemIndex,
			ctx.getNodeParameter('taskId', itemIndex) as string,
			'Task ID',
		);
		const options = ctx.getNodeParameter('options', itemIndex, {}) as IDataObject;
		const qs: IDataObject = {};
		const workspaceId = getOptionalString(options, 'workspaceId');
		if (workspaceId) qs.workspaceId = workspaceId;

		const response = await lusorApiRequest(ctx, itemIndex, {
			method: 'GET',
			path: `/v1/interact/${encodeURIComponent(taskId)}`,
			qs,
		});
		return [toDataObject(response, { id: taskId })];
	}

	if (operation === 'stop') {
		const taskId = requireNonEmptyString(
			ctx,
			itemIndex,
			ctx.getNodeParameter('taskId', itemIndex) as string,
			'Task ID',
		);
		const options = ctx.getNodeParameter('options', itemIndex, {}) as IDataObject;
		const qs: IDataObject = {};
		const workspaceId = getOptionalString(options, 'workspaceId');
		if (workspaceId) qs.workspaceId = workspaceId;

		const response = await lusorApiRequest(ctx, itemIndex, {
			method: 'POST',
			path: `/v1/interact/${encodeURIComponent(taskId)}/stop`,
			qs,
		});
		return [toDataObject(response, { id: taskId })];
	}

	const turnMode = ctx.getNodeParameter('turnMode', itemIndex) as 'prompt' | 'code' | 'direct';
	const waitForCompletion = ctx.getNodeParameter(
		'interactWaitForCompletion',
		itemIndex,
		true,
	) as boolean;
	const additional = ctx.getNodeParameter('additionalFields', itemIndex, {}) as IDataObject;

	const body: IDataObject = {};
	if (turnMode === 'prompt') {
		body.prompt = requireNonEmptyString(
			ctx,
			itemIndex,
			ctx.getNodeParameter('interactPrompt', itemIndex) as string,
			'Prompt',
		);
	} else if (turnMode === 'code') {
		body.code = requireNonEmptyString(
			ctx,
			itemIndex,
			ctx.getNodeParameter('interactCode', itemIndex) as string,
			'Code',
		);
	} else {
		body.direct = buildDirectPayload(ctx, itemIndex, additional);
	}

	const workspaceId = getOptionalString(additional, 'workspaceId');
	const read = getOptionalString(additional, 'read');
	const haltOnInterruption = getOptionalBoolean(additional, 'haltOnInterruption');
	const formats = additional.formats;

	const formatList = Array.isArray(formats)
		? formats.filter((entry): entry is string => typeof entry === 'string')
		: [];
	if (formatList.length > 0) {
		body.formats = formatList;
		if (formatList.includes('video')) {
			const maxSecondsPerVideo = getOptionalPositiveInt(additional, 'maxSecondsPerVideo');
			const captureCaptions = getOptionalBoolean(additional, 'captureCaptions');
			if (maxSecondsPerVideo !== undefined) body.maxSecondsPerVideo = maxSecondsPerVideo;
			if (captureCaptions !== undefined) body.captureCaptions = captureCaptions;
		}
	}
	if (read) body.read = read;
	if (workspaceId) body.workspaceId = workspaceId;
	if (haltOnInterruption !== undefined) body.haltOnInterruption = haltOnInterruption;

	let path: string;
	let fallbackTaskId: string | undefined;
	if (operation === 'start') {
		const rawUrl = (ctx.getNodeParameter('interactUrl', itemIndex, '') as string).trim();
		if (rawUrl.length > 0) {
			body.url = rawUrl;
		} else if (turnMode !== 'direct') {
			throw new NodeOperationError(
				ctx.getNode(),
				'URL is required to start a Prompt or Code interact turn. Omit URL only for Direct Actions.',
				{ itemIndex },
			);
		}
		const device = getOptionalString(additional, 'device');
		const expiresIn = getOptionalPositiveInt(additional, 'expiresIn');
		const freshLaunch = getOptionalBoolean(additional, 'freshLaunch');
		if (device) body.device = device;
		if (expiresIn !== undefined) body.expiresIn = expiresIn;
		if (freshLaunch === true) {
			if (!body.url) {
				throw new NodeOperationError(
					ctx.getNode(),
					'Fresh Launch requires a URL on Start Turn.',
					{ itemIndex },
				);
			}
			body.freshLaunch = true;
		}
		path = '/v1/interact';
	} else {
		const taskId = requireNonEmptyString(
			ctx,
			itemIndex,
			ctx.getNodeParameter('taskId', itemIndex) as string,
			'Task ID',
		);
		fallbackTaskId = taskId;
		path = `/v1/interact/${encodeURIComponent(taskId)}`;
	}

	const started = await lusorApiRequest(ctx, itemIndex, {
		method: 'POST',
		path,
		body,
	});
	const taskId =
		isPlainObject(started) && typeof started.id === 'string' && started.id.trim().length > 0
			? started.id
			: fallbackTaskId ?? extractTaskId(ctx, itemIndex, started, 'Interact');

	if (!waitForCompletion) {
		return [isPlainObject(started) ? { id: taskId, ...(started as IDataObject) } : { id: taskId }];
	}

	const pollIntervalSeconds = (additional.pollIntervalSeconds as number | undefined) ?? 2;
	const timeoutSeconds = (additional.timeoutSeconds as number | undefined) ?? 300;
	const finalResult = await pollLusorTask({
		ctx,
		itemIndex,
		taskId,
		taskLabel: 'Interact',
		statusPath: `/v1/interact/${encodeURIComponent(taskId)}`,
		workspaceId,
		pollIntervalSeconds,
		timeoutSeconds,
		terminalStatuses: AGENT_TERMINAL_STATUSES,
	});
	return [finalResult];
}

async function executeAgent(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: string,
): Promise<IDataObject[]> {
	if (operation === 'getStatus') {
		const taskId = requireNonEmptyString(
			ctx,
			itemIndex,
			ctx.getNodeParameter('taskId', itemIndex) as string,
			'Task ID',
		);
		const options = ctx.getNodeParameter('options', itemIndex, {}) as IDataObject;
		const qs: IDataObject = {};
		const workspaceId = getOptionalString(options, 'workspaceId');
		const expiresIn = getOptionalPositiveInt(options, 'expiresIn');
		if (workspaceId) qs.workspaceId = workspaceId;
		if (expiresIn !== undefined) qs.expiresIn = expiresIn;

		const response = await lusorApiRequest(ctx, itemIndex, {
			method: 'GET',
			path: `/v1/agent/${encodeURIComponent(taskId)}`,
			qs,
		});
		return [toDataObject(response, { id: taskId })];
	}

	if (operation === 'stop') {
		const taskId = requireNonEmptyString(
			ctx,
			itemIndex,
			ctx.getNodeParameter('taskId', itemIndex) as string,
			'Task ID',
		);
		const options = ctx.getNodeParameter('options', itemIndex, {}) as IDataObject;
		const workspaceId = getOptionalString(options, 'workspaceId');
		const body: IDataObject = workspaceId ? { workspaceId } : {};

		const response = await lusorApiRequest(ctx, itemIndex, {
			method: 'POST',
			path: `/v1/sessions/${encodeURIComponent(taskId)}/stop`,
			body,
		});
		return [toDataObject(response, { id: taskId })];
	}

	const prompt = requireNonEmptyString(
		ctx,
		itemIndex,
		ctx.getNodeParameter('agentPrompt', itemIndex) as string,
		'Prompt',
	);
	const waitForCompletion = ctx.getNodeParameter('waitForCompletion', itemIndex, true) as boolean;
	const additional = ctx.getNodeParameter('additionalFields', itemIndex, {}) as IDataObject;

	const body: IDataObject = { prompt };
	const device = getOptionalString(additional, 'device');
	const workspaceId = getOptionalString(additional, 'workspaceId');
	const read = getOptionalString(additional, 'read');
	const maxCredits = getOptionalPositiveInt(additional, 'maxCredits');
	const expiresIn = getOptionalPositiveInt(additional, 'expiresIn');
	const schema = parseJsonObjectField(ctx, itemIndex, additional.schema, 'Output JSON Schema');
	const callbackUrl = getOptionalCallbackUrl(ctx, itemIndex, additional);

	if (schema && Object.keys(schema).length > 0) body.schema = schema;
	if (device) body.device = device;
	if (workspaceId) body.workspaceId = workspaceId;
	if (read) body.read = read;
	if (maxCredits !== undefined) body.maxCredits = maxCredits;
	if (expiresIn !== undefined) body.expiresIn = expiresIn;
	if (callbackUrl) body.callbackUrl = callbackUrl;

	const started = await lusorApiRequest(ctx, itemIndex, {
		method: 'POST',
		path: '/v1/agent',
		body,
	});
	const taskId = extractTaskId(ctx, itemIndex, started, 'Agent');
	if (!waitForCompletion) {
		return [isPlainObject(started) ? (started as IDataObject) : { id: taskId }];
	}

	const pollIntervalSeconds = (additional.pollIntervalSeconds as number | undefined) ?? 2;
	const timeoutSeconds = (additional.timeoutSeconds as number | undefined) ?? 600;
	const finalResult = await pollLusorTask({
		ctx,
		itemIndex,
		taskId,
		taskLabel: 'Agent',
		statusPath: `/v1/agent/${encodeURIComponent(taskId)}`,
		workspaceId,
		expiresIn,
		pollIntervalSeconds,
		timeoutSeconds,
		terminalStatuses: AGENT_TERMINAL_STATUSES,
	});
	return [finalResult];
}

async function executeDevice(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: string,
): Promise<IDataObject[]> {
	const options = ctx.getNodeParameter('options', itemIndex, {}) as IDataObject;
	const workspaceId = getOptionalString(options, 'workspaceId');
	const qs: IDataObject = {};
	if (workspaceId) qs.workspaceId = workspaceId;

	const response = await lusorApiRequest(ctx, itemIndex, {
		method: 'GET',
		path: '/v1/devices',
		qs,
	});

	let devices: IDataObject[] = [];
	if (Array.isArray(response)) {
		devices = response.filter(isPlainObject) as IDataObject[];
	} else if (isPlainObject(response) && Array.isArray(response.data)) {
		devices = response.data.filter(isPlainObject) as IDataObject[];
	}

	if (operation === 'get') {
		const deviceId = requireNonEmptyString(
			ctx,
			itemIndex,
			ctx.getNodeParameter('deviceId', itemIndex) as string,
			'Device ID',
		);
		const match = devices.find((device) => device.id === deviceId);
		if (!match) {
			throw new NodeOperationError(
				ctx.getNode(),
				`Device "${deviceId}" was not found in the workspace.`,
				{ itemIndex },
			);
		}
		return [match];
	}

	return devices;
}

export class Lusor implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Lusor',
		name: 'lusor',
		icon: {
			light: 'file:lusor.svg',
			dark: 'file:lusor.dark.svg',
		},
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Extract mobile app data and run real iPhone and Android automation with Lusor',
		defaults: {
			name: 'Lusor',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'lusorApi',
				required: true,
			},
		],
		properties: [resourceProperty, ...operationProperties, ...fieldProperties],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
			try {
				const resource = this.getNodeParameter('resource', itemIndex) as LusorResource;
				const operation = this.getNodeParameter('operation', itemIndex) as string;

				let results: IDataObject[];
				switch (resource) {
					case 'scrape':
						results = await executeScrape(this, itemIndex, operation);
						break;
					case 'search':
						results = await executeSearch(this, itemIndex, operation);
						break;
					case 'crawl':
						results = await executeCrawl(this, itemIndex, operation);
						break;
					case 'map':
						results = await executeMap(this, itemIndex);
						break;
					case 'interact':
						results = await executeInteract(this, itemIndex, operation);
						break;
					case 'agent':
						results = await executeAgent(this, itemIndex, operation);
						break;
					case 'device':
						results = await executeDevice(this, itemIndex, operation);
						break;
					default: {
						const _exhaustive: never = resource;
						throw new NodeOperationError(
							this.getNode(),
							`Unsupported resource: ${String(_exhaustive)}`,
							{ itemIndex },
						);
					}
				}

				for (const record of results) {
					returnData.push({
						json: record,
						pairedItem: { item: itemIndex },
					});
				}
			} catch (error) {
				let apiKey = '';
				try {
					apiKey = (await readCredentials(this, itemIndex)).apiKey;
				} catch {
					apiKey = '';
				}
				const safeMessage = extractErrorMessage(error, apiKey);
				if (this.continueOnFail()) {
					returnData.push({
						json: {
							error: safeMessage,
						},
						pairedItem: { item: itemIndex },
					});
					continue;
				}
				if (error instanceof NodeApiError) {
					throw new NodeApiError(this.getNode(), sanitizeErrorPayload(error, apiKey), {
						itemIndex,
						message: safeMessage,
					});
				}
				if (error instanceof NodeOperationError) {
					throw new NodeOperationError(this.getNode(), error, {
						itemIndex,
						message: safeMessage,
					});
				}
				throw new NodeOperationError(this.getNode(), safeMessage, { itemIndex });
			}
		}

		return [returnData];
	}
}
