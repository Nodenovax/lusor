import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

const { Expression, NodeHelpers, Workflow } = require('n8n-workflow');
if (typeof Expression?.registerLegacyEvaluator === 'function') {
	const workflowRequire = createRequire(require.resolve('n8n-workflow'));
	const { Tournament } = workflowRequire('@n8n/tournament');
	Expression.registerLegacyEvaluator(Tournament);
}
const { Lusor } = require('../dist/nodes/Lusor/Lusor.node.js');
const {
	parseCallbackUrl,
	redactSecret,
	validateCallbackUrl,
} = require('../dist/nodes/Lusor/transport.js');
const {
	LusorTrigger,
	MAX_SEEN_EVENT_IDS,
	mergeSeenEventIds,
	recordSeenEventId,
	resetDedupSlotsForTest,
} = require('../dist/nodes/LusorTrigger/LusorTrigger.node.js');
const { verifyLusorWebhookSignature } = require('../dist/nodes/LusorTrigger/webhook-signature.js');

test.beforeEach(() => {
	resetDedupSlotsForTest();
});

function signPayload(secret, timestamp, rawBody) {
	const digest = createHmac('sha256', secret)
		.update(`${timestamp}.`, 'utf8')
		.update(rawBody)
		.digest('hex');
	return `v1=${digest}`;
}

function createHookMockContext(opts = {}) {
	const calls = [];
	const queue = [...(opts.responses ?? [])];
	const staticData = opts.staticData ?? {};
	const node = {
		id: 'lusor-trigger-node',
		name: 'Lusor Trigger',
		type: 'n8n-nodes-lusor.lusorTrigger',
		typeVersion: 1,
		position: [0, 0],
		parameters: {},
	};

	const ctx = {
		getNode: () => node,
		getMode: () => opts.mode ?? 'trigger',
		getActivationMode: () => 'activate',
		getWebhookName: () => 'default',
		getNodeWebhookUrl: () => opts.webhookUrl ?? 'https://n8n.example.com/webhook/lusor-1/webhook',
		getWorkflowStaticData: (type) => {
			assert.equal(type, 'node');
			return staticData;
		},
		getCredentials: async (name) => {
			assert.equal(name, 'lusorApi');
			return (
				opts.credentials ?? {
					apiKey: ['unit', 'test', 'credential', 'token'].join('-'),
					baseUrl: 'https://api.lusor.ai',
				}
			);
		},
		getNodeParameter: (name, fallback) => {
			if (opts.params && name in opts.params) {
				return opts.params[name];
			}
			return fallback;
		},
		helpers: {
			httpRequestWithAuthentication: async function (credentialType, options) {
				const record = { credentialType, options };
				calls.push(record);
				if (queue.length === 0) {
					throw new Error(`Unexpected HTTP call #${calls.length}: ${options.method} ${options.url}`);
				}
				const next = queue.shift();
				if (typeof next === 'function') {
					return await next(record);
				}
				return next;
			},
		},
	};

	return { ctx, calls, staticData };
}

function createWebhookMockContext(opts = {}) {
	const calls = [];
	const queue = [...(opts.responses ?? [])];
	const staticData = opts.staticData ?? {};
	const sent = { statusCode: null, body: null };
	const node = {
		id: 'lusor-trigger-node',
		name: 'Lusor Trigger',
		type: 'n8n-nodes-lusor.lusorTrigger',
		typeVersion: 1,
		position: [0, 0],
		parameters: {},
	};

	const res = {
		status(code) {
			sent.statusCode = code;
			return {
				json(payload) {
					sent.body = payload;
					return res;
				},
			};
		},
	};

	const reqObj = opts.req ?? {
		rawBody: opts.rawBody,
	};

	const ctx = {
		getNode: () => node,
		getMode: () => opts.mode ?? 'trigger',
		getWebhookName: () => 'default',
		getNodeWebhookUrl: () => opts.webhookUrl ?? 'https://n8n.example.com/webhook/lusor-1/webhook',
		getWorkflowStaticData: (type) => {
			assert.equal(type, 'node');
			return staticData;
		},
		getRequestObject: () => reqObj,
		getResponseObject: () => res,
		getHeaderData: () => opts.headers ?? {},
		getBodyData: () => opts.body ?? {},
		getCredentials: async (name) => {
			assert.equal(name, 'lusorApi');
			return (
				opts.credentials ?? {
					apiKey: ['unit', 'test', 'credential', 'token'].join('-'),
					baseUrl: 'https://api.lusor.ai',
				}
			);
		},
		getNodeParameter: (name, fallback) => {
			if (opts.params && name in opts.params) {
				return opts.params[name];
			}
			return fallback;
		},
		helpers: {
			returnJsonArray: (items) =>
				(Array.isArray(items) ? items : [items]).map((item) => ({ json: item })),
			httpRequestWithAuthentication: async function (credentialType, options) {
				const record = { credentialType, options };
				calls.push(record);
				if (queue.length === 0) {
					throw new Error(`Unexpected HTTP call #${calls.length}: ${options.method} ${options.url}`);
				}
				const next = queue.shift();
				if (typeof next === 'function') {
					return await next(record);
				}
				return next;
			},
		},
	};

	return { ctx, calls, staticData, sent };
}

function createActionMockContext(opts) {
	const calls = [];
	const queue = [...(opts.responses ?? [])];
	const node = {
		id: 'lusor-action-node',
		name: 'Lusor',
		type: 'n8n-nodes-lusor.lusor',
		typeVersion: 1,
		position: [0, 0],
		parameters: {},
	};

	const ctx = {
		getInputData: () => [{ json: {} }],
		getNode: () => node,
		continueOnFail: () => false,
		getCredentials: async (name) => {
			assert.equal(name, 'lusorApi');
			return {
				apiKey: ['unit', 'test', 'credential', 'token'].join('-'),
				baseUrl: 'https://api.lusor.ai',
			};
		},
		getNodeParameter: (name, _index, fallback) => {
			if (name in opts.params) {
				return opts.params[name];
			}
			return fallback;
		},
		helpers: {
			httpRequestWithAuthentication: async function (credentialType, options) {
				const record = { credentialType, options };
				calls.push(record);
				if (queue.length === 0) {
					throw new Error(`Unexpected HTTP call #${calls.length}: ${options.method} ${options.url}`);
				}
				return queue.shift();
			},
		},
	};

	return { ctx, calls };
}

