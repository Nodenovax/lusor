import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);

const { LusorApiError } = require('../dist-test/api.js');
const {
  ACTIVE_RUN_NO_LIVE_LINK_MESSAGE,
  CONCURRENT_ACTION_ERROR,
  LiveViewController,
  NO_ACTIVE_STREAM_MESSAGE,
  SESSION_ENDED_ERROR,
  STALE_SCREEN_ERROR,
  decideContinueInteractRecovery,
  isReadOnlyDirectActions,
} = require('../dist-test/live-view-controller.js');

const LIVE_URL_RUN = 'https://app.lusor.ai/live/AbCdEfGhIjKlMnOpQrStUv';
const LIVE_URL_TURN = 'https://app.lusor.ai/live/ZyXwVuTsRqPoNmLkJiHgFe';
const SCREENSHOT_SRC = 'data:image/png;base64,iVBORw0KGgo=';

function makeDevice(overrides = {}) {
  return {
    id: 'dev-1',
    name: 'Cloud Pixel',
    tier: 'cloud_managed',
    planId: 'hourly',
    padKind: 'timed',
    timedPowerState: 'running',
    timedPausedAt: null,
    timedDeleteAt: null,
    installMode: 'android_catalog',
    pairedAt: '2026-01-01T00:00:00Z',
    connected: true,
    platform: 'android',
    androidVersion: '14',
    appVersion: '1.0.0',
    paused: false,
    activeRoute: null,
    occupancy: null,
    ...overrides,
  };
}

function makeTurnResult(overrides = {}) {
  return {
    id: 'dc-sess-1',
    liveViewUrl: null,
    status: 'completed',
    success: true,
    output: null,
    error: null,
    recordingUrl: null,
    creditsUsed: 1,
    directResults: [],
    screenshot: {
      src: SCREENSHOT_SRC,
      mimeType: 'image/png',
      width: 1080,
      height: 2340,
    },
    ...overrides,
  };
}

test('decideContinueInteractRecovery and isReadOnlyDirectActions classify 409 and 404 strictly', () => {
  assert.equal(isReadOnlyDirectActions([{ type: 'screenshot' }]), true);
  assert.equal(isReadOnlyDirectActions([]), false);
  assert.equal(
    isReadOnlyDirectActions([{ type: 'tap', x: 10, y: 20 }, { type: 'screenshot' }]),
    false,
  );

  const conflictErr = new LusorApiError('Task is still running.', {
    statusCode: 409,
    errorCode: 'task_running',
  });
  assert.deepEqual(
    decideContinueInteractRecovery(conflictErr, [{ type: 'tap', x: 10, y: 20 }]),
    { kind: 'preserve_session', errorMessage: 'Task is still running.' },
  );

  const notFoundErr = new LusorApiError('Session not found.', { statusCode: 404 });
  assert.deepEqual(
    decideContinueInteractRecovery(notFoundErr, [{ type: 'screenshot' }]),
    { kind: 'restart_read_only', clearSession: true },
  );
  assert.deepEqual(
    decideContinueInteractRecovery(notFoundErr, [{ type: 'tap', x: 10, y: 20 }, { type: 'screenshot' }]),
    {
      kind: 'fail_mutating_ended',
      clearSession: true,
      errorMessage: SESSION_ENDED_ERROR,
    },
  );
});

