import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const {
  buildWebviewCsp,
  escapeHtml,
  parseWebviewMessage,
  renderLiveViewHtml,
  serializeInlineJson,
} = require('../dist-test/webview-html.js');

const NONCE = 'AbCdEfGhIjKlMnOpQrStUvWx';
const LIVE_URL = 'https://app.lusor.ai/live/AbCdEfGhIjKlMnOpQrStUv';

test('buildWebviewCsp emits strict nonce-gated CSP with exact frame-src origin', () => {
  const csp = buildWebviewCsp({
    nonce: NONCE,
    webBaseUrl: 'https://app.lusor.ai',
  });
  assert.equal(
    csp,
    `default-src 'none'; script-src 'nonce-${NONCE}'; img-src data: https:; frame-src https://app.lusor.ai; style-src 'unsafe-inline'`,
  );

  const loopbackCsp = buildWebviewCsp({
    nonce: NONCE,
    webBaseUrl: 'http://127.0.0.1:5173',
    allowLoopbackImages: true,
  });
  assert.ok(loopbackCsp.includes('frame-src http://127.0.0.1:5173'));
  assert.ok(loopbackCsp.includes('img-src data: https: http://127.0.0.1:* http://localhost:*'));
});

test('renderLiveViewHtml escapes untrusted text, enforces CSP nonce, and sandboxes verified liveViewUrl', () => {
  const html = renderLiveViewHtml({
    nonce: NONCE,
    webBaseUrl: 'https://app.lusor.ai',
    initialState: {
      deviceId: 'dev-1',
      deviceName: '<img src=x onerror=alert(1)></script>',
      category: 'cloud_iphone',
      categoryLabel: 'Cloud iPhone',
      platform: 'ios',
      status: 'ready',
      statusLabel: 'Ready',
      mode: 'stream',
      liveViewUrl: LIVE_URL,
      screenshotSrc: null,
      screenWidth: 1179,
      screenHeight: 2556,
      sessionId: 'sess-1',
    },
  });

  assert.ok(html.includes(`<script nonce="${NONCE}">`));
  assert.ok(html.includes(`default-src &#39;none&#39;; script-src &#39;nonce-${NONCE}&#39;; img-src data: https:; frame-src https://app.lusor.ai; style-src &#39;unsafe-inline&#39;`));
  assert.ok(html.includes('sandbox="allow-scripts allow-same-origin"'));
  assert.ok(html.includes('allow="autoplay"'));
  assert.ok(html.includes('referrerpolicy="no-referrer"'));
  assert.ok(html.includes(`src="${LIVE_URL}"`));

  assert.equal(html.includes('<img src=x onerror=alert(1)>'), false);
  assert.equal(html.includes('</script><'), false);
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;&lt;/script&gt;'));
  assert.ok(html.includes('\\u003c/script\\u003e'));

  const scriptMatch = html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'expected nonce-gated script tag');
  new vm.Script(scriptMatch[1], { filename: 'live-view-webview.js' });
});

test('renderLiveViewHtml strips mismatched-origin liveViewUrl and rejects invalid nonces', () => {
  const html = renderLiveViewHtml({
    nonce: NONCE,
    webBaseUrl: 'https://app.lusor.ai',
    initialState: {
      deviceId: 'dev-1',
      deviceName: 'Pixel 9',
      category: 'cloud_android',
      categoryLabel: 'Cloud Android',
      platform: 'android',
      status: 'ready',
      statusLabel: 'Ready',
      mode: 'stream',
      liveViewUrl: 'https://attacker.example/live/AbCdEfGhIjKlMnOpQrStUv',
      screenshotSrc: null,
      screenWidth: null,
      screenHeight: null,
      sessionId: null,
    },
  });

  assert.equal(html.includes('attacker.example'), false);
  assert.ok(html.includes('id="btn-mode-direct" aria-pressed="true"'));

  assert.throws(
    () =>
      renderLiveViewHtml({
        nonce: 'short',
        webBaseUrl: 'https://app.lusor.ai',
        initialState: {
          deviceId: 'dev-1',
          deviceName: 'Phone',
          category: 'own_phone',
          categoryLabel: 'Own Android',
          platform: 'android',
          status: 'ready',
          statusLabel: 'Ready',
          mode: 'direct',
          liveViewUrl: null,
          screenshotSrc: null,
          screenWidth: null,
          screenHeight: null,
          sessionId: null,
        },
      }),
    /nonce/,
  );
});