test('LusorTrigger package registration, codex, icons, and metadata', () => {
	const pkg = JSON.parse(fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'));
	assert.equal(pkg.version, '0.2.0');
	assert.equal(Object.keys(pkg.dependencies ?? {}).length, 0);
	assert.ok(pkg.n8n.nodes.includes('dist/nodes/LusorTrigger/LusorTrigger.node.js'));

	const trigger = new LusorTrigger();
	assert.equal(trigger.description.name, 'lusorTrigger');
	assert.equal(trigger.description.displayName, 'Lusor Trigger');
	assert.deepEqual(trigger.description.inputs, []);
	assert.deepEqual(trigger.description.group, ['trigger']);
	const optionsProp = trigger.description.properties.find((prop) => prop.name === 'options');
	assert.deepEqual(optionsProp, {
		displayName: 'Webhook Body Mode',
		name: 'options',
		type: 'hidden',
		default: {
			binaryData: true,
		},
	});
	const additionalOptionsProp = trigger.description.properties.find(
		(prop) => prop.name === 'additionalOptions',
	);
	assert.ok(additionalOptionsProp && Array.isArray(additionalOptionsProp.options));
	assert.equal(additionalOptionsProp.type, 'collection');
	assert.equal(additionalOptionsProp.displayName, 'Options');
	assert.deepEqual(additionalOptionsProp.default, {});
	assert.deepEqual(
		additionalOptionsProp.options.map((opt) => opt.name),
		['fetchFullResult', 'includeTestEvents', 'workspaceId'],
	);
	assert.equal(
		additionalOptionsProp.options.some((opt) => opt.name === 'verifySignature'),
		false,
		'LusorTrigger must not expose verifySignature opt-out',
	);
	assert.ok(fs.existsSync(path.join(pkgRoot, 'dist/nodes/LusorTrigger/lusor.svg')));
	assert.ok(fs.existsSync(path.join(pkgRoot, 'dist/nodes/LusorTrigger/lusor.dark.svg')));
	assert.ok(fs.existsSync(path.join(pkgRoot, 'dist/nodes/LusorTrigger/LusorTrigger.node.json')));
});

test('verifyLusorWebhookSignature validates HMAC-SHA256, rotation overlap, and fails closed', () => {
	const primarySecret = ['whsec', 'primary', 'test', 'secret', '001'].join('_');
	const previousSecret = ['whsec', 'previous', 'test', 'secret', '002'].join('_');
	const rawBody = JSON.stringify({
		id: 'evt_1',
		type: 'run.completed',
		run: { id: 'ses_1', kind: 'agent', status: 'completed' },
	});
	const now = 1_760_000_000;
	const ts = String(now - 30);
	const validSig = signPayload(primarySecret, ts, rawBody);

	assert.deepEqual(
		verifyLusorWebhookSignature({
			rawBody: Buffer.from(rawBody, 'utf8'),
			timestampHeader: ts,
			signatureHeader: validSig,
			signingSecret: primarySecret,
			nowSeconds: now,
		}),
		{ ok: true, timestamp: Number(ts) },
	);

	const rotatedHeader = `v0=deadbeef, ${signPayload(previousSecret, ts, rawBody)}, ${validSig}`;
	assert.deepEqual(
		verifyLusorWebhookSignature({
			rawBody,
			timestampHeader: ts,
			signatureHeader: rotatedHeader,
			signingSecret: primarySecret,
			nowSeconds: now,
		}),
		{ ok: true, timestamp: Number(ts) },
	);

	const utf8Body = Buffer.from(
		JSON.stringify({ id: 'evt_utf8', type: 'run.completed', text: 'café 日本語' }),
		'utf8',
	);
	assert.deepEqual(
		verifyLusorWebhookSignature({
			rawBody: utf8Body,
			timestampHeader: ts,
			signatureHeader: signPayload(primarySecret, ts, utf8Body),
			signingSecret: primarySecret,
			nowSeconds: now,
		}),
		{ ok: true, timestamp: Number(ts) },
	);

	const badSigResult = verifyLusorWebhookSignature({
		rawBody: `${rawBody} `,
		timestampHeader: ts,
		signatureHeader: validSig,
		signingSecret: primarySecret,
		nowSeconds: now,
	});
	assert.equal(badSigResult.ok, false);
	assert.equal(badSigResult.reason, 'signature_mismatch');
	assert.ok(!badSigResult.error.includes(primarySecret));
	assert.ok(!badSigResult.error.includes(validSig));

	const expiredTs = String(now - 301);
	const expiredResult = verifyLusorWebhookSignature({
		rawBody,
		timestampHeader: expiredTs,
		signatureHeader: signPayload(primarySecret, expiredTs, rawBody),
		signingSecret: primarySecret,
		nowSeconds: now,
	});
	assert.equal(expiredResult.ok, false);
	assert.equal(expiredResult.reason, 'timestamp_out_of_window');

	const futureTs = String(now + 301);
	const futureResult = verifyLusorWebhookSignature({
		rawBody,
		timestampHeader: futureTs,
		signatureHeader: signPayload(primarySecret, futureTs, rawBody),
		signingSecret: primarySecret,
		nowSeconds: now,
	});
	assert.equal(futureResult.ok, false);
	assert.equal(futureResult.reason, 'timestamp_out_of_window');

	for (const badTs of ['not-a-number', '1760000000.5', '-1760000000', '0x123', '']) {
		const res = verifyLusorWebhookSignature({
			rawBody,
			timestampHeader: badTs,
			signatureHeader: validSig,
			signingSecret: primarySecret,
			nowSeconds: now,
		});
		assert.equal(res.ok, false);
	}

	assert.equal(
		verifyLusorWebhookSignature({
			rawBody: undefined,
			timestampHeader: ts,
			signatureHeader: validSig,
			signingSecret: primarySecret,
			nowSeconds: now,
		}).reason,
		'missing_raw_body',
	);
	assert.equal(
		verifyLusorWebhookSignature({
			rawBody,
			timestampHeader: ts,
			signatureHeader: validSig,
			signingSecret: '',
			nowSeconds: now,
		}).reason,
		'missing_signing_secret',
	);
	assert.equal(
		verifyLusorWebhookSignature({
			rawBody,
			timestampHeader: ts,
			signatureHeader: 'v2=abcdef',
			signingSecret: primarySecret,
			nowSeconds: now,
		}).reason,
		'invalid_signature_format',
	);

	assert.equal(
		redactSecret(`Error with ${primarySecret} and lusor-signature: ${validSig}`, ''),
		'Error with [REDACTED] and lusor-signature: [REDACTED]',
	);
});

test('validateCallbackUrl enforces HTTPS-only, max 2048 chars, no whitespace/control chars, no credentials', () => {
	assert.equal(
		validateCallbackUrl('https://hooks.example.com/lusor?token=abc'),
		'https://hooks.example.com/lusor?token=abc',
	);
	assert.equal(validateCallbackUrl('https://hooks.example.com'), 'https://hooks.example.com/');

	assert.throws(() => validateCallbackUrl('http://hooks.example.com/lusor'), /HTTPS/);
	assert.throws(() => validateCallbackUrl('http://127.0.0.1:8787/hook'), /HTTPS/);
	assert.throws(() => validateCallbackUrl('https://user:pass@hooks.example.com/hook'), /credentials/);
	assert.throws(() => validateCallbackUrl('https://@hooks.example.com/hook'), /credentials/);
	assert.throws(() => validateCallbackUrl('https://hooks.example.com/hook with space'), /whitespace/);
	assert.throws(() => validateCallbackUrl('https://hooks.example.com/hook\n'), /whitespace/);
	assert.throws(
		() => validateCallbackUrl(`https://hooks.example.com/${'a'.repeat(2040)}`),
		/at most 2048/,
	);
	assert.equal(parseCallbackUrl('').ok, false);
});

test('LusorTrigger webhookMethods lifecycle: checkExists, secret recovery, mismatch recreation, create, delete, and HTTPS check', async () => {
	const trigger = new LusorTrigger();
	const secret1 = ['whsec', 'created', 'secret', '001'].join('_');
	const secret2 = ['whsec', 'rotated', 'secret', '002'].join('_');
	const webhookUrl = 'https://n8n.example.com/webhook/lusor-1/webhook';

	const httpHook = createHookMockContext({
		webhookUrl: 'http://localhost:5678/webhook/lusor-1/webhook',
		params: { events: ['run.completed'], kinds: ['agent'], options: {} },
	});
	await assert.rejects(
		() => trigger.webhookMethods.default.checkExists.call(httpHook.ctx),
		/HTTPS/,
	);

	const fresh = createHookMockContext({
		webhookUrl,
		params: {
			events: ['run.completed', 'run.failed'],
			kinds: ['agent', 'scrape'],
			additionalOptions: { workspaceId: '550e8400-e29b-41d4-a716-446655440000' },
		},
		responses: [
			{ data: [] },
			{
				data: {
					id: 'sub_1',
					url: webhookUrl,
					events: ['run.completed', 'run.failed'],
					kinds: ['agent', 'scrape'],
					active: true,
				},
				signingSecret: secret1,
			},
		],
	});
	assert.equal(await trigger.webhookMethods.default.checkExists.call(fresh.ctx), false);
	assert.equal(await trigger.webhookMethods.default.create.call(fresh.ctx), true);
	assert.equal(fresh.calls[1].options.method, 'POST');
	assert.equal(fresh.calls[1].options.url, 'https://api.lusor.ai/v1/webhooks');
	assert.deepEqual(fresh.calls[1].options.body, {
		url: webhookUrl,
		events: ['run.completed', 'run.failed'],
		kinds: ['agent', 'scrape'],
		workspaceId: '550e8400-e29b-41d4-a716-446655440000',
	});
	assert.equal(fresh.staticData.webhookId, 'sub_1');
	assert.equal(fresh.staticData.signingSecret, secret1);

	const synced = createHookMockContext({
		webhookUrl,
		staticData: { ...fresh.staticData, seenEventIds: ['evt_keep_1', 'evt_keep_2'] },
		params: {
			events: ['run.failed', 'run.completed'],
			kinds: ['scrape', 'agent'],
			additionalOptions: { workspaceId: '550e8400-e29b-41d4-a716-446655440000' },
		},
		responses: [
			{
				data: [
					{
						id: 'sub_1',
						url: webhookUrl,
						events: ['run.completed', 'run.failed'],
						kinds: ['agent', 'scrape'],
						active: true,
					},
				],
			},
			{
				data: { id: 'sub_1', previousSecretExpiresAt: '2026-12-24T00:00:00.000Z' },
				signingSecret: secret2,
			},
		],
	});
	assert.equal(await trigger.webhookMethods.default.checkExists.call(synced.ctx), true);
	assert.equal(synced.calls.length, 2);
	assert.equal(synced.calls[1].options.method, 'POST');
	assert.equal(synced.calls[1].options.url, 'https://api.lusor.ai/v1/webhooks/sub_1/rotate-secret');
	assert.deepEqual(synced.calls[1].options.body, {
		workspaceId: '550e8400-e29b-41d4-a716-446655440000',
	});
	assert.equal(synced.staticData.webhookId, 'sub_1');
	assert.equal(synced.staticData.signingSecret, secret2);
	assert.deepEqual(synced.staticData.seenEventIds, ['evt_keep_1', 'evt_keep_2']);

	const recover = createHookMockContext({
		webhookUrl,
		staticData: {},
		params: { events: ['run.completed'], kinds: ['agent'], options: {} },
		responses: [
			{
				data: [
					{
						id: 'sub_2',
						url: webhookUrl,
						events: ['run.completed'],
						kinds: ['agent'],
						active: true,
					},
				],
			},
			{
				data: { id: 'sub_2', previousSecretExpiresAt: '2026-12-24T00:00:00.000Z' },
				signingSecret: secret2,
			},
		],
	});
	assert.equal(await trigger.webhookMethods.default.checkExists.call(recover.ctx), true);
	assert.equal(recover.calls[1].options.method, 'POST');
	assert.equal(recover.calls[1].options.url, 'https://api.lusor.ai/v1/webhooks/sub_2/rotate-secret');
	assert.equal(recover.staticData.webhookId, 'sub_2');
	assert.equal(recover.staticData.signingSecret, secret2);

	const mismatch = createHookMockContext({
		webhookUrl,
		staticData: { webhookId: 'sub_3', signingSecret: secret1 },
		params: { events: ['run.completed'], kinds: ['crawl'], options: {} },
		responses: [
			{
				data: [
					{
						id: 'sub_3',
						url: webhookUrl,
						events: ['run.completed'],
						kinds: ['agent'],
						active: true,
					},
				],
			},
			undefined,
		],
	});
	assert.equal(await trigger.webhookMethods.default.checkExists.call(mismatch.ctx), false);
	assert.equal(mismatch.calls[1].options.method, 'DELETE');
	assert.equal(mismatch.calls[1].options.url, 'https://api.lusor.ai/v1/webhooks/sub_3');
	assert.equal(mismatch.staticData.webhookId, undefined);
	assert.equal(mismatch.staticData.signingSecret, undefined);

	const del404 = createHookMockContext({
		webhookUrl,
		staticData: {
			webhookId: 'sub_gone',
			webhookUrl,
			signingSecret: secret1,
			seenEventIds: ['evt_old_1', 'evt_old_2'],
		},
		params: { events: ['run.completed'], kinds: ['agent'], options: {} },
		responses: [
			() => {
				const err = new Error('Not found');
				err.statusCode = 404;
				throw err;
			},
		],
	});
	assert.equal(await trigger.webhookMethods.default.delete.call(del404.ctx), true);
	assert.equal(del404.staticData.webhookId, undefined);
	assert.equal(del404.staticData.signingSecret, undefined);
	assert.equal(del404.staticData.seenEventIds, undefined);

	const sharedStatic = {
		webhookId: 'sub_prod',
		webhookUrl,
		signingSecret: secret1,
		seenEventIds: ['evt_prod_1'],
	};
	const manualCreate = createHookMockContext({
		mode: 'manual',
		webhookUrl: 'https://n8n.example.com/webhook-test/lusor-1/webhook',
		staticData: sharedStatic,
		params: { events: ['run.completed'], kinds: ['agent'], options: {} },
		responses: [
			{
				data: {
					id: 'sub_test',
					url: 'https://n8n.example.com/webhook-test/lusor-1/webhook',
					events: ['run.completed'],
					kinds: ['agent'],
					active: true,
				},
				signingSecret: secret2,
			},
			undefined,
		],
	});
	assert.equal(await trigger.webhookMethods.default.create.call(manualCreate.ctx), true);
	sharedStatic.testSeenEventIds = ['evt_test_1'];
	assert.equal(sharedStatic.webhookId, 'sub_prod');
	assert.equal(sharedStatic.signingSecret, secret1);
	assert.equal(sharedStatic.testWebhookId, 'sub_test');
	assert.equal(sharedStatic.testSigningSecret, secret2);
	assert.equal(await trigger.webhookMethods.default.delete.call(manualCreate.ctx), true);
	assert.equal(sharedStatic.webhookId, 'sub_prod');
	assert.equal(sharedStatic.signingSecret, secret1);
	assert.deepEqual(sharedStatic.seenEventIds, ['evt_prod_1']);
	assert.equal(sharedStatic.testWebhookId, undefined);
	assert.equal(sharedStatic.testSigningSecret, undefined);
	assert.equal(sharedStatic.testSeenEventIds, undefined);
});

test('LusorTrigger webhook() enforces mandatory raw-body signature verification, handles webhook.test and fetchFullResult', async () => {
	const trigger = new LusorTrigger();
	const secret = ['whsec', 'webhook', 'handler', 'secret'].join('_');
	const nowSec = Math.floor(Date.now() / 1000);
	const nowTs = String(nowSec);

	const completedPayload = {
		id: 'evt_completed_1',
		type: 'run.completed',
		createdAt: '2026-12-23T15:00:00.000Z',
		workspaceId: '550e8400-e29b-41d4-a716-446655440000',
		run: {
			id: 'ses_abc123',
			kind: 'scrape',
			status: 'completed',
			deviceId: 'dev_1',
			creditsUsed: 2,
			error: null,
			resultUrl: 'https://evil.example.com/v1/scrape/ses_abc123',
			truncated: true,
		},
	};
	const rawCompleted = Buffer.from(JSON.stringify(completedPayload), 'utf8');
	const validSig = signPayload(secret, nowTs, rawCompleted);

	const failClosedCases = [
		{
			label: 'missing rawBody (even if legacy verifySignature: false and parsed body supplied)',
			ctxOpts: {
				staticData: { signingSecret: secret },
				rawBody: undefined,
				body: completedPayload,
				headers: { 'lusor-timestamp': nowTs, 'lusor-signature': validSig },
				params: {
					events: ['run.completed'],
					kinds: ['scrape'],
					options: { verifySignature: false },
				},
			},
		},
		{
			label: 'empty rawBody',
			ctxOpts: {
				staticData: { signingSecret: secret },
				rawBody: Buffer.alloc(0),
				body: completedPayload,
				headers: { 'lusor-timestamp': nowTs, 'lusor-signature': validSig },
				params: { events: ['run.completed'], kinds: ['scrape'], options: {} },
			},
		},
		{
			label: 'missing signingSecret in staticData',
			ctxOpts: {
				staticData: {},
				rawBody: rawCompleted,
				body: completedPayload,
				headers: { 'lusor-timestamp': nowTs, 'lusor-signature': validSig },
				params: {
					events: ['run.completed'],
					kinds: ['scrape'],
					options: { verifySignature: false },
				},
			},
		},
		{
			label: 'bad signature',
			ctxOpts: {
				staticData: { signingSecret: secret },
				rawBody: rawCompleted,
				headers: {
					'lusor-timestamp': nowTs,
					'lusor-signature': signPayload('whsec_wrong_secret', nowTs, rawCompleted),
				},
				params: { events: ['run.completed'], kinds: ['scrape'], options: {} },
			},
		},
		{
			label: 'expired timestamp',
			ctxOpts: {
				staticData: { signingSecret: secret },
				rawBody: rawCompleted,
				headers: {
					'lusor-timestamp': String(nowSec - 301),
					'lusor-signature': signPayload(secret, String(nowSec - 301), rawCompleted),
				},
				params: { events: ['run.completed'], kinds: ['scrape'], options: {} },
			},
		},
	];

	for (const entry of failClosedCases) {
		const mock = createWebhookMockContext(entry.ctxOpts);
		const resp = await trigger.webhook.call(mock.ctx);
		assert.deepEqual(resp, { noWebhookResponse: true }, entry.label);
		assert.equal(mock.sent.statusCode, 401, entry.label);
		assert.deepEqual(mock.sent.body, { error: 'Invalid webhook signature' }, entry.label);
		assert.equal(mock.calls.length, 0, entry.label);
	}

	const validFetch = createWebhookMockContext({
		staticData: { signingSecret: secret },
		rawBody: rawCompleted,
		headers: {
			'lusor-event-id': 'evt_spoofed_unsigned_header',
			'lusor-timestamp': nowTs,
			'lusor-signature': validSig,
		},
		params: {
			events: ['run.completed', 'run.failed'],
			kinds: ['scrape'],
			additionalOptions: { fetchFullResult: true },
		},
		responses: [{ status: 'completed', markdown: '# Full scraped page', error: null }],
	});
	const validResp = await trigger.webhook.call(validFetch.ctx);
	assert.equal(validFetch.calls.length, 1);
	assert.equal(validFetch.calls[0].options.method, 'GET');
	assert.equal(validFetch.calls[0].options.url, 'https://api.lusor.ai/v1/scrape/ses_abc123');
	assert.deepEqual(validFetch.calls[0].options.qs, {
		workspaceId: '550e8400-e29b-41d4-a716-446655440000',
	});
	assert.equal(validResp.workflowData[0][0].json.id, 'evt_completed_1');
	assert.notEqual(validResp.workflowData[0][0].json.id, 'evt_spoofed_unsigned_header');
	assert.equal(validResp.workflowData[0][0].json.fullResult.markdown, '# Full scraped page');
	assert.deepEqual(validFetch.staticData.seenEventIds, ['evt_completed_1']);

	const testPayload = {
		id: 'evt_test_1',
		type: 'webhook.test',
		createdAt: '2026-12-23T15:00:00.000Z',
		workspaceId: '550e8400-e29b-41d4-a716-446655440000',
		run: {
			id: 'ses_test_0000000000000000',
			kind: 'agent',
			status: 'completed',
			deviceId: null,
			creditsUsed: 0,
			data: { summary: 'Synthetic webhook test event from Lusor.' },
			error: null,
			resultUrl: 'https://api.lusor.ai/v1/agent/ses_test_0000000000000000',
			truncated: false,
		},
	};
	const rawTest = Buffer.from(JSON.stringify(testPayload), 'utf8');
	const testSig = signPayload(secret, nowTs, rawTest);

	const prodTestIgnored = createWebhookMockContext({
		mode: 'trigger',
		staticData: { signingSecret: secret },
		rawBody: rawTest,
		headers: { 'lusor-timestamp': nowTs, 'lusor-signature': testSig },
		params: {
			events: ['run.completed'],
			kinds: ['agent'],
			additionalOptions: { includeTestEvents: false },
		},
	});
	const prodIgnoredResp = await trigger.webhook.call(prodTestIgnored.ctx);
	assert.equal(prodIgnoredResp.workflowData, undefined);
	assert.deepEqual(prodIgnoredResp.webhookResponse, { ok: true, ignored: true });
	assert.equal(prodTestIgnored.staticData.seenEventIds, undefined);

	const manualTestEmitted = createWebhookMockContext({
		mode: 'manual',
		staticData: { testSigningSecret: secret },
		rawBody: rawTest,
		headers: { 'lusor-timestamp': nowTs, 'lusor-signature': testSig },
		params: {
			events: ['run.completed'],
			kinds: ['agent'],
			additionalOptions: { includeTestEvents: false },
		},
	});
	const manualResp = await trigger.webhook.call(manualTestEmitted.ctx);
	assert.equal(manualResp.workflowData[0][0].json.type, 'webhook.test');
	assert.deepEqual(manualTestEmitted.staticData.testSeenEventIds, ['evt_test_1']);

	const unselectedKind = createWebhookMockContext({
		staticData: { signingSecret: secret },
		rawBody: rawCompleted,
		headers: { 'lusor-timestamp': nowTs, 'lusor-signature': validSig },
		params: {
			events: ['run.completed'],
			kinds: ['agent'],
			options: {},
		},
	});
	const unselectedResp = await trigger.webhook.call(unselectedKind.ctx);
	assert.equal(unselectedResp.workflowData, undefined);
	assert.deepEqual(unselectedResp.webhookResponse, { ok: true, ignored: true });
	assert.equal(unselectedKind.staticData.seenEventIds, undefined);

	const badJsonBody = Buffer.from('{not-json', 'utf8');
	const badJson = createWebhookMockContext({
		staticData: { signingSecret: secret },
		rawBody: badJsonBody,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': signPayload(secret, nowTs, badJsonBody),
		},
		params: {
			events: ['run.completed'],
			kinds: ['agent'],
			options: {},
		},
	});
	const badJsonResp = await trigger.webhook.call(badJson.ctx);
	assert.deepEqual(badJsonResp, { noWebhookResponse: true });
	assert.equal(badJson.sent.statusCode, 400);
	assert.deepEqual(badJson.sent.body, { error: 'Invalid JSON webhook payload' });
});