test('409 task_running preserves sessionId, never calls startInteract, and surfaces the refusal error', async () => {
  const messages = [];
  let startCalls = 0;
  let continueCalls = 0;

  const client = {
    async startInteract(opts) {
      startCalls += 1;
      opts.onStarted?.({ id: 'dc-sess-1', liveViewUrl: null });
      return makeTurnResult({ id: 'dc-sess-1' });
    },
    async continueInteract() {
      continueCalls += 1;
      if (continueCalls > 1) return makeTurnResult({ id: 'dc-sess-1' });
      throw new LusorApiError('Lusor API error (409): task_running', {
        statusCode: 409,
        errorCode: 'task_running',
      });
    },
    async stopInteract() {
      throw new Error('stopInteract should not be called');
    },
    async getDeviceOccupancy() {
      return { active: null, queueCount: 0 };
    },
    async getActiveTaskLiveView() {
      throw new Error('getActiveTaskLiveView should not be called');
    },
  };

  const controller = new LiveViewController(makeDevice(), {
    getClient: async () => client,
    getWorkspaceId: () => 'ws-1',
    postMessage: (m) => messages.push(m),
  });

  await controller.runDirectActions([{ type: 'screenshot' }], 'Capturing screen…');
  assert.equal(startCalls, 1);
  assert.equal(controller.currentSessionId, 'dc-sess-1');

  messages.length = 0;
  await controller.runDirectActions(
    [{ type: 'tap', x: 540, y: 1170 }, { type: 'screenshot' }],
    'Tapping…',
  );

  assert.equal(continueCalls, 1);
  assert.equal(startCalls, 1, '409 must never fall back to startInteract');
  assert.equal(controller.currentSessionId, 'dc-sess-1', '409 must preserve sessionId');
  const errorMsg = messages.find((m) => m.type === 'error');
  assert.ok(errorMsg);
  assert.match(errorMsg.message, /task_running/);
  await controller.runDirectActions([{ type: 'tap', x: 10, y: 20 }, { type: 'screenshot' }], 'Stale…');
  assert.deepEqual([startCalls, continueCalls, messages.at(-1)], [1, 1, { type: 'error', message: STALE_SCREEN_ERROR }]);
  await controller.runDirectActions([{ type: 'screenshot' }], 'Refresh…');
  await controller.runDirectActions([{ type: 'tap', x: 10, y: 20 }, { type: 'screenshot' }], 'Fresh…');
  assert.deepEqual([startCalls, continueCalls], [1, 3]);
});

test('404 on mutating actions (tap, swipe, type) clears sessionId and never replays as startInteract', async () => {
  const mutatingCases = [
    [{ type: 'tap', x: 100, y: 200 }, { type: 'screenshot' }],
    [{ type: 'swipe', startX: 100, startY: 500, endX: 100, endY: 100, durationMs: 250 }, { type: 'screenshot' }],
    [{ type: 'type', text: '123456', clear: false }, { type: 'screenshot' }],
    [{ type: 'back' }, { type: 'screenshot' }],
  ];

  for (const actions of mutatingCases) {
    const messages = [];
    let startCalls = 0;
    let continueCalls = 0;

    const client = {
      async startInteract(opts) {
        startCalls += 1;
        opts.onStarted?.({ id: 'dc-sess-1', liveViewUrl: LIVE_URL_TURN });
        return makeTurnResult({ id: 'dc-sess-1', status: 'awaiting_human', liveViewUrl: LIVE_URL_TURN });
      },
      async continueInteract() {
        if (++continueCalls > 1) return makeTurnResult({ id: 'dc-sess-1' });
        throw new LusorApiError('Session expired', { statusCode: 404, errorCode: 'not_found' });
      },
      async stopInteract() {
        throw new Error('stopInteract should not be called');
      },
      async getDeviceOccupancy() {
        return { active: null, queueCount: 0 };
      },
      async getActiveTaskLiveView() {
        throw new Error('getActiveTaskLiveView should not be called');
      },
    };

    const controller = new LiveViewController(makeDevice(), {
      getClient: async () => client,
      getWorkspaceId: () => 'ws-1',
      postMessage: (m) => messages.push(m),
    });

    await controller.runDirectActions([{ type: 'screenshot' }], 'Capturing screen…');
    assert.equal(startCalls, 1);
    assert.equal(controller.currentSessionId, 'dc-sess-1');
    assert.equal(controller.currentLiveViewUrl, LIVE_URL_TURN);

    messages.length = 0;
    await controller.runDirectActions(actions, 'Mutating…');

    assert.equal(startCalls, 1, `404 on ${actions[0].type} must never call startInteract`);
    assert.equal(controller.currentSessionId, null, '404 must clear sessionId');
    assert.equal(controller.currentLiveViewUrl, null, '404 must clear expired liveViewUrl');
    const errorMsg = messages.find((m) => m.type === 'error');
    assert.deepEqual(errorMsg, { type: 'error', message: SESSION_ENDED_ERROR });
    const clearedLive = messages.find((m) => m.type === 'liveView');
    assert.equal(clearedLive?.url, null);
    await controller.runDirectActions([{ type: 'tap', x: 10, y: 20 }, { type: 'screenshot' }], 'Stale…');
    assert.deepEqual([startCalls, continueCalls, messages.at(-1)], [1, 1, { type: 'error', message: STALE_SCREEN_ERROR }]);
    await controller.runDirectActions([{ type: 'screenshot' }], 'Refresh…');
    await controller.runDirectActions([{ type: 'tap', x: 10, y: 20 }, { type: 'screenshot' }], 'Fresh…');
    assert.deepEqual([startCalls, continueCalls], [2, 2]);
  }
});