test('escapeHtml, serializeInlineJson, and parseWebviewMessage enforce strict boundaries', () => {
  assert.equal(escapeHtml(`<&>"'`), '&lt;&amp;&gt;&quot;&#39;');
  assert.equal(serializeInlineJson({ x: '</script>&' }), '{"x":"\\u003c/script\\u003e\\u0026"}');

  assert.deepEqual(parseWebviewMessage({ type: 'tap', x: 100.4, y: 200.6 }), {
    type: 'tap',
    x: 100,
    y: 201,
  });
  assert.deepEqual(
    parseWebviewMessage({
      type: 'swipe',
      startX: 10,
      startY: 20,
      endX: 30,
      endY: 40,
      durationMs: 250,
    }),
    { type: 'swipe', startX: 10, startY: 20, endX: 30, endY: 40, durationMs: 250 },
  );
  assert.deepEqual(parseWebviewMessage({ type: 'type', text: '123456', clear: true }), {
    type: 'type',
    text: '123456',
    clear: true,
  });
  assert.deepEqual(parseWebviewMessage({ type: 'key', key: 'Enter' }), {
    type: 'key',
    key: 'Enter',
  });
  assert.deepEqual(parseWebviewMessage({ type: 'back' }), { type: 'back' });

  assert.equal(parseWebviewMessage(null), null);
  assert.equal(parseWebviewMessage({ type: 'tap', x: -1, y: 10 }), null);
  assert.equal(parseWebviewMessage({ type: 'tap', x: Number.NaN, y: 10 }), null);
  assert.equal(parseWebviewMessage({ type: 'type', text: '' }), null);
  assert.equal(parseWebviewMessage({ type: 'key', key: 'PowerOff' }), null);
  assert.equal(parseWebviewMessage({ type: 'eval', code: 'alert(1)' }), null);
});

function createMockElement(id) {
  const attrs = new Map();
  const classes = new Set();
  const listeners = new Map();
  return {
    id,
    attrs,
    classes,
    listeners,
    style: {},
    textContent: '',
    value: '',
    type: 'text',
    checked: false,
    disabled: false,
    src: '',
    naturalWidth: 0,
    naturalHeight: 0,
    contentWindow: null,
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      toggle: (name, force) => {
        if (force === undefined) {
          if (classes.has(name)) classes.delete(name);
          else classes.add(name);
        } else if (force) {
          classes.add(name);
        } else {
          classes.delete(name);
        }
      },
      contains: (name) => classes.has(name),
    },
    setAttribute(name, value) {
      attrs.set(name, String(value));
      if (name === 'src') this.src = String(value);
    },
    getAttribute(name) {
      return attrs.has(name) ? attrs.get(name) : null;
    },
    removeAttribute(name) {
      attrs.delete(name);
      if (name === 'src') this.src = '';
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(type, ev = {}) {
      for (const fn of listeners.get(type) ?? []) {
        fn(ev);
      }
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 320, height: 640 }),
  };
}