test('LusorTrigger webhook() deduplicates by verified body id, ignores unsigned header, caps FIFO window, and retries after fetchFullResult failure', async () => {
	const trigger = new LusorTrigger();
	const secret = ['whsec', 'dedup', 'handler', 'secret'].join('_');
	const nowTs = String(Math.floor(Date.now() / 1000));

	function makeSignedEvent(id, overrides = {}) {
		const payload = {
			id,
			type: 'run.completed',
			createdAt: '2026-12-23T15:00:00.000Z',
			workspaceId: '550e8400-e29b-41d4-a716-446655440000',
			run: {
				id: `ses_${id}`,
				kind: 'scrape',
				status: 'completed',
				deviceId: 'dev_1',
				creditsUsed: 1,
				error: null,
				resultUrl: `https://api.lusor.ai/v1/scrape/ses_${id}`,
				truncated: false,
				...(overrides.run ?? {}),
			},
		};
		const rawBody = Buffer.from(JSON.stringify(payload), 'utf8');
		const sig = signPayload(secret, nowTs, rawBody);
		return { payload, rawBody, sig };
	}

	const staticData = { signingSecret: secret };
	const evt1 = makeSignedEvent('evt_1', { run: { truncated: true } });

	const firstDelivery = createWebhookMockContext({
		staticData,
		rawBody: evt1.rawBody,
		headers: {
			'lusor-event-id': 'evt_1',
			'lusor-timestamp': nowTs,
			'lusor-signature': evt1.sig,
		},
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			additionalOptions: { fetchFullResult: true },
		},
		responses: [{ status: 'completed', markdown: '# First fetch' }],
	});
	const firstResp = await trigger.webhook.call(firstDelivery.ctx);
	assert.equal(firstResp.workflowData[0][0].json.id, 'evt_1');
	assert.equal(firstDelivery.calls.length, 1);
	assert.deepEqual(staticData.seenEventIds, ['evt_1']);

	const duplicateDelivery = createWebhookMockContext({
		staticData,
		rawBody: evt1.rawBody,
		headers: {
			'lusor-event-id': 'evt_1',
			'lusor-timestamp': nowTs,
			'lusor-signature': evt1.sig,
		},
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			additionalOptions: { fetchFullResult: true },
		},
		responses: [],
	});
	const dupResp = await trigger.webhook.call(duplicateDelivery.ctx);
	assert.deepEqual(dupResp, { noWebhookResponse: true });
	assert.equal(duplicateDelivery.sent.statusCode, 200);
	assert.deepEqual(duplicateDelivery.sent.body, { ok: true, duplicate: true });
	assert.equal(duplicateDelivery.calls.length, 0);

	const tamperedHeaderRepeat = createWebhookMockContext({
		staticData,
		rawBody: evt1.rawBody,
		headers: {
			'lusor-event-id': 'evt_tampered_different_header',
			'lusor-timestamp': nowTs,
			'lusor-signature': evt1.sig,
		},
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			additionalOptions: { fetchFullResult: true },
		},
		responses: [],
	});
	const tamperedResp = await trigger.webhook.call(tamperedHeaderRepeat.ctx);
	assert.deepEqual(tamperedResp, { noWebhookResponse: true });
	assert.equal(tamperedHeaderRepeat.sent.statusCode, 200);
	assert.deepEqual(tamperedHeaderRepeat.sent.body, { ok: true, duplicate: true });
	assert.equal(tamperedHeaderRepeat.calls.length, 0);

	const evt2 = makeSignedEvent('evt_2');
	const distinctBodyRepeatedHeader = createWebhookMockContext({
		staticData,
		rawBody: evt2.rawBody,
		headers: {
			'lusor-event-id': 'evt_1',
			'lusor-timestamp': nowTs,
			'lusor-signature': evt2.sig,
		},
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			options: {},
		},
	});
	const evt2Resp = await trigger.webhook.call(distinctBodyRepeatedHeader.ctx);
	assert.equal(evt2Resp.workflowData[0][0].json.id, 'evt_2');
	assert.deepEqual(staticData.seenEventIds, ['evt_1', 'evt_2']);

	const transientStatic = { signingSecret: secret };
	const transientUrl = 'https://n8n.example.com/webhook/lusor-transient-retry/webhook';
	const evtRetry = makeSignedEvent('evt_retry_1', { run: { truncated: true } });
	const failingFetch = createWebhookMockContext({
		webhookUrl: transientUrl,
		staticData: transientStatic,
		rawBody: evtRetry.rawBody,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': evtRetry.sig,
		},
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			additionalOptions: { fetchFullResult: true },
		},
		responses: [
			() => {
				throw new Error('Transient 503 from Lusor API');
			},
		],
	});
	await assert.rejects(() => trigger.webhook.call(failingFetch.ctx), /Transient 503/);
	assert.equal(transientStatic.seenEventIds, undefined);

	const succeedingRetry = createWebhookMockContext({
		webhookUrl: transientUrl,
		staticData: transientStatic,
		rawBody: evtRetry.rawBody,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': evtRetry.sig,
		},
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			additionalOptions: { fetchFullResult: true },
		},
		responses: [{ status: 'completed', markdown: '# Recovered result' }],
	});
	const retryResp = await trigger.webhook.call(succeedingRetry.ctx);
	assert.equal(retryResp.workflowData[0][0].json.id, 'evt_retry_1');
	assert.equal(retryResp.workflowData[0][0].json.fullResult.markdown, '# Recovered result');
	assert.deepEqual(transientStatic.seenEventIds, ['evt_retry_1']);

	const afterSuccessRetry = createWebhookMockContext({
		webhookUrl: transientUrl,
		staticData: transientStatic,
		rawBody: evtRetry.rawBody,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': evtRetry.sig,
		},
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			additionalOptions: { fetchFullResult: true },
		},
		responses: [],
	});
	const afterSuccessResp = await trigger.webhook.call(afterSuccessRetry.ctx);
	assert.deepEqual(afterSuccessResp, { noWebhookResponse: true });
	assert.equal(afterSuccessRetry.sent.statusCode, 200);
	assert.deepEqual(afterSuccessRetry.sent.body, { ok: true, duplicate: true });
	assert.equal(afterSuccessRetry.calls.length, 0);

	assert.deepEqual(recordSeenEventId(['a', 'b', 'c'], 'd', 3), ['b', 'c', 'd']);
	assert.deepEqual(recordSeenEventId(['a', 'b', 'c'], 'b', 3), ['a', 'c', 'b']);

	const cappedUrl = 'https://n8n.example.com/webhook/lusor-capped-window/webhook';
	const cappedStatic = {
		signingSecret: secret,
		seenEventIds: Array.from({ length: MAX_SEEN_EVENT_IDS }, (_, index) => `evt_cap_${index}`),
	};
	const evtOverflow = makeSignedEvent('evt_cap_overflow');
	const overflowCtx = createWebhookMockContext({
		webhookUrl: cappedUrl,
		staticData: cappedStatic,
		rawBody: evtOverflow.rawBody,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': evtOverflow.sig,
		},
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			options: {},
		},
	});
	const overflowResp = await trigger.webhook.call(overflowCtx.ctx);
	assert.equal(overflowResp.workflowData[0][0].json.id, 'evt_cap_overflow');
	assert.equal(cappedStatic.seenEventIds.length, MAX_SEEN_EVENT_IDS);
	assert.equal(cappedStatic.seenEventIds[0], 'evt_cap_1');
	assert.equal(cappedStatic.seenEventIds[MAX_SEEN_EVENT_IDS - 1], 'evt_cap_overflow');
	assert.equal(cappedStatic.seenEventIds.includes('evt_cap_0'), false);

	const evictedOldest = makeSignedEvent('evt_cap_0');
	const evictedCtx = createWebhookMockContext({
		webhookUrl: cappedUrl,
		staticData: cappedStatic,
		rawBody: evictedOldest.rawBody,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': evictedOldest.sig,
		},
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			options: {},
		},
	});
	const evictedResp = await trigger.webhook.call(evictedCtx.ctx);
	assert.equal(evictedResp.workflowData[0][0].json.id, 'evt_cap_0');
	assert.equal(cappedStatic.seenEventIds.length, MAX_SEEN_EVENT_IDS);
	assert.equal(cappedStatic.seenEventIds[0], 'evt_cap_2');
});