test('404 on read-only screenshot clears sessionId and starts a fresh screenshot turn', async () => {
  const messages = [];
  let startCalls = 0;
  let continueCalls = 0;

  const client = {
    async startInteract(opts) {
      startCalls += 1;
      const nextId = `dc-sess-${startCalls}`;
      opts.onStarted?.({ id: nextId, liveViewUrl: null });
      return makeTurnResult({ id: nextId });
    },
    async continueInteract() {
      continueCalls += 1;
      throw new LusorApiError('Session expired', { statusCode: 404 });
    },
    async stopInteract() {
      throw new Error('stopInteract should not be called');
    },
    async getDeviceOccupancy() {
      return { active: null, queueCount: 0 };
    },
    async getActiveTaskLiveView() {
      throw new Error('getActiveTaskLiveView should not be called');
    },
  };

  const controller = new LiveViewController(makeDevice(), {
    getClient: async () => client,
    getWorkspaceId: () => 'ws-1',
    postMessage: (m) => messages.push(m),
  });

  await controller.runDirectActions([{ type: 'screenshot' }], 'Initial…');
  assert.equal(controller.currentSessionId, 'dc-sess-1');

  messages.length = 0;
  await controller.runDirectActions([{ type: 'screenshot' }], 'Refreshing…');

  assert.equal(continueCalls, 1);
  assert.equal(startCalls, 2);
  assert.equal(controller.currentSessionId, 'dc-sess-2');
  assert.equal(messages.some((m) => m.type === 'error'), false);
  assert.equal(messages.some((m) => m.type === 'screenshot'), true);
});

test('overlapping tap while an action is in flight is rejected without aborting or issuing a second request', async () => {
  const messages = [];
  let startCalls = 0;
  let firstSignal = null;
  let resolveFirst;

  const client = {
    startInteract(opts) {
      startCalls += 1;
      firstSignal = opts.signal;
      return new Promise((resolve) => {
        resolveFirst = () => {
          opts.onStarted?.({ id: 'dc-sess-1', liveViewUrl: null });
          resolve(makeTurnResult({ id: 'dc-sess-1' }));
        };
      });
    },
    async continueInteract() {
      throw new Error('continueInteract should not be called while first action is in flight');
    },
    async stopInteract() {
      throw new Error('stopInteract should not be called');
    },
    async getDeviceOccupancy() {
      return { active: null, queueCount: 0 };
    },
    async getActiveTaskLiveView() {
      throw new Error('getActiveTaskLiveView should not be called');
    },
  };

  const controller = new LiveViewController(makeDevice(), {
    getClient: async () => client,
    getWorkspaceId: () => 'ws-1',
    postMessage: (m) => messages.push(m),
  });

  const firstPromise = controller.runDirectActions(
    [{ type: 'tap', x: 100, y: 200 }, { type: 'screenshot' }],
    'First tap…',
  );
  await Promise.resolve();
  assert.equal(controller.isBusy, true);
  assert.equal(startCalls, 1);
  assert.equal(firstSignal?.aborted, false);

  await controller.runDirectActions(
    [{ type: 'tap', x: 300, y: 400 }, { type: 'screenshot' }],
    'Overlapping tap…',
  );

  assert.equal(startCalls, 1, 'overlapping input must not issue a second request');
  assert.equal(firstSignal?.aborted, false, 'overlapping input must never abort the in-flight request');
  assert.equal(controller.isBusy, true);
  const overlapErr = messages.find((m) => m.type === 'error');
  assert.deepEqual(overlapErr, { type: 'error', message: CONCURRENT_ACTION_ERROR });

  resolveFirst();
  await firstPromise;
  assert.equal(controller.isBusy, false);
  assert.equal(controller.currentSessionId, 'dc-sess-1');
});