test('webview message listener rejects nested child-iframe and foreign-origin events while accepting host messages', () => {
  const html = renderLiveViewHtml({
    nonce: NONCE,
    webBaseUrl: 'https://app.lusor.ai',
    initialState: {
      deviceId: 'dev-1',
      deviceName: 'iPhone 16',
      category: 'cloud_iphone',
      categoryLabel: 'Cloud iPhone',
      platform: 'ios',
      status: 'ready',
      statusLabel: 'Ready',
      mode: 'direct',
      liveViewUrl: null,
      screenshotSrc: null,
      screenWidth: 1179,
      screenHeight: 2556,
      sessionId: null,
    },
  });

  const scriptMatch = html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'expected nonce-gated script tag');

  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, createMockElement(id));
    return elements.get(id);
  };

  const childIframeWindow = { kind: 'nested-live-iframe' };
  const outerShellWindow = { kind: 'vscode-outer-shell' };
  const otherFrameWindow = { kind: 'grandchild-frame' };
  getEl('live-iframe').contentWindow = childIframeWindow;

  const messageListeners = [];
  const postedToHost = [];
  const win = {
    origin: 'vscode-webview://test-host-origin',
    frames: [childIframeWindow],
    addEventListener(type, fn) {
      if (type === 'message') messageListeners.push(fn);
    },
  };
  win.parent = win;
  win.top = win;

  const sandbox = {
    window: win,
    document: { getElementById: getEl },
    acquireVsCodeApi: () => ({
      postMessage: (msg) => postedToHost.push(msg),
    }),
    setTimeout,
    clearTimeout,
    Date,
    Math,
  };

  vm.runInNewContext(scriptMatch[1], sandbox, { filename: 'live-view-webview.js' });
  assert.equal(messageListeners.length, 1);
  const dispatchMessage = (event) => {
    for (const fn of messageListeners) fn(event);
  };

  dispatchMessage({
    source: childIframeWindow,
    origin: 'https://app.lusor.ai',
    data: { type: 'status', status: 'error', statusLabel: 'Spoofed', busyText: 'Spoofed', sessionId: 'evil' },
  });
  dispatchMessage({
    source: childIframeWindow,
    origin: 'https://app.lusor.ai',
    data: { type: 'screenshot', src: 'https://attacker.example/spoof.png', width: 100, height: 100, sessionId: 'evil' },
  });
  dispatchMessage({
    source: childIframeWindow,
    origin: 'https://app.lusor.ai',
    data: { type: 'liveView', url: LIVE_URL, sessionId: 'evil', switchToStream: true },
  });
  dispatchMessage({
    source: childIframeWindow,
    origin: 'https://app.lusor.ai',
    data: { type: 'error', message: 'Spoofed error' },
  });
  dispatchMessage({
    source: childIframeWindow,
    origin: 'https://app.lusor.ai',
    data: { type: 'state', status: 'spoofed' },
  });

  dispatchMessage({
    source: childIframeWindow,
    origin: 'vscode-webview://test-host-origin',
    data: { type: 'error', message: 'Same-origin child spoof' },
  });

  dispatchMessage({
    source: null,
    origin: 'https://app.lusor.ai',
    data: { type: 'error', message: 'Detached foreign spoof' },
  });
  dispatchMessage({
    source: otherFrameWindow,
    origin: 'null',
    data: { type: 'error', message: 'Opaque origin spoof' },
  });
  dispatchMessage({
    source: null,
    origin: '',
    data: { type: 'error', message: 'Empty origin spoof' },
  });

  assert.equal(getEl('status-text').textContent, '');
  assert.equal(getEl('screen-img').src, '');
  assert.equal(getEl('live-iframe').getAttribute('src'), null);
  assert.equal(getEl('error-banner').classList.contains('visible'), false);
  assert.equal(getEl('btn-stop').disabled, true);

  dispatchMessage({
    source: outerShellWindow,
    origin: 'vscode-webview://test-host-origin',
    data: { type: 'status', status: 'busy', statusLabel: 'Running', busyText: 'Capturing…', sessionId: 'sess-real' },
  });
  assert.equal(getEl('status-pill').getAttribute('data-status'), 'busy');
  assert.equal(getEl('status-text').textContent, 'Running');
  assert.equal(getEl('busy-chip').textContent, 'Capturing…');
  assert.equal(getEl('btn-stop').disabled, false);

  dispatchMessage({
    source: outerShellWindow,
    origin: 'vscode-webview://test-host-origin',
    data: { type: 'liveView', url: LIVE_URL, sessionId: 'sess-real', switchToStream: true },
  });
  assert.equal(getEl('live-iframe').getAttribute('src'), LIVE_URL);
  assert.equal(getEl('btn-mode-stream').getAttribute('aria-pressed'), 'true');

  dispatchMessage({
    source: win,
    origin: 'vscode-webview://test-host-origin',
    data: { type: 'error', message: 'Real host error' },
  });
  assert.equal(getEl('error-banner').classList.contains('visible'), true);
  assert.equal(getEl('error-text').textContent, 'Real host error');
});