test('Lusor action node forwards validated HTTPS callbackUrl on agent, crawl, scrape, search and never on interact', async () => {
	const node = new Lusor();
	const callbackUrl = 'https://hooks.example.com/lusor/run-done';

	const cases = [
		{
			label: 'agent:run',
			expectedUrl: 'https://api.lusor.ai/v1/agent',
			params: {
				resource: 'agent',
				operation: 'run',
				agentPrompt: 'Check OS version',
				waitForCompletion: false,
				additionalFields: { callbackUrl },
			},
		},
		{
			label: 'crawl:crawl',
			expectedUrl: 'https://api.lusor.ai/v1/crawl',
			params: {
				resource: 'crawl',
				operation: 'crawl',
				url: 'app://settings/general',
				crawlLimit: 5,
				waitForCompletion: false,
				additionalFields: { callbackUrl },
			},
		},
		{
			label: 'scrape:scrape',
			expectedUrl: 'https://api.lusor.ai/v1/scrape',
			params: {
				resource: 'scrape',
				operation: 'scrape',
				url: 'app://settings/about',
				formats: ['markdown'],
				waitForCompletion: false,
				additionalFields: { callbackUrl },
			},
		},
		{
			label: 'search:search',
			expectedUrl: 'https://api.lusor.ai/v1/search',
			params: {
				resource: 'search',
				operation: 'search',
				query: 'coffee',
				searchApp: 'tiktok',
				searchLimit: 3,
				waitForCompletion: false,
				additionalFields: { callbackUrl },
			},
		},
	];

	for (const entry of cases) {
		const run = createActionMockContext({
			params: entry.params,
			responses: [{ id: `task_${entry.label}` }],
		});
		await node.execute.call(run.ctx);
		assert.equal(run.calls.length, 1);
		assert.equal(run.calls[0].options.url, entry.expectedUrl);
		assert.equal(run.calls[0].options.body.callbackUrl, callbackUrl, entry.label);
	}

	const badCallback = createActionMockContext({
		params: {
			resource: 'agent',
			operation: 'run',
			agentPrompt: 'Check OS version',
			waitForCompletion: false,
			additionalFields: { callbackUrl: 'http://hooks.example.com/insecure' },
		},
		responses: [],
	});
	await assert.rejects(() => node.execute.call(badCallback.ctx), /HTTPS/);
	assert.equal(badCallback.calls.length, 0);

	const interactAdditional = node.description.properties.find(
		(prop) =>
			prop.name === 'additionalFields' &&
			prop.displayOptions?.show?.resource?.includes('interact'),
	);
	assert.ok(interactAdditional && Array.isArray(interactAdditional.options));
	assert.equal(
		interactAdditional.options.some((opt) => opt.name === 'callbackUrl'),
		false,
		'Interact must not expose callbackUrl',
	);

	const interactRun = createActionMockContext({
		params: {
			resource: 'interact',
			operation: 'start',
			turnMode: 'direct',
			interactUrl: '',
			directInputMode: 'builder',
			directActionType: 'state',
			interactWaitForCompletion: false,
			additionalFields: { callbackUrl },
		},
		responses: [{ id: 'task_interact_cb' }],
	});
	await node.execute.call(interactRun.ctx);
	assert.equal('callbackUrl' in interactRun.calls[0].options.body, false);
});