test('startLiveStream binds to active run ticket without starting a screenshot turn or overwriting Direct Control sessionId', async () => {
  const messages = [];
  let startInteractCalls = 0;
  let stopInteractCalls = [];
  let occupancyCalls = 0;
  let liveViewCalls = [];

  const client = {
    async startInteract() {
      startInteractCalls += 1;
      return makeTurnResult({ id: 'dc-sess-1' });
    },
    async continueInteract() {
      throw new Error('continueInteract should not be called');
    },
    async stopInteract(id) {
      stopInteractCalls.push(id);
      return { success: true, id, status: 'stopped', sessionDurationMs: 100, creditsBilled: 0 };
    },
    async getDeviceOccupancy() {
      occupancyCalls += 1;
      return {
        active: { sessionId: 'agent-run-99', agentName: 'Runner', startedAt: '2026-01-01T00:00:00Z' },
        queueCount: 0,
      };
    },
    async getActiveTaskLiveView(sessionId, opts) {
      liveViewCalls.push({ sessionId, workspaceId: opts?.workspaceId });
      return {
        id: sessionId,
        status: 'processing',
        liveViewUrl: LIVE_URL_RUN,
      };
    },
  };

  const controller = new LiveViewController(makeDevice(), {
    getClient: async () => client,
    getWorkspaceId: () => 'ws-1',
    postMessage: (m) => messages.push(m),
  });

  await controller.startLiveStream();

  assert.equal(occupancyCalls, 1);
  assert.deepEqual(liveViewCalls, [{ sessionId: 'agent-run-99', workspaceId: 'ws-1' }]);
  assert.equal(startInteractCalls, 0, 'active run stream must not start a screenshot turn');
  assert.equal(controller.currentWatchedSessionId, 'agent-run-99');
  assert.equal(controller.currentSessionId, null, 'watched run must not overwrite Direct Control sessionId');
  assert.equal(controller.currentLiveViewUrl, LIVE_URL_RUN);

  const liveMsg = messages.find((m) => m.type === 'liveView');
  assert.deepEqual(liveMsg, {
    type: 'liveView',
    url: LIVE_URL_RUN,
    sessionId: null,
    switchToStream: true,
  });

  await controller.stopActiveSession();
  assert.deepEqual(stopInteractCalls, [], 'stopActiveSession must not stop a watched external run');
});

test('startLiveStream on an idle phone never embeds a completed screenshot turn ticket', async () => {
  const messages = [];
  let startInteractCalls = 0;

  const client = {
    async startInteract(opts) {
      startInteractCalls += 1;
      opts.onStarted?.({ id: 'dc-shot-1', liveViewUrl: LIVE_URL_TURN });
      return makeTurnResult({
        id: 'dc-shot-1',
        status: 'completed',
        liveViewUrl: LIVE_URL_TURN,
      });
    },
    async continueInteract() {
      throw new Error('continueInteract should not be called');
    },
    async stopInteract() {
      throw new Error('stopInteract should not be called');
    },
    async getDeviceOccupancy() {
      return { active: null, queueCount: 0 };
    },
    async getActiveTaskLiveView() {
      throw new Error('getActiveTaskLiveView should not be called when phone is idle');
    },
  };

  const controller = new LiveViewController(makeDevice(), {
    getClient: async () => client,
    getWorkspaceId: () => 'ws-1',
    postMessage: (m) => messages.push(m),
  });

  await controller.startLiveStream();

  assert.equal(startInteractCalls, 1);
  assert.equal(controller.currentWatchedSessionId, null);
  assert.equal(controller.currentLiveViewUrl, null);
  assert.equal(
    messages.some((m) => m.type === 'liveView' && m.url !== null),
    false,
    'idle phone fallback must never emit a completed screenshot turn liveViewUrl',
  );
  assert.equal(messages.some((m) => m.type === 'screenshot'), true);
  assert.deepEqual(
    messages.find((m) => m.type === 'error'),
    { type: 'error', message: NO_ACTIVE_STREAM_MESSAGE },
  );
});