test('webview blocks pointer taps/swipes and disables control buttons while busy while keeping Stop enabled', () => {
  const html = renderLiveViewHtml({
    nonce: NONCE,
    webBaseUrl: 'https://app.lusor.ai',
    initialState: {
      deviceId: 'dev-1',
      deviceName: 'Pixel 9',
      category: 'cloud_android',
      categoryLabel: 'Cloud Android',
      platform: 'android',
      status: 'ready',
      statusLabel: 'Ready',
      mode: 'direct',
      liveViewUrl: null,
      screenshotSrc: 'data:image/png;base64,iVBORw0KGgo=',
      screenWidth: 1080,
      screenHeight: 2340,
      sessionId: 'sess-1',
    },
  });

  const scriptMatch = html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch);

  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, createMockElement(id));
    return elements.get(id);
  };

  const messageListeners = [];
  const posted = [];
  const win = {
    origin: 'vscode-webview://test-host-origin',
    frames: [],
    addEventListener(type, fn) {
      if (type === 'message') messageListeners.push(fn);
    },
  };
  win.parent = win;
  win.top = win;

  vm.runInNewContext(
    scriptMatch[1],
    {
      window: win,
      document: { getElementById: getEl },
      acquireVsCodeApi: () => ({
        postMessage: (msg) => posted.push(msg),
      }),
      setTimeout,
      clearTimeout,
      Date,
      Math,
    },
    { filename: 'live-view-webview.js' },
  );

  posted.length = 0;
  for (const fn of messageListeners) {
    fn({
      source: win,
      origin: 'vscode-webview://test-host-origin',
      data: {
        type: 'status',
        status: 'busy',
        statusLabel: 'Running',
        busyText: 'Tapping…',
        sessionId: 'sess-1',
      },
    });
  }

  for (const id of [
    'btn-refresh',
    'btn-start-stream',
    'btn-send-text',
    'type-input',
    'btn-back',
    'btn-home',
    'btn-recent',
    'btn-key-enter',
    'btn-key-backspace',
    'btn-key-search',
  ]) {
    assert.equal(getEl(id).disabled, true, `${id} should be disabled while busy`);
  }
  assert.equal(getEl('btn-stop').disabled, false, 'Stop button must remain enabled while busy');

  getEl('stage-direct').dispatchEvent('pointerdown', { button: 0, clientX: 160, clientY: 320, pointerId: 1 });
  getEl('stage-direct').dispatchEvent('pointerup', { button: 0, clientX: 160, clientY: 320, pointerId: 1 });
  getEl('stage-direct').dispatchEvent('pointerdown', { button: 0, clientX: 160, clientY: 500, pointerId: 2 });
  getEl('stage-direct').dispatchEvent('pointerup', { button: 0, clientX: 160, clientY: 120, pointerId: 2 });
  getEl('type-input').value = 'hello';
  getEl('btn-send-text').dispatchEvent('click');
  getEl('btn-back').dispatchEvent('click');
  assert.deepEqual(posted, [], 'no input messages should be sent while busy');

  getEl('btn-stop').dispatchEvent('click');
  assert.deepEqual(JSON.parse(JSON.stringify(posted)), [{ type: 'stopSession' }]);

  posted.length = 0;
  for (const fn of messageListeners) {
    fn({
      source: win,
      origin: 'vscode-webview://test-host-origin',
      data: {
        type: 'status',
        status: 'ready',
        statusLabel: 'Ready',
        busyText: null,
        sessionId: 'sess-1',
      },
    });
  }
  assert.equal(getEl('btn-back').disabled, false);
  getEl('stage-direct').dispatchEvent('pointerdown', { button: 0, clientX: 160, clientY: 320, pointerId: 3 });
  getEl('stage-direct').dispatchEvent('pointerup', { button: 0, clientX: 160, clientY: 320, pointerId: 3 });
  assert.equal(posted.length, 1);
  assert.equal(posted[0].type, 'tap');
});