test('LusorTrigger checkExists refreshes secret after external rotation without clearing seenEventIds and isolates manual slot', async () => {
	resetDedupSlotsForTest();
	const trigger = new LusorTrigger();
	const webhookUrl = 'https://n8n.example.com/webhook/lusor-rotate-refresh/webhook';
	const oldSecret = ['whsec', 'initial', 'before', 'rotation'].join('_');
	const refreshedSecret = ['whsec', 'refreshed', 'after', 'rotation'].join('_');
	const nowTs = String(Math.floor(Date.now() / 1000));

	const staticData = {
		webhookId: 'sub_rot_1',
		webhookUrl,
		signingSecret: oldSecret,
		seenEventIds: ['evt_already_seen_1'],
	};

	const refreshHook = createHookMockContext({
		webhookUrl,
		staticData,
		params: { events: ['run.completed'], kinds: ['agent'], options: {} },
		responses: [
			{
				data: [
					{
						id: 'sub_rot_1',
						url: webhookUrl,
						events: ['run.completed'],
						kinds: ['agent'],
						active: true,
					},
				],
			},
			{
				data: { id: 'sub_rot_1', previousSecretExpiresAt: '2026-12-24T00:00:00.000Z' },
				signingSecret: refreshedSecret,
			},
		],
	});

	assert.equal(await trigger.webhookMethods.default.checkExists.call(refreshHook.ctx), true);
	assert.equal(refreshHook.calls.length, 2);
	assert.equal(
		refreshHook.calls[1].options.url,
		'https://api.lusor.ai/v1/webhooks/sub_rot_1/rotate-secret',
	);
	assert.equal(staticData.signingSecret, refreshedSecret);
	assert.deepEqual(staticData.seenEventIds, ['evt_already_seen_1']);

	const freshPayload = {
		id: 'evt_after_rotation_1',
		type: 'run.completed',
		run: { id: 'ses_after_rot', kind: 'agent', status: 'completed', truncated: false },
	};
	const freshRaw = Buffer.from(JSON.stringify(freshPayload), 'utf8');

	const oldSecretDelivery = createWebhookMockContext({
		webhookUrl,
		staticData,
		rawBody: freshRaw,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': signPayload(oldSecret, nowTs, freshRaw),
		},
		params: { events: ['run.completed'], kinds: ['agent'], options: {} },
	});
	const oldSecretResp = await trigger.webhook.call(oldSecretDelivery.ctx);
	assert.deepEqual(oldSecretResp, { noWebhookResponse: true });
	assert.equal(oldSecretDelivery.sent.statusCode, 401);

	const newSecretDelivery = createWebhookMockContext({
		webhookUrl,
		staticData,
		rawBody: freshRaw,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': signPayload(refreshedSecret, nowTs, freshRaw),
		},
		params: { events: ['run.completed'], kinds: ['agent'], options: {} },
	});
	const newSecretResp = await trigger.webhook.call(newSecretDelivery.ctx);
	assert.equal(newSecretResp.workflowData[0][0].json.id, 'evt_after_rotation_1');
	assert.deepEqual(staticData.seenEventIds, ['evt_already_seen_1', 'evt_after_rotation_1']);

	const alreadySeenRaw = Buffer.from(
		JSON.stringify({
			id: 'evt_already_seen_1',
			type: 'run.completed',
			run: { id: 'ses_old_seen', kind: 'agent', status: 'completed', truncated: false },
		}),
		'utf8',
	);
	const seenRepeat = createWebhookMockContext({
		webhookUrl,
		staticData,
		rawBody: alreadySeenRaw,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': signPayload(refreshedSecret, nowTs, alreadySeenRaw),
		},
		params: { events: ['run.completed'], kinds: ['agent'], options: {} },
	});
	const seenRepeatResp = await trigger.webhook.call(seenRepeat.ctx);
	assert.deepEqual(seenRepeatResp, { noWebhookResponse: true });
	assert.equal(seenRepeat.sent.statusCode, 200);
	assert.deepEqual(seenRepeat.sent.body, { ok: true, duplicate: true });

	const manualIsolation = createWebhookMockContext({
		mode: 'manual',
		webhookUrl: 'https://n8n.example.com/webhook-test/lusor-rotate-refresh/webhook',
		staticData: { signingSecret: refreshedSecret },
		rawBody: freshRaw,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': signPayload(refreshedSecret, nowTs, freshRaw),
		},
		params: { events: ['run.completed'], kinds: ['agent'], options: {} },
	});
	const manualResp = await trigger.webhook.call(manualIsolation.ctx);
	assert.deepEqual(manualResp, { noWebhookResponse: true });
	assert.equal(manualIsolation.sent.statusCode, 401);
});