test('startLiveStream when active run has no liveViewUrl does not queue a screenshot behind it', async () => {
  const messages = [];
  let startInteractCalls = 0;

  const client = {
    async startInteract() {
      startInteractCalls += 1;
      return makeTurnResult();
    },
    async continueInteract() {
      throw new Error('continueInteract should not be called');
    },
    async stopInteract() {
      throw new Error('stopInteract should not be called');
    },
    async getDeviceOccupancy() {
      return {
        active: { sessionId: 'run-no-link', agentName: 'Runner', startedAt: null },
        queueCount: 0,
      };
    },
    async getActiveTaskLiveView(sessionId) {
      return { id: sessionId, status: 'processing', liveViewUrl: null };
    },
  };

  const controller = new LiveViewController(makeDevice(), {
    getClient: async () => client,
    getWorkspaceId: () => 'ws-1',
    postMessage: (m) => messages.push(m),
  });

  await controller.startLiveStream();

  assert.equal(startInteractCalls, 0);
  assert.equal(controller.currentLiveViewUrl, null);
  assert.deepEqual(
    messages.find((m) => m.type === 'error'),
    { type: 'error', message: ACTIVE_RUN_NO_LIVE_LINK_MESSAGE },
  );
});

test('applyTurnResult clears transient Direct Control liveViewUrl on terminal statuses while keeping screenshot', async () => {
  for (const terminalStatus of ['completed', 'failed', 'cancelled']) {
    const messages = [];

    const client = {
      async startInteract(opts) {
        opts.onStarted?.({ id: 'dc-sess-1', liveViewUrl: LIVE_URL_TURN });
        return makeTurnResult({
          id: 'dc-sess-1',
          status: terminalStatus,
          success: terminalStatus === 'completed',
          liveViewUrl: LIVE_URL_TURN,
          error: terminalStatus === 'completed' ? null : `Run ${terminalStatus}`,
        });
      },
      async continueInteract() {
        throw new Error('continueInteract should not be called');
      },
      async stopInteract() {
        throw new Error('stopInteract should not be called');
      },
      async getDeviceOccupancy() {
        return { active: null, queueCount: 0 };
      },
      async getActiveTaskLiveView() {
        throw new Error('getActiveTaskLiveView should not be called');
      },
    };

    const controller = new LiveViewController(makeDevice(), {
      getClient: async () => client,
      getWorkspaceId: () => 'ws-1',
      postMessage: (m) => messages.push(m),
    });

    await controller.runDirectActions([{ type: 'screenshot' }], 'Capturing…');

    assert.equal(
      controller.currentLiveViewUrl,
      null,
      `terminal status ${terminalStatus} must clear finished turn liveViewUrl`,
    );
    const liveMsgs = messages.filter((m) => m.type === 'liveView');
    assert.equal(liveMsgs.length, 2);
    assert.equal(liveMsgs[0].url, LIVE_URL_TURN);
    assert.equal(liveMsgs[0].switchToStream, false);
    assert.equal(liveMsgs[1].url, null);
    assert.equal(messages.some((m) => m.type === 'screenshot'), true);
  }
});