test('webview switches directly to Live Stream when initial ready receives liveView(switchToStream: true) first', () => {
  const html = renderLiveViewHtml({
    nonce: NONCE,
    webBaseUrl: 'https://app.lusor.ai',
    initialState: {
      deviceId: 'dev-1',
      deviceName: 'Cloud Pixel',
      category: 'cloud_android',
      categoryLabel: 'Cloud Android',
      platform: 'android',
      status: 'busy',
      statusLabel: 'Busy',
      mode: 'direct',
      liveViewUrl: null,
      screenshotSrc: null,
      screenWidth: null,
      screenHeight: null,
      sessionId: null,
    },
  });

  const scriptMatch = html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch);

  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, createMockElement(id));
    return elements.get(id);
  };

  const messageListeners = [];
  const posted = [];
  const win = {
    origin: 'vscode-webview://test-host-origin',
    frames: [],
    addEventListener(type, fn) {
      if (type === 'message') messageListeners.push(fn);
    },
  };
  win.parent = win;
  win.top = win;

  vm.runInNewContext(
    scriptMatch[1],
    {
      window: win,
      document: { getElementById: getEl },
      acquireVsCodeApi: () => ({
        postMessage: (msg) => posted.push(msg),
      }),
      setTimeout,
      clearTimeout,
      Date,
      Math,
    },
    { filename: 'live-view-webview.js' },
  );

  assert.deepEqual(JSON.parse(JSON.stringify(posted)), [{ type: 'ready' }]);

  const send = (data) => {
    for (const fn of messageListeners) {
      fn({ source: win, origin: 'vscode-webview://test-host-origin', data });
    }
  };

  send({
    type: 'status',
    status: 'busy',
    statusLabel: 'Connecting',
    busyText: 'Checking active run…',
    sessionId: null,
  });
  send({
    type: 'liveView',
    url: LIVE_URL,
    sessionId: null,
    switchToStream: true,
  });
  send({
    type: 'status',
    status: 'ready',
    statusLabel: 'Streaming',
    busyText: null,
    sessionId: null,
  });

  assert.equal(getEl('live-iframe').getAttribute('src'), LIVE_URL);
  assert.equal(getEl('live-iframe').style.display, 'block');
  assert.equal(getEl('stream-fallback').classList.contains('visible'), false);
  assert.equal(getEl('stage-stream').classList.contains('active'), true);
  assert.equal(getEl('stage-direct').classList.contains('active'), false);
  assert.equal(getEl('btn-mode-stream').getAttribute('aria-pressed'), 'true');
  assert.equal(getEl('btn-mode-direct').getAttribute('aria-pressed'), 'false');
  assert.equal(getEl('btn-open-external').disabled, false);
  assert.equal(getEl('btn-stop').disabled, true);
  assert.equal(getEl('btn-refresh').disabled, false);
  assert.equal(getEl('busy-chip').classList.contains('visible'), false);
  assert.equal(getEl('error-banner').classList.contains('visible'), false);
});