test('LusorTrigger deduplicates overlapping same-ID and distinct-ID deliveries across cloned staticData snapshots', async () => {
	resetDedupSlotsForTest();
	const trigger = new LusorTrigger();
	const secret = ['whsec', 'concurrent', 'dedup', 'secret'].join('_');
	const nowTs = String(Math.floor(Date.now() / 1000));

	function makeTruncatedEvent(id) {
		const payload = {
			id,
			type: 'run.completed',
			workspaceId: '550e8400-e29b-41d4-a716-446655440000',
			run: {
				id: `ses_${id}`,
				kind: 'scrape',
				status: 'completed',
				truncated: true,
			},
		};
		const rawBody = Buffer.from(JSON.stringify(payload), 'utf8');
		return {
			rawBody,
			headers: {
				'lusor-timestamp': nowTs,
				'lusor-signature': signPayload(secret, nowTs, rawBody),
			},
		};
	}

	const sameIdUrl = 'https://n8n.example.com/webhook/lusor-concurrent-same/webhook';
	const evtDup = makeTruncatedEvent('evt_dup');
	let releaseFirstFetch;
	const firstFetchStarted = new Promise((resolve) => {
		releaseFirstFetch = resolve;
	});
	let resolveFirstFetchResult;
	const firstFetchGate = new Promise((resolve) => {
		resolveFirstFetchResult = resolve;
	});

	const req1 = createWebhookMockContext({
		webhookUrl: sameIdUrl,
		staticData: { signingSecret: secret },
		rawBody: evtDup.rawBody,
		headers: evtDup.headers,
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			additionalOptions: { fetchFullResult: true },
		},
		responses: [
			async () => {
				releaseFirstFetch();
				await firstFetchGate;
				return { status: 'completed', markdown: '# First wins' };
			},
		],
	});
	const req2 = createWebhookMockContext({
		webhookUrl: sameIdUrl,
		staticData: { signingSecret: secret },
		rawBody: evtDup.rawBody,
		headers: evtDup.headers,
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			additionalOptions: { fetchFullResult: true },
		},
		responses: [],
	});

	const p1 = trigger.webhook.call(req1.ctx);
	await firstFetchStarted;
	const resp2 = await trigger.webhook.call(req2.ctx);
	assert.deepEqual(resp2, { noWebhookResponse: true });
	assert.equal(req2.sent.statusCode, 503);
	assert.equal(req2.calls.length, 0);

	resolveFirstFetchResult();
	const resp1 = await p1;
	assert.equal(req1.calls.length, 1);
	assert.equal(resp1.workflowData[0][0].json.id, 'evt_dup');
	assert.equal(resp1.workflowData[0][0].json.fullResult.markdown, '# First wins');
	assert.deepEqual(req1.staticData.seenEventIds, ['evt_dup']);

	const resp3 = await trigger.webhook.call(req2.ctx);
	assert.deepEqual(resp3, { noWebhookResponse: true });
	assert.equal(req2.sent.statusCode, 200);
	assert.deepEqual(req2.sent.body, { ok: true, duplicate: true });
	assert.equal(req2.calls.length, 0);

	const distinctUrl = 'https://n8n.example.com/webhook/lusor-concurrent-distinct/webhook';
	const evtA = makeTruncatedEvent('evt_a');
	const evtB = makeTruncatedEvent('evt_b');
	let signalAStarted;
	const aStarted = new Promise((resolve) => {
		signalAStarted = resolve;
	});
	let signalBStarted;
	const bStarted = new Promise((resolve) => {
		signalBStarted = resolve;
	});
	let releaseA;
	const gateA = new Promise((resolve) => {
		releaseA = resolve;
	});
	let releaseB;
	const gateB = new Promise((resolve) => {
		releaseB = resolve;
	});

	const ctxA = createWebhookMockContext({
		webhookUrl: distinctUrl,
		staticData: { signingSecret: secret },
		rawBody: evtA.rawBody,
		headers: evtA.headers,
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			additionalOptions: { fetchFullResult: true },
		},
		responses: [
			async () => {
				signalAStarted();
				await gateA;
				return { status: 'completed', markdown: '# Result A' };
			},
		],
	});
	const ctxB = createWebhookMockContext({
		webhookUrl: distinctUrl,
		staticData: { signingSecret: secret },
		rawBody: evtB.rawBody,
		headers: evtB.headers,
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			additionalOptions: { fetchFullResult: true },
		},
		responses: [
			async () => {
				signalBStarted();
				await gateB;
				return { status: 'completed', markdown: '# Result B' };
			},
		],
	});

	const promiseA = trigger.webhook.call(ctxA.ctx);
	const promiseB = trigger.webhook.call(ctxB.ctx);
	await Promise.all([aStarted, bStarted]);
	releaseA();
	const resA = await promiseA;
	releaseB();
	const resB = await promiseB;

	assert.equal(resA.workflowData[0][0].json.id, 'evt_a');
	assert.equal(resB.workflowData[0][0].json.id, 'evt_b');
	assert.deepEqual(ctxB.staticData.seenEventIds, ['evt_a', 'evt_b']);

	const retryA = createWebhookMockContext({
		webhookUrl: distinctUrl,
		staticData: { signingSecret: secret, seenEventIds: [...ctxB.staticData.seenEventIds] },
		rawBody: evtA.rawBody,
		headers: evtA.headers,
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			additionalOptions: { fetchFullResult: true },
		},
		responses: [],
	});
	const retryAResp = await trigger.webhook.call(retryA.ctx);
	assert.deepEqual(retryAResp, { noWebhookResponse: true });
	assert.equal(retryA.sent.statusCode, 200);
	assert.deepEqual(retryA.sent.body, { ok: true, duplicate: true });
	assert.equal(retryA.calls.length, 0);

	const retryB = createWebhookMockContext({
		webhookUrl: distinctUrl,
		staticData: { signingSecret: secret, seenEventIds: [...ctxA.staticData.seenEventIds] },
		rawBody: evtB.rawBody,
		headers: evtB.headers,
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			additionalOptions: { fetchFullResult: true },
		},
		responses: [],
	});
	const retryBResp = await trigger.webhook.call(retryB.ctx);
	assert.deepEqual(retryBResp, { noWebhookResponse: true });
	assert.equal(retryB.sent.statusCode, 200);
	assert.deepEqual(retryB.sent.body, { ok: true, duplicate: true });
	assert.equal(retryB.calls.length, 0);

	const failUrl = 'https://n8n.example.com/webhook/lusor-concurrent-fail/webhook';
	const evtFail = makeTruncatedEvent('evt_fail_retry');
	const failedReq = createWebhookMockContext({
		webhookUrl: failUrl,
		staticData: { signingSecret: secret },
		rawBody: evtFail.rawBody,
		headers: evtFail.headers,
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			additionalOptions: { fetchFullResult: true },
		},
		responses: [
			() => {
				throw new Error('Upstream 502');
			},
		],
	});
	await assert.rejects(() => trigger.webhook.call(failedReq.ctx), /Upstream 502/);
	assert.equal(failedReq.staticData.seenEventIds, undefined);

	const retryAfterFail = createWebhookMockContext({
		webhookUrl: failUrl,
		staticData: { signingSecret: secret },
		rawBody: evtFail.rawBody,
		headers: evtFail.headers,
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			additionalOptions: { fetchFullResult: true },
		},
		responses: [{ status: 'completed', markdown: '# Succeeded on retry' }],
	});
	const retrySuccessResp = await trigger.webhook.call(retryAfterFail.ctx);
	assert.equal(retrySuccessResp.workflowData[0][0].json.id, 'evt_fail_retry');
	assert.equal(retrySuccessResp.workflowData[0][0].json.fullResult.markdown, '# Succeeded on retry');
	assert.deepEqual(retryAfterFail.staticData.seenEventIds, ['evt_fail_retry']);

	assert.deepEqual(mergeSeenEventIds(['a', 'b', 'c'], ['b', 'd'], 3), ['c', 'b', 'd']);
	assert.deepEqual(mergeSeenEventIds([], ['x', 'y'], 5), ['x', 'y']);
});