test('openInitialView streams active run immediately without queueing a Direct Control screenshot', async () => {
  for (const activeStatus of ['processing', 'awaiting_human']) {
    const messages = [];
    let startInteractCalls = 0;
    let stopInteractCalls = [];
    let occupancyCalls = 0;
    let liveViewCalls = [];

    const client = {
      async startInteract() {
        startInteractCalls += 1;
        return makeTurnResult({ id: 'dc-sess-1' });
      },
      async continueInteract() {
        throw new Error('continueInteract should not be called');
      },
      async stopInteract(id) {
        stopInteractCalls.push(id);
        return { success: true, id, status: 'stopped', sessionDurationMs: 100, creditsBilled: 0 };
      },
      async getDeviceOccupancy() {
        occupancyCalls += 1;
        return {
          active: { sessionId: 'agent-run-42', agentName: 'Runner', startedAt: '2026-01-01T00:00:00Z' },
          queueCount: 0,
        };
      },
      async getActiveTaskLiveView(sessionId, opts) {
        liveViewCalls.push({ sessionId, workspaceId: opts?.workspaceId });
        return {
          id: sessionId,
          status: activeStatus,
          liveViewUrl: LIVE_URL_RUN,
        };
      },
    };

    const controller = new LiveViewController(
      makeDevice({
        occupancy: {
          active: { sessionId: 'agent-run-42', agentName: 'Runner', startedAt: '2026-01-01T00:00:00Z' },
          queueCount: 0,
        },
      }),
      {
        getClient: async () => client,
        getWorkspaceId: () => 'ws-1',
        postMessage: (m) => messages.push(m),
      },
    );

    await controller.openInitialView();

    assert.equal(occupancyCalls, 1);
    assert.deepEqual(liveViewCalls, [{ sessionId: 'agent-run-42', workspaceId: 'ws-1' }]);
    assert.equal(startInteractCalls, 0, `openInitialView must not queue screenshot on ${activeStatus} run`);
    assert.equal(controller.isBusy, false);
    assert.equal(controller.currentWatchedSessionId, 'agent-run-42');
    assert.equal(controller.currentSessionId, null);
    assert.equal(controller.currentLiveViewUrl, LIVE_URL_RUN);
    assert.equal(messages.some((m) => m.type === 'error'), false);

    const liveMsg = messages.find((m) => m.type === 'liveView');
    assert.deepEqual(liveMsg, {
      type: 'liveView',
      url: LIVE_URL_RUN,
      sessionId: null,
      switchToStream: true,
    });
    assert.deepEqual(messages.at(-1), {
      type: 'status',
      status: 'ready',
      statusLabel: 'Streaming',
      busyText: null,
      sessionId: null,
    });

    await controller.stopActiveSession();
    assert.deepEqual(stopInteractCalls, [], 'stopActiveSession must not stop a watched external run');
  }
});

test('openInitialView on active run without liveViewUrl posts ACTIVE_RUN_NO_LIVE_LINK_MESSAGE and queues no screenshot', async () => {
  const messages = [];
  let startInteractCalls = 0;

  const client = {
    async startInteract() {
      startInteractCalls += 1;
      return makeTurnResult();
    },
    async continueInteract() {
      throw new Error('continueInteract should not be called');
    },
    async stopInteract() {
      throw new Error('stopInteract should not be called');
    },
    async getDeviceOccupancy() {
      return {
        active: { sessionId: 'run-no-link', agentName: 'Runner', startedAt: null },
        queueCount: 0,
      };
    },
    async getActiveTaskLiveView(sessionId) {
      return { id: sessionId, status: 'processing', liveViewUrl: null };
    },
  };

  const controller = new LiveViewController(makeDevice(), {
    getClient: async () => client,
    getWorkspaceId: () => 'ws-1',
    postMessage: (m) => messages.push(m),
  });

  await controller.openInitialView();

  assert.equal(startInteractCalls, 0);
  assert.equal(controller.isBusy, false);
  assert.equal(controller.currentWatchedSessionId, null);
  assert.equal(controller.currentLiveViewUrl, null);
  assert.deepEqual(
    messages.find((m) => m.type === 'liveView'),
    {
      type: 'liveView',
      url: null,
      sessionId: null,
      switchToStream: false,
      switchToDirect: true,
    },
  );
  assert.deepEqual(
    messages.find((m) => m.type === 'error'),
    { type: 'error', message: ACTIVE_RUN_NO_LIVE_LINK_MESSAGE },
  );
  assert.deepEqual(messages.at(-1), {
    type: 'status',
    status: 'ready',
    statusLabel: 'Ready',
    busyText: null,
    sessionId: null,
  });
});

