import assert from 'node:assert/strict';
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
const { LusorTrigger } = require('../dist/nodes/LusorTrigger/LusorTrigger.node.js');

const EXPECTED_TEMPLATES = [
	'01-tiktok-instagram-research-to-sheets.json',
	'02-mobile-app-price-monitor-to-slack.json',
	'03-firecrawl-lusor-mobile-enrichment.json',
	'04-ai-agent-with-lusor-phone-tools.json',
	'05-multi-screen-app-crawl-to-webhook.json',
	'06-lusor-webhook-trigger-to-slack.json',
];

const INTERNAL_ISSUE_RE = /\b(?:STL|INT|KNOW)-\d+\b/i;
const UUID_RE =
	/\b(?!550e8400-e29b-41d4-a716-446655440000\b)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
const DASH_RE = /[\u2013\u2014]/;

test('All 6 workflow templates are valid importable n8n JSON with sticky notes and clean hygiene', () => {
	const templatesDir = path.join(pkgRoot, 'templates');

	for (const fileName of EXPECTED_TEMPLATES) {
		const fullPath = path.join(templatesDir, fileName);
		assert.ok(fs.existsSync(fullPath), `Missing template ${fileName}`);

		const raw = fs.readFileSync(fullPath, 'utf8');
		assert.doesNotMatch(raw, INTERNAL_ISSUE_RE, `${fileName} must not contain internal issue IDs`);
		assert.doesNotMatch(raw, UUID_RE, `${fileName} must not contain raw UUIDs`);
		assert.doesNotMatch(raw, DASH_RE, `${fileName} must not contain em/en dashes`);
		assert.doesNotMatch(raw, /sk-[A-Za-z0-9]{20,}/, `${fileName} must not contain real secrets`);

		const workflow = JSON.parse(raw);
		assert.equal(typeof workflow.name, 'string');
		assert.ok(workflow.name.length > 0);
		assert.equal(workflow.active, false);
		assert.ok(Array.isArray(workflow.nodes) && workflow.nodes.length >= 3);

		const names = new Set();
		const ids = new Set();
		let hasStickyNote = false;
		let hasLusorNode = false;
		let hasLusorToolNode = false;
		let hasLusorTriggerNode = false;

		for (const node of workflow.nodes) {
			assert.ok(node.id && !ids.has(node.id), `${fileName}: duplicate or empty node id ${node.id}`);
			ids.add(node.id);
			assert.ok(
				node.name && !names.has(node.name),
				`${fileName}: duplicate or empty node name ${node.name}`,
			);
			names.add(node.name);
			assert.equal(Array.isArray(node.position) && node.position.length, 2);

			if (node.type === 'n8n-nodes-base.stickyNote') {
				hasStickyNote = true;
				assert.equal(typeof node.parameters.content, 'string');
				assert.ok(String(node.parameters.content).length > 30);
			}
			if (node.type === 'n8n-nodes-lusor.lusor') {
				hasLusorNode = true;
			}
			if (node.type === 'n8n-nodes-lusor.lusorTool') {
				hasLusorToolNode = true;
			}
			if (node.type === 'n8n-nodes-lusor.lusorTrigger') {
				hasLusorTriggerNode = true;
			}
		}

		assert.ok(hasStickyNote, `${fileName} must include a stickyNote setup guide`);
		assert.ok(
			hasLusorNode || hasLusorToolNode || hasLusorTriggerNode,
			`${fileName} must include an n8n-nodes-lusor node`,
		);
		if (fileName === '04-ai-agent-with-lusor-phone-tools.json') {
			assert.ok(hasLusorToolNode, `${fileName} must wire n8n-nodes-lusor.lusorTool for AI Agent`);
		}
		if (fileName === '06-lusor-webhook-trigger-to-slack.json') {
			assert.ok(
				hasLusorTriggerNode,
				`${fileName} must wire n8n-nodes-lusor.lusorTrigger`,
			);
			const triggerNode = workflow.nodes.find(
				(node) => node.type === 'n8n-nodes-lusor.lusorTrigger',
			);
			assert.equal(
				triggerNode?.parameters?.options,
				undefined,
				`${fileName} must omit options so hidden options.binaryData resolves from defaults`,
			);
			assert.deepEqual(
				triggerNode?.parameters?.additionalOptions,
				{ fetchFullResult: true },
				`${fileName} must configure saved additionalOptions.fetchFullResult=true`,
			);
			const trigger = new LusorTrigger();
			const nodeTypes = {
				getByNameAndVersion: (type) =>
					type === 'n8n-nodes-lusor.lusorTrigger' ? trigger : undefined,
				getByName: (type) => (type === 'n8n-nodes-lusor.lusorTrigger' ? trigger : undefined),
			};
			const resolved = NodeHelpers.getNodeParameters(
				trigger.description.properties,
				triggerNode.parameters,
				true,
				false,
				triggerNode,
				trigger.description,
			);
			assert.deepEqual(resolved?.options, { binaryData: true });
			const wf = new Workflow({
				id: 'wf-template-06-check',
				name: workflow.name,
				nodes: [structuredClone(triggerNode)],
				connections: {},
				active: true,
				nodeTypes,
			});
			const startNode = wf.nodes[triggerNode.name];
			assert.equal(
				wf.expression.getSimpleParameterValue(
					startNode,
					'={{$parameter["options"]["binaryData"]}}',
					'internal',
					{},
					undefined,
					false,
				),
				true,
				`${fileName} must resolve options.binaryData=true in n8n-workflow`,
			);
		}

		for (const [sourceName, outputs] of Object.entries(workflow.connections)) {
			assert.ok(names.has(sourceName), `${fileName}: connection source "${sourceName}" not in nodes`);
			for (const branches of Object.values(outputs)) {
				for (const targets of branches) {
					for (const target of targets) {
						assert.ok(
							names.has(target.node),
							`${fileName}: connection target "${target.node}" not in nodes`,
						);
					}
				}
			}
		}
	}
});

test('README has no em/en dashes, no internal IDs, and never writes USB only', () => {
	const readme = fs.readFileSync(path.join(pkgRoot, 'README.md'), 'utf8');
	assert.doesNotMatch(readme, DASH_RE, 'README must not contain em/en dashes');
	assert.doesNotMatch(readme, INTERNAL_ISSUE_RE, 'README must not contain internal issue IDs');
	assert.doesNotMatch(readme, /usb only/i, 'README must never write USB only');
});