test('LusorTrigger keeps options.binaryData=true when additionalOptions are saved and authenticates raw bytes via req.readRawBody() before JSON parse', async () => {
	resetDedupSlotsForTest();
	const trigger = new LusorTrigger();
	assert.equal(trigger.description.version, 1);

	const optionsProp = trigger.description.properties.find((prop) => prop.name === 'options');
	assert.deepEqual(optionsProp, {
		displayName: 'Webhook Body Mode',
		name: 'options',
		type: 'hidden',
		default: { binaryData: true },
	});

	const nodeTypes = {
		getByNameAndVersion: (type) => (type === 'n8n-nodes-lusor.lusorTrigger' ? trigger : undefined),
		getByName: (type) => (type === 'n8n-nodes-lusor.lusorTrigger' ? trigger : undefined),
	};

	const rawBodyExpression = '={{$parameter["options"]["binaryData"]}}';

	const savedNodeCases = [
		{
			label: 'default parameters with no options or additionalOptions',
			node: {
				id: 'default-trigger',
				name: 'Lusor Trigger',
				type: 'n8n-nodes-lusor.lusorTrigger',
				typeVersion: 1,
				position: [0, 0],
				parameters: { events: ['run.completed'], kinds: ['agent'] },
			},
		},
		{
			label: 'saved additionalOptions.fetchFullResult=true with no options key',
			node: {
				id: 'fetch-full-trigger',
				name: 'Lusor Trigger',
				type: 'n8n-nodes-lusor.lusorTrigger',
				typeVersion: 1,
				position: [0, 0],
				parameters: {
					events: ['run.completed'],
					kinds: ['scrape'],
					additionalOptions: { fetchFullResult: true },
				},
			},
		},
		{
			label: 'saved additionalOptions.workspaceId and includeTestEvents with no options key',
			node: {
				id: 'workspace-trigger',
				name: 'Lusor Trigger',
				type: 'n8n-nodes-lusor.lusorTrigger',
				typeVersion: 1,
				position: [0, 0],
				parameters: {
					events: ['run.completed', 'run.failed'],
					kinds: ['agent', 'crawl'],
					additionalOptions: {
						workspaceId: '550e8400-e29b-41d4-a716-446655440000',
						includeTestEvents: true,
					},
				},
			},
		},
	];

	for (const entry of savedNodeCases) {
		assert.equal(entry.node.parameters.options, undefined, entry.label);
		const resolvedParams = NodeHelpers.getNodeParameters(
			trigger.description.properties,
			entry.node.parameters,
			true,
			false,
			entry.node,
			trigger.description,
		);
		assert.deepEqual(resolvedParams?.options, { binaryData: true }, entry.label);

		const wf = new Workflow({
			id: `wf-${entry.node.id}`,
			name: entry.label,
			nodes: [structuredClone(entry.node)],
			connections: {},
			active: true,
			nodeTypes,
		});
		const startNode = wf.nodes[entry.node.name];
		assert.equal(startNode.parameters.options.binaryData, true, entry.label);
		assert.equal(
			wf.expression.getSimpleParameterValue(
				startNode,
				rawBodyExpression,
				'internal',
				{},
				undefined,
				false,
			),
			true,
			entry.label,
		);
	}

	const template06 = JSON.parse(
		fs.readFileSync(path.join(pkgRoot, 'templates/06-lusor-webhook-trigger-to-slack.json'), 'utf8'),
	);
	const templateTriggerNode = template06.nodes.find(
		(n) => n.type === 'n8n-nodes-lusor.lusorTrigger',
	);
	assert.equal(templateTriggerNode.parameters.options, undefined);
	assert.deepEqual(templateTriggerNode.parameters.additionalOptions, { fetchFullResult: true });

	const templateResolved = NodeHelpers.getNodeParameters(
		trigger.description.properties,
		templateTriggerNode.parameters,
		true,
		false,
		templateTriggerNode,
		trigger.description,
	);
	assert.deepEqual(templateResolved?.options, { binaryData: true });
	assert.deepEqual(templateResolved?.additionalOptions, { fetchFullResult: true });

	const templateWorkflow = new Workflow({
		id: 'wf-template-06',
		name: template06.name,
		nodes: [structuredClone(templateTriggerNode)],
		connections: {},
		active: true,
		nodeTypes,
	});
	const templateStartNode = templateWorkflow.nodes[templateTriggerNode.name];
	assert.equal(templateStartNode.parameters.options.binaryData, true);
	assert.equal(
		templateWorkflow.expression.getSimpleParameterValue(
			templateStartNode,
			rawBodyExpression,
			'internal',
			{},
			undefined,
			false,
		),
		true,
	);

	const secret = ['whsec', 'rawbody', 'order', 'secret'].join('_');
	const nowTs = String(Math.floor(Date.now() / 1000));
	const webhookUrl = 'https://n8n.example.com/webhook/lusor-rawbody-order/webhook';

	const optionsIgnoredPayload = {
		id: 'evt_options_ignored_1',
		type: 'run.completed',
		run: { id: 'ses_options_ignored_1', kind: 'scrape', status: 'completed', truncated: true },
	};
	const optionsIgnoredRaw = Buffer.from(JSON.stringify(optionsIgnoredPayload), 'utf8');
	const optionsIgnoredCtx = createWebhookMockContext({
		webhookUrl: 'https://n8n.example.com/webhook/lusor-options-ignored/webhook',
		staticData: { signingSecret: secret },
		rawBody: optionsIgnoredRaw,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': signPayload(secret, nowTs, optionsIgnoredRaw),
		},
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			options: {
				binaryData: true,
				fetchFullResult: true,
				workspaceId: '550e8400-e29b-41d4-a716-446655440000',
			},
		},
		responses: [],
	});
	const optionsIgnoredResp = await trigger.webhook.call(optionsIgnoredCtx.ctx);
	assert.equal(optionsIgnoredCtx.calls.length, 0);
	assert.equal(optionsIgnoredResp.workflowData[0][0].json.id, 'evt_options_ignored_1');
	assert.equal(optionsIgnoredResp.workflowData[0][0].json.fullResult, undefined);

	const additionalOptionsPayload = {
		id: 'evt_additional_only_1',
		type: 'run.completed',
		run: { id: 'ses_additional_only_1', kind: 'scrape', status: 'completed', truncated: true },
	};
	const additionalOptionsRaw = Buffer.from(JSON.stringify(additionalOptionsPayload), 'utf8');
	const additionalOptionsCtx = createWebhookMockContext({
		webhookUrl: 'https://n8n.example.com/webhook/lusor-additional-only/webhook',
		staticData: { signingSecret: secret },
		rawBody: additionalOptionsRaw,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': signPayload(secret, nowTs, additionalOptionsRaw),
		},
		params: {
			events: ['run.completed'],
			kinds: ['scrape'],
			options: { binaryData: true },
			additionalOptions: {
				fetchFullResult: true,
				workspaceId: '550e8400-e29b-41d4-a716-446655440000',
			},
		},
		responses: [{ status: 'completed', markdown: '# Additional options result' }],
	});
	const additionalOptionsResp = await trigger.webhook.call(additionalOptionsCtx.ctx);
	assert.equal(additionalOptionsCtx.calls.length, 1);
	assert.deepEqual(additionalOptionsCtx.calls[0].options.qs, {
		workspaceId: '550e8400-e29b-41d4-a716-446655440000',
	});
	assert.equal(
		additionalOptionsResp.workflowData[0][0].json.fullResult.markdown,
		'# Additional options result',
	);

	const testEventIgnoredInOptionsPayload = {
		id: 'evt_test_options_ignored_1',
		type: 'webhook.test',
		run: { id: 'ses_test_ignored', kind: 'agent', status: 'completed', truncated: false },
	};
	const testEventIgnoredRaw = Buffer.from(JSON.stringify(testEventIgnoredInOptionsPayload), 'utf8');
	const testEventIgnoredCtx = createWebhookMockContext({
		mode: 'trigger',
		webhookUrl: 'https://n8n.example.com/webhook/lusor-test-options-ignored/webhook',
		staticData: { signingSecret: secret },
		rawBody: testEventIgnoredRaw,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': signPayload(secret, nowTs, testEventIgnoredRaw),
		},
		params: {
			events: ['run.completed'],
			kinds: ['agent'],
			options: { binaryData: true, includeTestEvents: true },
		},
	});
	const testEventIgnoredResp = await trigger.webhook.call(testEventIgnoredCtx.ctx);
	assert.equal(testEventIgnoredResp.workflowData, undefined);
	assert.deepEqual(testEventIgnoredResp.webhookResponse, { ok: true, ignored: true });

	const testEventEnabledCtx = createWebhookMockContext({
		mode: 'trigger',
		webhookUrl: 'https://n8n.example.com/webhook/lusor-test-additional-enabled/webhook',
		staticData: { signingSecret: secret },
		rawBody: testEventIgnoredRaw,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': signPayload(secret, nowTs, testEventIgnoredRaw),
		},
		params: {
			events: ['run.completed'],
			kinds: ['agent'],
			options: { binaryData: true },
			additionalOptions: { includeTestEvents: true },
		},
	});
	const testEventEnabledResp = await trigger.webhook.call(testEventEnabledCtx.ctx);
	assert.equal(testEventEnabledResp.workflowData[0][0].json.id, 'evt_test_options_ignored_1');

	let unauthReadCalls = 0;
	const unauthReq = {
		rawBody: undefined,
		async readRawBody() {
			unauthReadCalls += 1;
			this.rawBody = Buffer.from('{broken', 'utf8');
		},
	};
	const unauthBroken = createWebhookMockContext({
		webhookUrl,
		staticData: { signingSecret: secret },
		req: unauthReq,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': 'v1=' + '0'.repeat(64),
		},
		params: { events: ['run.completed'], kinds: ['agent'], options: {} },
	});
	const unauthResp = await trigger.webhook.call(unauthBroken.ctx);
	assert.equal(unauthReadCalls, 1);
	assert.deepEqual(unauthResp, { noWebhookResponse: true });
	assert.equal(unauthBroken.sent.statusCode, 401);
	assert.deepEqual(unauthBroken.sent.body, { error: 'Invalid webhook signature' });

	const abortedReq = {
		rawBody: undefined,
		async readRawBody() {
			throw new Error('request aborted');
		},
	};
	const abortedCtx = createWebhookMockContext({
		webhookUrl,
		staticData: { signingSecret: secret },
		req: abortedReq,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': signPayload(secret, nowTs, Buffer.from('{}', 'utf8')),
		},
		params: { events: ['run.completed'], kinds: ['agent'], options: {} },
	});
	const abortedResp = await trigger.webhook.call(abortedCtx.ctx);
	assert.deepEqual(abortedResp, { noWebhookResponse: true });
	assert.equal(abortedCtx.sent.statusCode, 401);

	let signedBrokenReadCalls = 0;
	const brokenBuf = Buffer.from('{broken', 'utf8');
	const signedBrokenReq = {
		rawBody: undefined,
		async readRawBody() {
			signedBrokenReadCalls += 1;
			this.rawBody = brokenBuf;
		},
	};
	const signedBroken = createWebhookMockContext({
		webhookUrl,
		staticData: { signingSecret: secret },
		req: signedBrokenReq,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': signPayload(secret, nowTs, brokenBuf),
		},
		params: { events: ['run.completed'], kinds: ['agent'], options: {} },
	});
	const signedBrokenResp = await trigger.webhook.call(signedBroken.ctx);
	assert.equal(signedBrokenReadCalls, 1);
	assert.deepEqual(signedBrokenResp, { noWebhookResponse: true });
	assert.equal(signedBroken.sent.statusCode, 400);
	assert.deepEqual(signedBroken.sent.body, { error: 'Invalid JSON webhook payload' });

	let validReadCalls = 0;
	const validBuf = Buffer.from(
		JSON.stringify({
			id: 'evt_rawbody_valid_1',
			type: 'run.completed',
			run: { id: 'ses_rawbody_1', kind: 'agent', status: 'completed', truncated: false },
		}),
		'utf8',
	);
	const validReq = {
		rawBody: undefined,
		async readRawBody() {
			validReadCalls += 1;
			this.rawBody = validBuf;
		},
	};
	const validCtx = createWebhookMockContext({
		webhookUrl,
		staticData: { signingSecret: secret },
		req: validReq,
		headers: {
			'lusor-timestamp': nowTs,
			'lusor-signature': signPayload(secret, nowTs, validBuf),
		},
		params: { events: ['run.completed'], kinds: ['agent'], options: {} },
	});
	const validResp = await trigger.webhook.call(validCtx.ctx);
	assert.equal(validReadCalls, 1);
	assert.equal(validResp.workflowData[0][0].json.id, 'evt_rawbody_valid_1');
	assert.deepEqual(validCtx.staticData.seenEventIds, ['evt_rawbody_valid_1']);
});