test('openInitialView falls back to Direct Control screenshot without NO_ACTIVE_STREAM_MESSAGE on idle, 404, or terminal runs', async () => {
  const cases = [
    {
      name: 'idle phone',
      occupancy: { active: null, queueCount: 0 },
      getActiveTaskLiveView: async () => {
        throw new Error('getActiveTaskLiveView should not be called when phone is idle');
      },
    },
    {
      name: '404 active task',
      occupancy: {
        active: { sessionId: 'ended-404', agentName: 'Runner', startedAt: null },
        queueCount: 0,
      },
      getActiveTaskLiveView: async () => {
        throw new LusorApiError('Task not found', { statusCode: 404, errorCode: 'not_found' });
      },
    },
    {
      name: 'completed task',
      occupancy: {
        active: { sessionId: 'ended-completed', agentName: 'Runner', startedAt: null },
        queueCount: 0,
      },
      getActiveTaskLiveView: async (sessionId) => ({
        id: sessionId,
        status: 'completed',
        liveViewUrl: null,
      }),
    },
    {
      name: 'failed task',
      occupancy: {
        active: { sessionId: 'ended-failed', agentName: 'Runner', startedAt: null },
        queueCount: 0,
      },
      getActiveTaskLiveView: async (sessionId) => ({
        id: sessionId,
        status: 'failed',
        liveViewUrl: null,
      }),
    },
    {
      name: 'cancelled task',
      occupancy: {
        active: { sessionId: 'ended-cancelled', agentName: 'Runner', startedAt: null },
        queueCount: 0,
      },
      getActiveTaskLiveView: async (sessionId) => ({
        id: sessionId,
        status: 'cancelled',
        liveViewUrl: null,
      }),
    },
  ];

  for (const scenario of cases) {
    const messages = [];
    let startInteractCalls = 0;

    const client = {
      async startInteract(opts) {
        startInteractCalls += 1;
        opts.onStarted?.({ id: 'dc-init-1', liveViewUrl: LIVE_URL_TURN });
        return makeTurnResult({
          id: 'dc-init-1',
          status: 'completed',
          liveViewUrl: LIVE_URL_TURN,
        });
      },
      async continueInteract() {
        throw new Error('continueInteract should not be called');
      },
      async stopInteract() {
        throw new Error('stopInteract should not be called');
      },
      async getDeviceOccupancy() {
        return scenario.occupancy;
      },
      getActiveTaskLiveView: scenario.getActiveTaskLiveView,
    };

    const controller = new LiveViewController(makeDevice(), {
      getClient: async () => client,
      getWorkspaceId: () => 'ws-1',
      postMessage: (m) => messages.push(m),
    });

    await controller.openInitialView();

    assert.equal(startInteractCalls, 1, `${scenario.name} should fall back to Direct Control screenshot`);
    assert.equal(controller.currentSessionId, 'dc-init-1');
    assert.equal(controller.currentWatchedSessionId, null);
    assert.equal(controller.currentLiveViewUrl, null);
    assert.equal(
      messages.some((m) => m.type === 'liveView' && m.url !== null),
      false,
      `${scenario.name} must never embed a completed screenshot turn liveViewUrl`,
    );
    assert.equal(messages.some((m) => m.type === 'screenshot'), true);
    assert.equal(
      messages.some((m) => m.type === 'error'),
      false,
      `${scenario.name} must not post NO_ACTIVE_STREAM_MESSAGE on initial open`,
    );
  }
});

test('openInitialView enforces concurrency guard while active-run lookup is in flight', async () => {
  const messages = [];
  let occupancyCalls = 0;
  let lookupSignal = null;
  let resolveOccupancy;

  const client = {
    async startInteract() {
      throw new Error('startInteract should not be called');
    },
    async continueInteract() {
      throw new Error('continueInteract should not be called');
    },
    async stopInteract() {
      throw new Error('stopInteract should not be called');
    },
    getDeviceOccupancy(_workspaceId, _deviceId, signal) {
      occupancyCalls += 1;
      lookupSignal = signal;
      return new Promise((resolve) => {
        resolveOccupancy = () =>
          resolve({
            active: { sessionId: 'agent-run-7', agentName: 'Runner', startedAt: null },
            queueCount: 0,
          });
      });
    },
    async getActiveTaskLiveView(sessionId) {
      return { id: sessionId, status: 'processing', liveViewUrl: LIVE_URL_RUN };
    },
  };

  const controller = new LiveViewController(makeDevice(), {
    getClient: async () => client,
    getWorkspaceId: () => 'ws-1',
    postMessage: (m) => messages.push(m),
  });

  const openPromise = controller.openInitialView();
  await Promise.resolve();
  assert.equal(controller.isBusy, true);
  assert.equal(occupancyCalls, 1);

  await controller.startLiveStream();
  assert.equal(occupancyCalls, 1);
  assert.equal(lookupSignal?.aborted, false);
  assert.deepEqual(
    messages.find((m) => m.type === 'error'),
    { type: 'error', message: CONCURRENT_ACTION_ERROR },
  );

  resolveOccupancy();
  await openPromise;
  assert.equal(controller.isBusy, false);
  assert.equal(controller.currentLiveViewUrl, LIVE_URL_RUN);
});
