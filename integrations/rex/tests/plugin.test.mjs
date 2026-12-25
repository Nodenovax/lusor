import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  LusorRefusal,
  PRODUCTION_API,
  readSecureEnvJsonFile,
  resolveCredentialBundle,
  resolveEnvOrPersistentCredentials,
} from "../bridge/lusor.mjs";
import { discoverAll } from "../bridge/phones.mjs";
import {
  CREATOR_NAME,
  FLAVOR_NAME,
  MAX_OUT_CHUNK,
  MAX_TERMINAL_BACKLOG,
  PLUGIN_VERSION,
  buildCreatorSpec,
  createPluginHost,
  createTerminalFrameParser,
  encodeDataStreamHeader,
  encodeTerminalDataFrames,
  encodeTerminalFrame,
  parsePluginArgs,
  parsePluginPipes,
  parseResizePayload,
} from "../bridge/plugin.mjs";
import { decoderArgs } from "../bridge/stream.mjs";
import {
  DISABLE_MOUSE,
  DISABLE_PASTE,
  ENABLE_MOUSE,
  ENABLE_PASTE,
  ENTER_ALT_SCREEN,
  HIDE_CURSOR,
  KITTY_DELETE,
  LEAVE_ALT_SCREEN,
  SHOW_CURSOR,
  SYNC_BEGIN,
  SYNC_END,
  TOOLBAR_BUTTONS,
  TerminalPhoneUI,
  computeImageLayout,
  computeToolbarLayout,
  encodeKittyPng,
  renderPickerBody,
  renderToolbarLine,
} from "../bridge/terminal-ui.mjs";

const REX_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function makePngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tag = Buffer.from(type, "latin1");
  const crc = Buffer.alloc(4);
  return Buffer.concat([len, tag, data, crc]);
}

function makePng(width, height, extraPayloadBytes = 0) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const parts = [sig, makePngChunk("IHDR", ihdr)];
  if (extraPayloadBytes > 0) {
    parts.push(makePngChunk("IDAT", Buffer.alloc(extraPayloadBytes, 0x5a)));
  }
  parts.push(makePngChunk("IEND", Buffer.alloc(0)));
  return Buffer.concat(parts);
}

function mkTmpDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("stream.mjs decoderArgs supports default MJPEG and preferPng PNG decoding", () => {
  const jpegArgs = decoderArgs(false);
  const pngArgs = decoderArgs(true);
  assert.ok(jpegArgs.includes("mjpeg"));
  assert.ok(!jpegArgs.includes("png"));
  assert.ok(pngArgs.includes("png"));
  assert.ok(!pngArgs.includes("mjpeg"));
});

test("terminal-ui computeImageLayout centers aspect-fit phone below toolbar", () => {
  const layout = computeImageLayout({
    columns: 100,
    rows: 30,
    cellWidth: 8,
    cellHeight: 16,
    imageWidth: 1080,
    imageHeight: 2400,
  });
  assert.equal(layout.startRow, 2);
  assert.equal(layout.imgRows, 29);
  assert.ok(layout.imgCols > 10 && layout.imgCols < 100);
  assert.equal(layout.startCol, Math.floor((100 - layout.imgCols) / 2) + 1);
  assert.equal(layout.pxWidth, layout.imgCols * 8);
  assert.equal(layout.pxHeight, layout.imgRows * 16);

  const wide = computeImageLayout({
    columns: 40,
    rows: 40,
    cellWidth: 8,
    cellHeight: 16,
    imageWidth: 2400,
    imageHeight: 1080,
  });
  assert.equal(wide.imgCols, 40);
  assert.equal(wide.startCol, 1);
  assert.ok(wide.startRow > 2);
});

test("terminal-ui encodeKittyPng chunks payloads at 4096 base64 chars", () => {
  const smallPng = makePng(100, 200, 64);
  const smallOut = encodeKittyPng(smallPng, { startCol: 5, startRow: 2, imgCols: 20, imgRows: 10 });
  assert.ok(smallOut.startsWith("\x1b[2;5H\x1b_Ga=T,f=100,i=1,p=1,c=20,r=10,q=2,m=0;"));
  assert.ok(smallOut.endsWith("\x1b\\"));

  const bigPng = makePng(1080, 2400, 9000);
  const bigOut = encodeKittyPng(bigPng, { startCol: 10, startRow: 2, imgCols: 30, imgRows: 20 });
  assert.ok(bigOut.includes("\x1b_Ga=T,f=100,i=1,p=1,c=30,r=20,q=2,m=1;"));
  assert.ok(bigOut.includes("\x1b_Gm=1;"));
  assert.ok(bigOut.includes("\x1b_Gm=0;"));
});

test("TerminalPhoneUI handles Kitty rendering, SGR pixel & cell mouse, gestures, keyboard, paste, and ACK filtering", () => {
  const writes = [];
  const actions = [];
  const toolbar = [];
  let clock = 1_000;

  const ui = new TerminalPhoneUI({
    write: (s) => writes.push(s),
    onAction: (a) => actions.push(a),
    onToolbar: (id) => toolbar.push(id),
    now: () => clock,
    escTimeoutMs: 0,
  });

  ui.setMeta({ title: "Pixel 8", status: "connecting", message: "Connecting..." });
  ui.open({ columns: 100, rows: 30, cell_width: 8, cell_height: 16 });
  const initOut = writes.join("");
  assert.ok(initOut.includes(ENTER_ALT_SCREEN));
  assert.ok(initOut.includes(HIDE_CURSOR));
  assert.ok(initOut.includes(ENABLE_MOUSE));
  assert.ok(initOut.includes(ENABLE_PASTE));
  assert.ok(initOut.includes("[Back] [Home] [Recents] [Shot] [Reload] [Phones]"));
  assert.ok(initOut.includes(SYNC_BEGIN));
  assert.ok(initOut.includes(SYNC_END));
  assert.ok(initOut.endsWith(`\x1b[1;1H${HIDE_CURSOR}${SYNC_END}`));

  writes.length = 0;
  const png = makePng(1080, 2400, 128);
  assert.equal(ui.pushFrame(png), true);
  assert.ok(writes.join("").includes("a=T,f=100,i=1,p=1"));
  assert.ok(ui.layout);

  const reloadBtn = TOOLBAR_BUTTONS.find((b) => b.id === "reload");
  const reloadPxX = (reloadBtn.colStart - 1) * 8 + 4;
  ui.feedInput(`\x1b[<0;${reloadPxX};8M\x1b[<0;${reloadPxX};8m`);
  assert.deepEqual(toolbar, ["reload"]);

  const centerX = Math.round(ui.layout.x0 + ui.layout.pxWidth / 2) + 1;
  const centerY = Math.round(ui.layout.y0 + ui.layout.pxHeight / 2) + 1;
  clock = 2_000;
  ui.feedInput(`\x1b[<0;${centerX};${centerY}M`);
  clock = 2_120;
  ui.feedInput(`\x1b[<0;${centerX};${centerY}m`);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].type, "tap");
  assert.equal(actions[0].longPress, false);
  assert.ok(Math.abs(actions[0].x - 0.5) < 0.05);
  assert.ok(Math.abs(actions[0].y - 0.5) < 0.05);

  clock = 3_000;
  ui.feedInput(`\x1b[<0;${centerX};${centerY}M`);
  clock = 3_650;
  ui.feedInput(`\x1b[<0;${centerX};${centerY}m`);
  assert.equal(actions.length, 2);
  assert.equal(actions[1].type, "tap");
  assert.equal(actions[1].longPress, true);

  clock = 4_000;
  ui.feedInput(`\x1b[<0;${centerX};${centerY + 80}M`);
  clock = 4_150;
  ui.feedInput(`\x1b[<32;${centerX};${centerY}M`);
  clock = 4_300;
  ui.feedInput(`\x1b[<0;${centerX};${centerY - 80}m`);
  assert.equal(actions.length, 3);
  assert.equal(actions[2].type, "swipe");
  assert.ok(actions[2].startY > actions[2].endY);
  assert.equal(actions[2].durationMs, 300);

  ui.feedInput(`\x1b[<65;${centerX};${centerY}M`);
  assert.equal(actions.length, 4);
  assert.equal(actions[3].type, "swipe");
  assert.ok(actions[3].endY < actions[3].startY);

  ui.feedInput("\x1b_Gi=1;OK\x1b\\");
  ui.feedInput("\x1b_Gi=1,p=1;ENOENT:missing\x1b\\");
  assert.equal(actions.length, 4);

  ui.feedInput("hi\r\x7f\t\x1b[A\x1b[B\x1b[C\x1b[D");
  ui.feedInput("\x1b[200~hello ");
  ui.feedInput("world\x1b[201~");
  ui.feedInput("\x1b");
  assert.deepEqual(actions.slice(4), [
    { type: "type", text: "hi" },
    { type: "key", key: "Enter" },
    { type: "key", key: "Backspace" },
    { type: "key", key: "Tab" },
    { type: "key", key: "ArrowUp" },
    { type: "key", key: "ArrowDown" },
    { type: "key", key: "ArrowRight" },
    { type: "key", key: "ArrowLeft" },
    { type: "type", text: "hello world" },
    { type: "key", key: "Escape" },
  ]);

  ui.resize({ columns: 80, rows: 24, cell_width: 0, cell_height: 0 });
  const backBtn = TOOLBAR_BUTTONS.find((b) => b.id === "back");
  ui.feedInput(`\x1b[<0;${backBtn.colStart};1M\x1b[<0;${backBtn.colStart};1m`);
  assert.deepEqual(toolbar, ["reload", "back"]);

  const cellMidCol = ui.layout.startCol + Math.floor(ui.layout.imgCols / 2);
  const cellMidRow = ui.layout.startRow + Math.floor(ui.layout.imgRows / 2);
  const beforeCell = actions.length;
  ui.feedInput(`\x1b[<0;${cellMidCol};${cellMidRow}M\x1b[<0;${cellMidCol};${cellMidRow}m`);
  assert.equal(actions.length, beforeCell + 1);
  assert.equal(actions[beforeCell].type, "tap");

  writes.length = 0;
  ui.setWatched(false);
  ui.pushFrame(makePng(1080, 2400, 64));
  assert.equal(writes.length, 0);
  ui.setWatched(true);
  assert.ok(writes.join("").includes("a=T,f=100"));

  writes.length = 0;
  assert.equal(ui.pushFrame(Buffer.from([0xff, 0xd8, 0xff, 0xd9])), false);
  assert.ok(writes.join("").includes(KITTY_DELETE));
  assert.ok(writes.join("").includes("Non-PNG frame"));

  writes.length = 0;
  ui.close();
  const closeOut = writes.join("");
  assert.ok(closeOut.includes(KITTY_DELETE));
  assert.ok(closeOut.includes(DISABLE_PASTE));
  assert.ok(closeOut.includes(DISABLE_MOUSE));
  assert.ok(closeOut.includes(SHOW_CURSOR));
  assert.ok(closeOut.includes(LEAVE_ALT_SCREEN));

  const narrowBar = renderToolbarLine({ columns: 20, label: "Very Long Phone Name", statusText: "Live" });
  assert.ok(narrowBar.includes("[Back]"));
});

test("plugin.mjs binary framing helpers encode/parse TerminalFrame and chunk >256 KiB output", () => {
  const token = Buffer.alloc(16, 0xab).toString("base64url");
  const header = encodeDataStreamHeader(token);
  assert.equal(header.length, 17);
  assert.equal(header[0], 0x01);
  assert.deepEqual(header.subarray(1), Buffer.alloc(16, 0xab));
  assert.throws(() => encodeDataStreamHeader("short"));

  const bigPayload = Buffer.alloc(MAX_OUT_CHUNK * 2 + 123, 0x41);
  const frames = encodeTerminalDataFrames(bigPayload);
  assert.equal(frames.length, 3);

  const parsed = [];
  let errors = 0;
  const parse = createTerminalFrameParser(
    (type, payload) => parsed.push({ type, payload }),
    () => { errors++; },
  );
  const wire = Buffer.concat(frames);
  for (let i = 0; i < wire.length; i += 4093) {
    parse(wire.subarray(i, i + 4093));
  }
  assert.equal(errors, 0);
  assert.equal(parsed.length, 3);
  assert.deepEqual(Buffer.concat(parsed.map((f) => f.payload)), bigPayload);

  const resizeBuf = Buffer.alloc(16);
  resizeBuf.writeUInt32BE(120, 0);
  resizeBuf.writeUInt32BE(40, 4);
  resizeBuf.writeUInt32BE(9, 8);
  resizeBuf.writeUInt32BE(18, 12);
  assert.deepEqual(parseResizePayload(resizeBuf), { columns: 120, rows: 40, cellWidth: 9, cellHeight: 18 });

  assert.deepEqual(parsePluginPipes("3,4"), { readFd: 3, writeFd: 4 });
  assert.throws(() => parsePluginPipes("bad"));
});

test("plugin.mjs handles full Rex 1.1.0 lifecycle: hello/welcome, create, terminal.open, resize, watched, block.call, snapshot/restore, shutdown", async (t) => {
  const work = mkTmpDir(t, "rexphone-plugin-");
  const sockPath = path.join(work, "data.sock");
  const snapDir = path.join(work, "snap");
  const shotPath = path.join(work, "shot.png");
  const samplePng = makePng(720, 1600, 256);

  let serverConn = null;
  let receivedHeader = null;
  const terminalOutputs = [];
  const dataServer = net.createServer((socket) => {
    serverConn = socket;
    let headBuf = Buffer.alloc(0);
    const frameParser = createTerminalFrameParser((type, payload) => {
      if (type === 1) terminalOutputs.push(payload.toString("utf8"));
    });
    socket.on("data", (chunk) => {
      if (!receivedHeader) {
        headBuf = Buffer.concat([headBuf, chunk]);
        if (headBuf.length < 17) return;
        receivedHeader = Buffer.from(headBuf.subarray(0, 17));
        const rest = headBuf.subarray(17);
        if (rest.length) frameParser(rest);
        return;
      }
      frameParser(chunk);
    });
  });
  await new Promise((resolve) => dataServer.listen(sockPath, resolve));
  t.after(() => {
    serverConn?.destroy();
    return new Promise((resolve) => dataServer.close(resolve));
  });

  const dispatched = [];
  let producerCount = 0;
  let producerStoppedCount = 0;
  let lastPreferPng = null;

  class MockProducer {
    constructor(target, opts) {
      this.target = target;
      this.opts = opts;
      lastPreferPng = opts.preferPng;
      producerCount++;
    }
    start() {
      queueMicrotask(() => this.opts.onFrame(samplePng));
    }
    async stop() {
      producerStoppedCount++;
    }
    async tryEmulatorTap() {
      return "fallback";
    }
  }

  const fakePhone = {
    key: "adb:emulator-5554",
    route: "adb",
    platform: "android",
    link: "emulator",
    name: "Pixel Test",
    detail: "emulator-5554",
    ready: true,
    state: "Ready",
    serial: "emulator-5554",
    adb: "/usr/bin/adb",
  };

  const toPlugin = new PassThrough();
  const fromPlugin = new PassThrough();
  const replies = [];
  const waiters = [];
  let outBuf = "";
  fromPlugin.on("data", (chunk) => {
    outBuf += chunk.toString("utf8");
    for (;;) {
      const nl = outBuf.indexOf("\n");
      if (nl === -1) break;
      const line = outBuf.slice(0, nl).trim();
      outBuf = outBuf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      replies.push(msg);
      for (let i = waiters.length - 1; i >= 0; i--) {
        if (waiters[i].pred(msg)) {
          const w = waiters.splice(i, 1)[0];
          w.resolve(msg);
        }
      }
    }
  });

  const waitMsg = (pred) => {
    const existing = replies.find(pred);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timed out waiting for plugin message")), 3_000);
      waiters.push({
        pred,
        resolve: (m) => {
          clearTimeout(timer);
          resolve(m);
        },
      });
    });
  };
  const sendToPlugin = (obj) => toPlugin.write(`${JSON.stringify(obj)}\n`);

  let shutdownCalled = false;
  createPluginHost({
    readStream: toPlugin,
    writeStream: fromPlugin,
    onShutdown: () => { shutdownCalled = true; },
    deps: {
      discoverAll: async () => ({ phones: [fakePhone], adb: "/usr/bin/adb", wdaChecked: [], cloud: { status: "skipped" } }),
      probeWda: async () => null,
      FrameProducer: MockProducer,
      getScreenSize: async () => ({ width: 1080, height: 2400 }),
      dispatchLocal: async (phone, action, size) => {
        dispatched.push({ key: phone.key, action, size });
      },
    },
  });

  sendToPlugin({
    type: "hello",
    api_revision: 69,
    rex_version: "1.1.0-preview.4",
    name: "rexphone",
    state_dir: work,
    scratch_dir: work,
    host_id: "host-1",
    sessions_saved: true,
    data_endpoint: sockPath,
  });
  const welcome = await waitMsg((m) => m.type === "welcome");
  assert.equal(welcome.api_revision, 69);
  assert.equal(welcome.version, PLUGIN_VERSION);
  assert.equal(welcome.creators[0].name, CREATOR_NAME);
  assert.equal(welcome.creators[0].flavors[0].flavor, FLAVOR_NAME);
  assert.deepEqual(welcome.creators[0].flavors[0].ui, ["terminal"]);

  sendToPlugin({ type: "ping", id: 1 });
  const pong = await waitMsg((m) => m.type === "reply" && m.id === 1);
  assert.deepEqual(pong.result, {});

  sendToPlugin({ type: "block.event", block_id: "block:1", seq: 7, event: { type: "session_view_changed", payload: {} } });
  const ack = await waitMsg((m) => m.type === "ack" && m.block_id === "block:1" && m.seq === 7);
  assert.equal(ack.seq, 7);

  sendToPlugin({
    type: "block.create",
    id: 2,
    session_id: "session:1",
    block_id: "block:1",
    creator: CREATOR_NAME,
    flavor: FLAVOR_NAME,
    options: { device: "adb:emulator-5554", title: "Lab Pixel", local_only: true, reuse_key: "slot-1" },
  });
  const created = await waitMsg((m) => m.type === "reply" && m.id === 2);
  assert.equal(created.result.label, "Lab Pixel");

  await new Promise((r) => setTimeout(r, 30));
  assert.equal(lastPreferPng, true);

  const streamToken = Buffer.alloc(16, 0x3c).toString("base64url");
  sendToPlugin({
    type: "terminal.open",
    id: 3,
    block_id: "block:1",
    stream_id: "stream:1",
    token: streamToken,
    size: { columns: 90, rows: 28, cell_width: 8, cell_height: 16 },
    env: {},
  });
  const opened = await waitMsg((m) => m.type === "reply" && m.id === 3);
  assert.deepEqual(opened.result, {});

  await new Promise((r) => setTimeout(r, 50));
  assert.ok(serverConn);
  assert.equal(receivedHeader[0], 0x01);
  assert.deepEqual(receivedHeader.subarray(1), Buffer.alloc(16, 0x3c));
  const rendered = terminalOutputs.join("");
  assert.ok(rendered.includes(ENTER_ALT_SCREEN));
  assert.ok(rendered.includes("a=T,f=100"));

  const resizePayload = Buffer.alloc(16);
  resizePayload.writeUInt32BE(100, 0);
  resizePayload.writeUInt32BE(32, 4);
  resizePayload.writeUInt32BE(8, 8);
  resizePayload.writeUInt32BE(16, 12);
  serverConn.write(encodeTerminalFrame(2, resizePayload));
  serverConn.write(encodeTerminalFrame(4, Buffer.from([1, 2, 3])));
  serverConn.write(encodeTerminalFrame(3, Buffer.from([0x00])));
  await new Promise((r) => setTimeout(r, 40));
  assert.ok(producerStoppedCount >= 1);
  const countBeforeResume = producerCount;
  serverConn.write(encodeTerminalFrame(3, Buffer.from([0x01])));
  await new Promise((r) => setTimeout(r, 40));
  assert.ok(producerCount > countBeforeResume);

  sendToPlugin({ type: "block.call", id: 4, block_id: "block:1", method: "status", args: {} });
  const statusRep = await waitMsg((m) => m.type === "reply" && m.id === 4);
  assert.equal(statusRep.result.status, "live");
  assert.equal(statusRep.result.has_frame, true);
  assert.equal(statusRep.result.reuse_key, "slot-1");
  assert.equal(statusRep.result.terminal_size.columns, 100);

  sendToPlugin({ type: "block.call", id: 5, block_id: "block:1", method: "screenshot", args: { path: shotPath, base64: true } });
  const shotRep = await waitMsg((m) => m.type === "reply" && m.id === 5);
  assert.equal(shotRep.result.ok, true);
  assert.equal(shotRep.result.path, shotPath);
  assert.deepEqual(fs.readFileSync(shotPath), samplePng);
  assert.equal(shotRep.result.base64, samplePng.toString("base64"));

  const callSeq = [
    [6, "tap", { x: 0.5, y: 0.5 }],
    [7, "swipe", { start_x: 0.5, start_y: 0.8, end_x: 0.5, end_y: 0.2, duration_ms: 250 }],
    [8, "type", { text: "abc" }],
    [9, "key", { key: "Enter" }],
    [10, "back", {}],
    [11, "home", {}],
    [12, "recent", {}],
  ];
  for (const [id, method, args] of callSeq) {
    sendToPlugin({ type: "block.call", id, block_id: "block:1", method, args });
    const rep = await waitMsg((m) => m.type === "reply" && m.id === id);
    assert.equal(rep.result.ok, true);
  }
  assert.equal(dispatched.length, 7);
  assert.equal(dispatched[0].action.type, "tap");
  assert.equal(dispatched[1].action.type, "swipe");
  assert.equal(dispatched[2].action.type, "type");
  assert.equal(dispatched[3].action.key, "Enter");
  assert.equal(dispatched[4].action.key, "back");
  assert.equal(dispatched[5].action.key, "home");
  assert.equal(dispatched[6].action.key, "recent");

  sendToPlugin({ type: "block.snapshot", id: 13, block_id: "block:1", dir: snapDir });
  const snapRep = await waitMsg((m) => m.type === "reply" && m.id === 13);
  assert.deepEqual(snapRep.result, {});
  const statePath = path.join(snapDir, "state.json");
  assert.equal(fs.statSync(statePath).mode & 0o777, 0o600);
  const saved = JSON.parse(fs.readFileSync(statePath, "utf8"));
  assert.deepEqual(saved, {
    device: "adb:emulator-5554",
    wda_url: "",
    title: "Lab Pixel",
    local_only: true,
    reuse_key: "slot-1",
  });

  sendToPlugin({ type: "block.close", id: 14, block_id: "block:1" });
  await waitMsg((m) => m.type === "reply" && m.id === 14);

  sendToPlugin({
    type: "block.restore",
    id: 15,
    session_id: "session:1",
    block_id: "block:1",
    creator: CREATOR_NAME,
    flavor: FLAVOR_NAME,
    dir: snapDir,
  });
  const restRep = await waitMsg((m) => m.type === "reply" && m.id === 15);
  assert.equal(restRep.result.label, "Lab Pixel");

  sendToPlugin({ type: "shutdown" });
  await waitMsg((m) => m.type === "bye");
  assert.equal(shutdownCalled, true);
});

test("install.sh --native-only and Linux install/uninstall work without Swift and verify ownership", (t) => {
  const work = mkTmpDir(t, "rexphone-native-install-");
  const realWork = fs.realpathSync(work);
  const stubBin = path.join(realWork, "stub-bin");
  fs.mkdirSync(stubBin, { recursive: true });
  fs.writeFileSync(path.join(stubBin, "uname"), "#!/bin/sh\necho Linux\n", { mode: 0o755 });
  fs.writeFileSync(path.join(stubBin, "adb"), "#!/bin/sh\nprintf 'List of devices attached\\n'\nexit 0\n", { mode: 0o755 });
  fs.writeFileSync(
    path.join(stubBin, "rex"),
    `#!/bin/sh
case "$1" in
  version) echo "rex 1.1.0-preview.4" ;;
  block)
    if [ "$2" = "types" ]; then
      echo '{"creators":[{"name":"ai.lusor","flavors":[{"name":"phone","flavor":"ai.lusor.phone","ui":["terminal"]}]}]}'
    else
      echo '{"blocks":[]}'
    fi
    ;;
  ls) echo '{"sessions":[]}' ;;
  *) exit 0 ;;
esac
`,
    { mode: 0o755 },
  );

  const prefix = path.join(realWork, "local");
  const skilldir = path.join(realWork, "skills");
  const homeDir = path.join(realWork, "rexphone-home");
  const configFile = path.join(realWork, "rex-cfg/init.lua");
  const env = {
    ...process.env,
    PATH: `${stubBin}${path.delimiter}${process.env.PATH ?? ""}`,
    PREFIX: prefix,
    SKILLDIR: skilldir,
    REXPHONE_HOME: homeDir,
    REX_CONFIG: configFile,
    REX_BIN_DIR: "",
    REX_BIN: path.join(stubBin, "rex"),
  };
  delete env.ANDROID_HOME;
  delete env.ANDROID_SDK_ROOT;

  const inst = spawnSync("bash", [path.join(REX_ROOT, "install.sh")], {
    cwd: REX_ROOT,
    encoding: "utf8",
    env,
    timeout: 10_000,
  });
  assert.equal(inst.status, 0, inst.stderr);
  assert.ok(fs.existsSync(path.join(prefix, "share/rexphone/bridge/plugin.mjs")));
  assert.ok(fs.existsSync(path.join(prefix, "share/rexphone/bridge/terminal-ui.mjs")));
  assert.equal(
    fs.readlinkSync(path.join(prefix, "bin/rexphone")),
    path.join(prefix, "share/rexphone/bin/rexphone"),
  );
  assert.equal(
    fs.readlinkSync(path.join(prefix, "bin/rexphone-plugin")),
    path.join(prefix, "share/rexphone/bin/rexphone-plugin"),
  );
  assert.equal(
    fs.readlinkSync(path.join(skilldir, "rexphone")),
    path.join(prefix, "share/rexphone/skills/rexphone"),
  );
  const luaInit = fs.readFileSync(path.join(realWork, "rex-cfg/rexphone/init.lua"), "utf8");
  assert.ok(luaInit.includes(`local PLUGIN_BIN = "${path.join(prefix, "share/rexphone/bin/rexphone-plugin")}"`));
  assert.ok(luaInit.includes(`local REXPHONE_HOME = "${homeDir}"`));
  assert.ok(luaInit.includes("rex.plugin{"));
  assert.ok(luaInit.includes('"--home"'));

  const doc = spawnSync(path.join(prefix, "bin/rexphone"), ["doctor", "--json"], {
    encoding: "utf8",
    env: { ...env, PATH: `${path.join(prefix, "bin")}${path.delimiter}${env.PATH}` },
    timeout: 10_000,
  });
  assert.equal(doc.status, 0, doc.stdout + doc.stderr);
  const docJson = JSON.parse(doc.stdout);
  assert.equal(docJson.ok, true);

  const pluginLink = path.join(prefix, "bin/rexphone-plugin");
  const origTarget = fs.readlinkSync(pluginLink);
  fs.unlinkSync(pluginLink);
  fs.writeFileSync(pluginLink, "#!/bin/sh\necho foreign\n", { mode: 0o755 });
  const badUninst = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    cwd: REX_ROOT,
    encoding: "utf8",
    env,
    timeout: 10_000,
  });
  assert.notEqual(badUninst.status, 0);
  assert.match(badUninst.stderr, /unverified PREFIX/i);
  fs.unlinkSync(pluginLink);
  fs.symlinkSync(origTarget, pluginLink);

  const uninst = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    cwd: REX_ROOT,
    encoding: "utf8",
    env,
    timeout: 10_000,
  });
  assert.equal(uninst.status, 0, uninst.stderr);
  assert.equal(fs.existsSync(path.join(prefix, "share/rexphone")), false);
  assert.equal(fs.existsSync(path.join(prefix, "bin/rexphone")), false);
  assert.equal(fs.existsSync(path.join(prefix, "bin/rexphone-plugin")), false);
  assert.throws(() => fs.lstatSync(path.join(skilldir, "rexphone")));
});

test("bin/rexphone routes --mode=block/auto/overlay and rejects --url with --mode=block", (t) => {
  const work = mkTmpDir(t, "rexphone-cli-mode-");
  const stubRex = path.join(work, "rex");
  const callsLog = path.join(work, "rex-calls.log");
  fs.writeFileSync(
    stubRex,
    `#!/bin/bash
printf '%s\\n' "$*" >> ${JSON.stringify(callsLog)}
case "$1" in
  block)
    case "$2" in
      types)
        echo '{"creators":[{"name":"ai.lusor","flavors":[{"name":"phone","flavor":"ai.lusor.phone","ui":["terminal"]}]}]}'
        ;;
      new)
        echo '{"block_ids":["block:native-1"]}'
        ;;
      ls)
        echo '{"blocks":[{"block_id":"block:native-1","label":"Phone","flavor":"ai.lusor.phone"}]}'
        ;;
      call)
        if [[ "$*" == *"screenshot"* ]]; then
          echo '{"ok":true,"path":"/tmp/mock-shot.png","bytes":100}'
        else
          echo '{"block_id":"block:native-1","status":"waiting","title":"Phone","reuse_key":"slot-a"}'
        fi
        ;;
      focus|close)
        echo '{}'
        ;;
    esac
    ;;
  ls)
    echo '{"sessions":[{"session_id":"session:1","label":"main"}]}'
    ;;
  *)
    echo '{}'
    ;;
esac
`,
    { mode: 0o755 },
  );

  const stubBin = path.join(work, "stub-bin");
  fs.mkdirSync(stubBin, { recursive: true });
  fs.writeFileSync(path.join(stubBin, "adb"), "#!/bin/sh\nprintf 'List of devices attached\\n'\nexit 0\n", { mode: 0o755 });

  const cli = path.join(REX_ROOT, "bin/rexphone");
  const env = {
    ...process.env,
    PATH: `${stubBin}${path.delimiter}${process.env.PATH ?? ""}`,
    REXPHONE_HOME: path.join(work, "home"),
    REX_BIN_DIR: "",
    REX_BIN: stubRex,
    REX_BLOCK: "block:anchor",
  };
  delete env.ANDROID_HOME;
  delete env.ANDROID_SDK_ROOT;

  const badUrl = spawnSync("bash", [cli, "open", "--mode=block", "--url", "https://app.lusor.ai/live/1"], {
    encoding: "utf8",
    env,
    timeout: 10_000,
  });
  assert.notEqual(badUrl.status, 0);
  assert.match(badUrl.stderr, /overlay mode/i);

  const opened = spawnSync("bash", [cli, "open", "--local-only", "--reuse=slot-b", "--focus=false", "--json"], {
    encoding: "utf8",
    env,
    timeout: 10_000,
  });
  assert.equal(opened.status, 0, opened.stderr);
  const openedJson = JSON.parse(opened.stdout);
  assert.equal(openedJson.blockId, "block:native-1");
  assert.equal(openedJson.mode, "block");

  const listed = spawnSync("bash", [cli, "ls", "--json"], { encoding: "utf8", env, timeout: 10_000 });
  assert.equal(listed.status, 0, listed.stderr);
  const listedJson = JSON.parse(listed.stdout);
  assert.equal(listedJson.panes.length, 1);
  assert.equal(listedJson.panes[0].blockId, "block:native-1");

  const shot = spawnSync("bash", [cli, "screenshot", "-b", "native-1", "--json"], { encoding: "utf8", env, timeout: 10_000 });
  assert.equal(shot.status, 0, shot.stderr);
  assert.equal(JSON.parse(shot.stdout).path, "/tmp/mock-shot.png");

  const focused = spawnSync("bash", [cli, "focus", "-b", "native-1", "--json"], { encoding: "utf8", env, timeout: 10_000 });
  assert.equal(focused.status, 0, focused.stderr);
  const closed = spawnSync("bash", [cli, "close", "-b", "native-1", "--json"], { encoding: "utf8", env, timeout: 10_000 });
  assert.equal(closed.status, 0, closed.stderr);
  assert.equal(JSON.parse(closed.stdout).closed, "block:native-1");
});

function createPluginHarness(t, deps = {}, extra = {}) {
  const work = mkTmpDir(t, "rexphone-harness-");
  const toPlugin = new PassThrough();
  const fromPlugin = new PassThrough();
  const replies = [];
  const waiters = [];
  let outBuf = "";
  fromPlugin.on("data", (chunk) => {
    outBuf += chunk.toString("utf8");
    for (;;) {
      const nl = outBuf.indexOf("\n");
      if (nl === -1) break;
      const line = outBuf.slice(0, nl).trim();
      outBuf = outBuf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      replies.push(msg);
      for (let i = waiters.length - 1; i >= 0; i--) {
        if (waiters[i].pred(msg)) {
          const w = waiters.splice(i, 1)[0];
          w.resolve(msg);
        }
      }
    }
  });
  const waitMsg = (pred, timeoutMs = 3_000) => {
    const existing = replies.find(pred);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timed out waiting for plugin message")), timeoutMs);
      waiters.push({
        pred,
        resolve: (m) => {
          clearTimeout(timer);
          resolve(m);
        },
      });
    });
  };
  const send = (obj) => toPlugin.write(`${JSON.stringify(obj)}\n`);
  const resolvedDeps = {
    ...deps,
    discoverAll: deps.discoverAll ?? ((opts) => discoverAll({ ...opts, adbPath: null })),
  };
  const host = createPluginHost({
    readStream: toPlugin,
    writeStream: fromPlugin,
    deps: resolvedDeps,
    rexphoneHome: extra.rexphoneHome ?? path.join(work, "rexphone-home"),
  });
  t.after(() => host.closeAll());
  return { work, toPlugin, fromPlugin, send, waitMsg, host, replies };
}

test("plugin.mjs switch_device rejects queued phone A actions and never dispatches them to phone B", async (t) => {
  const phoneA = {
    key: "adb:phone-a",
    route: "adb",
    platform: "android",
    link: "usb",
    name: "Phone A",
    detail: "phone-a",
    ready: true,
    state: "Ready",
    serial: "phone-a",
    adb: "/usr/bin/adb",
  };
  const phoneB = {
    key: "adb:phone-b",
    route: "adb",
    platform: "android",
    link: "usb",
    name: "Phone B",
    detail: "phone-b",
    ready: true,
    state: "Ready",
    serial: "phone-b",
    adb: "/usr/bin/adb",
  };

  class IdleProducer {
    start() {}
    async stop() {}
    async tryEmulatorTap() { return "fallback"; }
  }

  let releaseFirstDispatch = null;
  let firstDispatchStarted = null;
  const firstDispatchReady = new Promise((r) => { firstDispatchStarted = r; });
  const dispatched = [];

  const { work, send, waitMsg } = createPluginHarness(t, {
    discoverAll: async () => ({ phones: [phoneA, phoneB], adb: "/usr/bin/adb", wdaChecked: [], cloud: { status: "skipped" } }),
    probeWda: async () => null,
    FrameProducer: IdleProducer,
    getScreenSize: async () => ({ width: 1080, height: 2400 }),
    dispatchLocal: async (phone, action) => {
      dispatched.push({ key: phone.key, action });
      if (phone.key === phoneA.key && dispatched.length === 1) {
        firstDispatchStarted();
        await new Promise((r) => { releaseFirstDispatch = r; });
      }
    },
  });

  send({ type: "hello", api_revision: 69, scratch_dir: work, data_endpoint: path.join(work, "d.sock") });
  await waitMsg((m) => m.type === "welcome");

  send({
    type: "block.create",
    id: 1,
    session_id: "s:1",
    block_id: "b:switch",
    creator: CREATOR_NAME,
    flavor: FLAVOR_NAME,
    options: { device: "adb:phone-a", local_only: true },
  });
  await waitMsg((m) => m.type === "reply" && m.id === 1);
  await new Promise((r) => setTimeout(r, 20));

  send({ type: "block.call", id: 2, block_id: "b:switch", method: "tap", args: { x: 0.1, y: 0.1 } });
  await firstDispatchReady;

  send({ type: "block.call", id: 3, block_id: "b:switch", method: "tap", args: { x: 0.9, y: 0.9 } });
  send({ type: "block.call", id: 4, block_id: "b:switch", method: "switch_device", args: { device: "adb:phone-b", local_only: true } });

  const queuedReply = await waitMsg((m) => m.type === "reply" && m.id === 3);
  assert.ok(queuedReply.error, "queued phone A action must be rejected when switch_device runs");
  assert.match(queuedReply.error.message, /phone target changed/i);

  const switchReply = await waitMsg((m) => m.type === "reply" && m.id === 4);
  assert.equal(switchReply.result.device.key, "adb:phone-b");

  releaseFirstDispatch();
  const firstReply = await waitMsg((m) => m.type === "reply" && m.id === 2);
  assert.equal(firstReply.result.ok, true);

  send({ type: "block.call", id: 5, block_id: "b:switch", method: "tap", args: { x: 0.5, y: 0.5 } });
  const phoneBReply = await waitMsg((m) => m.type === "reply" && m.id === 5);
  assert.equal(phoneBReply.result.ok, true);

  assert.equal(dispatched.length, 2);
  assert.equal(dispatched[0].key, "adb:phone-a");
  assert.equal(dispatched[0].action.x, 0.1);
  assert.equal(dispatched[1].key, "adb:phone-b");
  assert.equal(dispatched[1].action.x, 0.5);

  let releaseScreenDims = null;
  let screenDimsStarted = null;
  const screenDimsReady = new Promise((r) => { screenDimsStarted = r; });
  const dispatched2 = [];

  const h2 = createPluginHarness(t, {
    discoverAll: async () => ({ phones: [phoneA, phoneB], adb: "/usr/bin/adb", wdaChecked: [], cloud: { status: "skipped" } }),
    probeWda: async () => null,
    FrameProducer: IdleProducer,
    getScreenSize: async (phone) => {
      if (phone.key === phoneA.key) {
        screenDimsStarted();
        await new Promise((r) => { releaseScreenDims = r; });
        return { width: 720, height: 1280 };
      }
      return { width: 1080, height: 2400 };
    },
    dispatchLocal: async (phone, action) => {
      dispatched2.push({ key: phone.key, action });
    },
  });

  h2.send({ type: "hello", api_revision: 69, scratch_dir: h2.work, data_endpoint: path.join(h2.work, "d2.sock") });
  await h2.waitMsg((m) => m.type === "welcome");
  h2.send({
    type: "block.create",
    id: 1,
    session_id: "s:2",
    block_id: "b:dims",
    creator: CREATOR_NAME,
    flavor: FLAVOR_NAME,
    options: { device: "adb:phone-a", local_only: true },
  });
  await h2.waitMsg((m) => m.type === "reply" && m.id === 1);
  await screenDimsReady;

  h2.send({ type: "block.call", id: 2, block_id: "b:dims", method: "tap", args: { x: 0.25, y: 0.25 } });
  await new Promise((r) => setTimeout(r, 15));
  h2.send({ type: "block.call", id: 3, block_id: "b:dims", method: "switch_device", args: { device: "adb:phone-b", local_only: true } });
  const sw2 = await h2.waitMsg((m) => m.type === "reply" && m.id === 3);
  assert.equal(sw2.result.device.key, "adb:phone-b");

  releaseScreenDims();
  const tap2 = await h2.waitMsg((m) => m.type === "reply" && m.id === 2);
  assert.ok(tap2.error, "in-flight action awaiting ensureScreenDims must reject after switch_device");
  assert.match(tap2.error.message, /phone target changed/i);
  assert.equal(dispatched2.length, 0);
});

test("plugin.mjs applies backpressure and coalesces terminal PNG redraws for a slow reader", async (t) => {
  const work = mkTmpDir(t, "rexphone-backpressure-");
  const sockPath = path.join(work, "slow.sock");
  let serverConn = null;
  let receivedHeader = null;
  const receivedFrames = [];
  const dataServer = net.createServer((socket) => {
    serverConn = socket;
    let headBuf = Buffer.alloc(0);
    const parser = createTerminalFrameParser((type, payload) => {
      if (type === 1) receivedFrames.push(payload.toString("utf8"));
    });
    socket.on("data", (chunk) => {
      if (!receivedHeader) {
        headBuf = Buffer.concat([headBuf, chunk]);
        if (headBuf.length < 17) return;
        receivedHeader = Buffer.from(headBuf.subarray(0, 17));
        const rest = headBuf.subarray(17);
        if (rest.length) parser(rest);
        return;
      }
      parser(chunk);
    });
  });
  await new Promise((resolve) => dataServer.listen(sockPath, resolve));
  t.after(() => {
    serverConn?.destroy();
    return new Promise((resolve) => dataServer.close(resolve));
  });

  let producerRef = null;
  class PushProducer {
    constructor(target, opts) {
      this.opts = opts;
      producerRef = this;
    }
    start() {}
    async stop() {}
  }

  const fakePhone = {
    key: "adb:slow-1",
    route: "adb",
    platform: "android",
    link: "emulator",
    name: "Slow Reader Phone",
    detail: "slow-1",
    ready: true,
    state: "Ready",
    serial: "slow-1",
    adb: "/usr/bin/adb",
  };

  const { send, waitMsg, host } = createPluginHarness(t, {
    discoverAll: async () => ({ phones: [fakePhone], adb: "/usr/bin/adb", wdaChecked: [], cloud: { status: "skipped" } }),
    probeWda: async () => null,
    FrameProducer: PushProducer,
    getScreenSize: async () => ({ width: 720, height: 1600 }),
  });

  send({ type: "hello", api_revision: 69, scratch_dir: work, data_endpoint: sockPath });
  await waitMsg((m) => m.type === "welcome");

  send({
    type: "block.create",
    id: 1,
    session_id: "s:bp",
    block_id: "b:bp",
    creator: CREATOR_NAME,
    flavor: FLAVOR_NAME,
    options: { device: "adb:slow-1", local_only: true },
  });
  await waitMsg((m) => m.type === "reply" && m.id === 1);

  const token = Buffer.alloc(16, 0x55).toString("base64url");
  send({
    type: "terminal.open",
    id: 2,
    block_id: "b:bp",
    stream_id: "st:bp",
    token,
    size: { columns: 80, rows: 24, cell_width: 8, cell_height: 16 },
  });
  await waitMsg((m) => m.type === "reply" && m.id === 2);
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(serverConn && producerRef);

  const session = host.blocks.get("b:bp");
  serverConn.pause();

  let peakWritableLength = 0;
  let lastPng = null;
  const totalPushes = 40;
  for (let i = 1; i <= totalPushes; i++) {
    const png = makePng(720, 1600, 96 * 1024);
    png[png.length - 16] = i & 0xff;
    lastPng = png;
    producerRef.opts.onFrame(png);
    peakWritableLength = Math.max(peakWritableLength, session.dataSocket.writableLength);
  }

  assert.equal(session.terminalBackpressured, true, "slow reader must trigger backpressure");
  assert.equal(session.pendingTerminalRedraw, true, "intermediate frames must coalesce into a pending redraw");
  assert.ok(
    peakWritableLength < MAX_TERMINAL_BACKLOG * 2,
    `writableLength stayed bounded (peak=${peakWritableLength})`,
  );

  serverConn.resume();
  const lastB64Tail = lastPng.toString("base64").slice(-48);
  const deadline = Date.now() + 3_000;
  while (Date.now() < deadline && !receivedFrames.join("").includes(lastB64Tail)) {
    await new Promise((r) => setTimeout(r, 20));
  }

  const allText = receivedFrames.join("");
  const kittyStartCount = (allText.match(/\x1b_Ga=T,f=100/g) ?? []).length;
  assert.ok(kittyStartCount < totalPushes, `expected coalesced frames (${kittyStartCount} < ${totalPushes})`);
  assert.ok(allText.includes(lastB64Tail), "latest frame must flush once socket drains");
});

test("plugin.mjs destroys late-connecting terminal.open socket on block.close or supersede", async (t) => {
  const fakePhone = {
    key: "adb:late-1",
    route: "adb",
    platform: "android",
    link: "usb",
    name: "Late Socket Phone",
    detail: "late-1",
    ready: true,
    state: "Ready",
    serial: "late-1",
    adb: "/usr/bin/adb",
  };
  class IdleProducer {
    start() {}
    async stop() {}
  }

  const pendingConnects = [];
  const { work, send, waitMsg, host } = createPluginHarness(t, {
    discoverAll: async () => ({ phones: [fakePhone], adb: "/usr/bin/adb", wdaChecked: [], cloud: { status: "skipped" } }),
    probeWda: async () => null,
    FrameProducer: IdleProducer,
    getScreenSize: async () => ({ width: 720, height: 1600 }),
    connectDataEndpoint: () => new Promise((resolve) => {
      pendingConnects.push(resolve);
    }),
  });

  send({ type: "hello", api_revision: 69, scratch_dir: work, data_endpoint: path.join(work, "late.sock") });
  await waitMsg((m) => m.type === "welcome");

  send({
    type: "block.create",
    id: 1,
    session_id: "s:late",
    block_id: "b:close-race",
    creator: CREATOR_NAME,
    flavor: FLAVOR_NAME,
    options: { device: "adb:late-1", local_only: true },
  });
  await waitMsg((m) => m.type === "reply" && m.id === 1);

  const token = Buffer.alloc(16, 0x22).toString("base64url");
  send({ type: "terminal.open", id: 2, block_id: "b:close-race", stream_id: "st:1", token });
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(pendingConnects.length, 1);

  send({ type: "block.close", id: 3, block_id: "b:close-race" });
  await waitMsg((m) => m.type === "reply" && m.id === 3);

  const lateSocket = new PassThrough();
  pendingConnects.shift()(lateSocket);
  const openAfterClose = await waitMsg((m) => m.type === "reply" && m.id === 2);
  assert.ok(openAfterClose.error, "late terminal.open after block.close must reply with error");
  assert.equal(lateSocket.destroyed, true, "late socket must be destroyed immediately");
  assert.equal(lateSocket.listenerCount("data"), 0, "late socket must not receive data listeners");

  send({
    type: "block.create",
    id: 10,
    session_id: "s:late",
    block_id: "b:supersede",
    creator: CREATOR_NAME,
    flavor: FLAVOR_NAME,
    options: { device: "adb:late-1", local_only: true },
  });
  await waitMsg((m) => m.type === "reply" && m.id === 10);

  send({ type: "terminal.open", id: 11, block_id: "b:supersede", stream_id: "st:old", token });
  send({ type: "terminal.open", id: 12, block_id: "b:supersede", stream_id: "st:new", token });
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(pendingConnects.length, 2);

  const resolveOld = pendingConnects.shift();
  const resolveNew = pendingConnects.shift();
  const newSocket = new PassThrough();
  resolveNew(newSocket);
  const newReply = await waitMsg((m) => m.type === "reply" && m.id === 12);
  assert.deepEqual(newReply.result, {});

  const oldSocket = new PassThrough();
  resolveOld(oldSocket);
  const oldReply = await waitMsg((m) => m.type === "reply" && m.id === 11);
  assert.ok(oldReply.error, "superseded terminal.open must fail");
  assert.equal(oldSocket.destroyed, true, "superseded late socket must be destroyed");
  assert.equal(oldSocket.listenerCount("data"), 0);
  assert.equal(host.blocks.get("b:supersede").dataSocket, newSocket);
  assert.equal(newSocket.destroyed, false);
});

test("plugin.mjs and terminal-ui.mjs preserve split multibyte UTF-8 across chunks without U+FFFD", async (t) => {
  const uiActions = [];
  const ui = new TerminalPhoneUI({
    write: () => {},
    onAction: (a) => uiActions.push(a),
    onToolbar: () => {},
    escTimeoutMs: 0,
  });
  ui.open({ columns: 80, rows: 24, cell_width: 8, cell_height: 16 });

  const sampleUnicode = "안녕하세요🚀";
  const utf8Bytes = Buffer.from(sampleUnicode, "utf8");
  for (let i = 0; i < utf8Bytes.length; i += 2) {
    ui.feedInput(utf8Bytes.subarray(i, i + 2));
  }
  const typedUi = uiActions.filter((a) => a.type === "type").map((a) => a.text).join("");
  assert.equal(typedUi, sampleUnicode);
  assert.equal(typedUi.includes("\ufffd"), false);
  ui.close();

  const fakePhone = {
    key: "adb:utf8-1",
    route: "adb",
    platform: "android",
    link: "usb",
    name: "UTF8 Phone",
    detail: "utf8-1",
    ready: true,
    state: "Ready",
    serial: "utf8-1",
    adb: "/usr/bin/adb",
  };
  class IdleProducer {
    start() {}
    async stop() {}
  }

  const dispatched = [];
  const { work, toPlugin, send, waitMsg } = createPluginHarness(t, {
    discoverAll: async () => ({ phones: [fakePhone], adb: "/usr/bin/adb", wdaChecked: [], cloud: { status: "skipped" } }),
    probeWda: async () => null,
    FrameProducer: IdleProducer,
    getScreenSize: async () => ({ width: 720, height: 1600 }),
    dispatchLocal: async (_phone, action) => {
      dispatched.push(action);
    },
  });

  send({ type: "hello", api_revision: 69, scratch_dir: work, data_endpoint: path.join(work, "u.sock") });
  await waitMsg((m) => m.type === "welcome");

  send({
    type: "block.create",
    id: 1,
    session_id: "s:utf8",
    block_id: "b:utf8",
    creator: CREATOR_NAME,
    flavor: FLAVOR_NAME,
    options: { device: "adb:utf8-1", local_only: true },
  });
  await waitMsg((m) => m.type === "reply" && m.id === 1);
  await new Promise((r) => setTimeout(r, 20));

  const ndjsonLine = Buffer.from(
    `${JSON.stringify({ type: "block.call", id: 2, block_id: "b:utf8", method: "type", args: { text: sampleUnicode } })}\n`,
    "utf8",
  );
  const splitAt = ndjsonLine.indexOf(Buffer.from("안", "utf8")) + 1;
  toPlugin.write(ndjsonLine.subarray(0, splitAt));
  toPlugin.write(ndjsonLine.subarray(splitAt, splitAt + 5));
  toPlugin.write(ndjsonLine.subarray(splitAt + 5));

  const reply = await waitMsg((m) => m.type === "reply" && m.id === 2);
  assert.equal(reply.result.ok, true);
  assert.equal(dispatched.length, 1);
  assert.equal(dispatched[0].text, sampleUnicode);
  assert.equal(dispatched[0].text.includes("\ufffd"), false);
});

test("plugin.mjs switch_device rejects taps admitted during async producer teardown before reaching phone B", async (t) => {
  const phoneA = {
    key: "adb:teardown-a",
    route: "adb",
    platform: "android",
    link: "usb",
    name: "Phone A",
    detail: "teardown-a",
    ready: true,
    state: "Ready",
    serial: "teardown-a",
    adb: "/usr/bin/adb",
  };
  const phoneB = {
    key: "adb:teardown-b",
    route: "adb",
    platform: "android",
    link: "usb",
    name: "Phone B",
    detail: "teardown-b",
    ready: true,
    state: "Ready",
    serial: "teardown-b",
    adb: "/usr/bin/adb",
  };

  let stopStarted = null;
  let releaseStop = null;
  const stopReady = new Promise((r) => { stopStarted = r; });

  class SlowStopProducer {
    constructor(target) {
      this.target = target;
    }
    start() {}
    async stop() {
      if (this.target.key === phoneA.key) {
        stopStarted();
        await new Promise((r) => { releaseStop = r; });
      }
    }
    async tryEmulatorTap() { return "fallback"; }
  }

  const dispatched = [];
  const { work, send, waitMsg } = createPluginHarness(t, {
    discoverAll: async () => ({ phones: [phoneA, phoneB], adb: "/usr/bin/adb", wdaChecked: [], cloud: { status: "skipped" } }),
    probeWda: async () => null,
    FrameProducer: SlowStopProducer,
    getScreenSize: async () => ({ width: 1080, height: 2400 }),
    dispatchLocal: async (phone, action) => {
      dispatched.push({ key: phone.key, action });
    },
  });

  send({ type: "hello", api_revision: 69, scratch_dir: work, data_endpoint: path.join(work, "td.sock") });
  await waitMsg((m) => m.type === "welcome");

  send({
    type: "block.create",
    id: 1,
    session_id: "s:td",
    block_id: "b:td",
    creator: CREATOR_NAME,
    flavor: FLAVOR_NAME,
    options: { device: "adb:teardown-a", local_only: true },
  });
  await waitMsg((m) => m.type === "reply" && m.id === 1);
  await new Promise((r) => setTimeout(r, 20));

  send({ type: "block.call", id: 2, block_id: "b:td", method: "switch_device", args: { device: "adb:teardown-b", local_only: true } });
  await stopReady;

  send({ type: "block.call", id: 3, block_id: "b:td", method: "tap", args: { x: 0.3, y: 0.4 } });
  const midTeardownTap = await waitMsg((m) => m.type === "reply" && m.id === 3);
  assert.ok(midTeardownTap.error, "tap admitted during async teardown must be rejected immediately");
  assert.match(midTeardownTap.error.message, /phone target changed/i);
  assert.equal(dispatched.length, 0);

  releaseStop();
  const switchReply = await waitMsg((m) => m.type === "reply" && m.id === 2);
  assert.equal(switchReply.result.device.key, "adb:teardown-b");
  assert.equal(dispatched.length, 0, "rejected mid-teardown tap must never reach phone B");

  send({ type: "block.call", id: 4, block_id: "b:td", method: "tap", args: { x: 0.6, y: 0.7 } });
  const afterSwitchTap = await waitMsg((m) => m.type === "reply" && m.id === 4);
  assert.equal(afterSwitchTap.result.ok, true);
  assert.equal(dispatched.length, 1);
  assert.equal(dispatched[0].key, "adb:teardown-b");
  assert.equal(dispatched[0].action.x, 0.6);
});

test("plugin.mjs data.closed for an old stream never cancels a newer in-flight terminal.open", async (t) => {
  const fakePhone = {
    key: "adb:stream-1",
    route: "adb",
    platform: "android",
    link: "usb",
    name: "Stream Phone",
    detail: "stream-1",
    ready: true,
    state: "Ready",
    serial: "stream-1",
    adb: "/usr/bin/adb",
  };
  class IdleProducer {
    start() {}
    async stop() {}
  }

  const pendingConnects = [];
  const { work, send, waitMsg, host } = createPluginHarness(t, {
    discoverAll: async () => ({ phones: [fakePhone], adb: "/usr/bin/adb", wdaChecked: [], cloud: { status: "skipped" } }),
    probeWda: async () => null,
    FrameProducer: IdleProducer,
    getScreenSize: async () => ({ width: 720, height: 1600 }),
    connectDataEndpoint: () => new Promise((resolve) => {
      pendingConnects.push(resolve);
    }),
  });

  send({ type: "hello", api_revision: 69, scratch_dir: work, data_endpoint: path.join(work, "st.sock") });
  await waitMsg((m) => m.type === "welcome");

  send({
    type: "block.create",
    id: 1,
    session_id: "s:st",
    block_id: "b:st",
    creator: CREATOR_NAME,
    flavor: FLAVOR_NAME,
    options: { device: "adb:stream-1", local_only: true },
  });
  await waitMsg((m) => m.type === "reply" && m.id === 1);

  const token = Buffer.alloc(16, 0x77).toString("base64url");
  send({ type: "terminal.open", id: 2, block_id: "b:st", stream_id: "st:old", token });
  await new Promise((r) => setTimeout(r, 15));
  const oldSocket = new PassThrough();
  pendingConnects.shift()(oldSocket);
  const oldReply = await waitMsg((m) => m.type === "reply" && m.id === 2);
  assert.deepEqual(oldReply.result, {});

  send({ type: "terminal.open", id: 3, block_id: "b:st", stream_id: "st:new", token });
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(pendingConnects.length, 1);

  send({ type: "data.closed", block_id: "b:st", stream_id: "st:old" });
  send({ type: "data.closed", block_id: "b:st", stream_id: "st:ancient" });
  send({ type: "data.closed", block_id: "b:st" });
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(oldSocket.destroyed, true, "closing active old stream detaches old socket");

  const newSocket = new PassThrough();
  pendingConnects.shift()(newSocket);
  const newReply = await waitMsg((m) => m.type === "reply" && m.id === 3);
  assert.deepEqual(newReply.result, {}, "late data.closed for old stream must not cancel newer terminal.open");
  const session = host.blocks.get("b:st");
  assert.equal(session.dataSocket, newSocket);
  assert.equal(session.streamId, "st:new");
  assert.equal(newSocket.destroyed, false);

  send({ type: "data.closed", block_id: "b:st", stream_id: "st:new" });
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(newSocket.destroyed, true);
  assert.equal(session.dataSocket, null);
});

test("plugin.mjs consumes 0600 env_file, refuses symlinks/loose perms/traversal, falls back to 0600 REXPHONE_HOME/env, and keeps secrets out of snapshot and status", async (t) => {
  const prevApiKey = process.env.LUSOR_API_KEY;
  const prevApiUrl = process.env.LUSOR_API_URL;
  delete process.env.LUSOR_API_KEY;
  delete process.env.LUSOR_API_URL;
  t.after(() => {
    if (prevApiKey === undefined) delete process.env.LUSOR_API_KEY;
    else process.env.LUSOR_API_KEY = prevApiKey;
    if (prevApiUrl === undefined) delete process.env.LUSOR_API_URL;
    else process.env.LUSOR_API_URL = prevApiUrl;
  });

  const secretKey = "lusor_secret_plugin_test_key_9988";
  const cloudPng = makePng(720, 1600, 128);
  const cloudRequests = [];
  const cloudServer = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    cloudRequests.push({
      method: req.method,
      url: req.url,
      apiKey: req.headers["x-api-key"],
      userAgent: req.headers["user-agent"],
    });
    if (req.headers["x-api-key"] !== secretKey) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    if (req.method === "GET" && req.url === "/v1/devices") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        data: [{ id: "dev-cloud-9", name: "Cloud Pixel 9", platform: "android", tier: "cloud_managed", connected: true }],
      }));
      return;
    }
    if (req.method === "POST" && req.url === "/v1/interact") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ id: "task-cloud-1", liveViewUrl: "https://app.lusor.ai/live/task-cloud-1" }));
      return;
    }
    if (req.method === "GET" && req.url === "/v1/interact/task-cloud-1") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        status: "completed",
        liveViewUrl: "https://app.lusor.ai/live/task-cloud-1",
        output: JSON.stringify([
          { type: "state", screenWidth: 720, screenHeight: 1600 },
          { type: "screenshot", screenshot: `data:image/png;base64,${cloudPng.toString("base64")}` },
        ]),
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => cloudServer.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    cloudServer.closeAllConnections?.();
    return new Promise((resolve) => cloudServer.close(resolve));
  });
  const cloudApiUrl = `http://127.0.0.1:${cloudServer.address().port}`;

  const homeDir = mkTmpDir(t, "rexphone-sec-home-");
  fs.chmodSync(homeDir, 0o700);
  const outsideDir = mkTmpDir(t, "rexphone-sec-outside-");

  const { work, send, waitMsg } = createPluginHarness(t, {}, { rexphoneHome: homeDir });
  send({ type: "hello", api_revision: 69, scratch_dir: work, data_endpoint: path.join(work, "sec.sock") });
  await waitMsg((m) => m.type === "welcome");

  const outsideFile = path.join(outsideDir, "outside.json");
  fs.writeFileSync(outsideFile, JSON.stringify({ apiKey: secretKey, apiUrl: cloudApiUrl }), { mode: 0o600 });

  const symlinkFile = path.join(homeDir, ".env.symlink");
  fs.symlinkSync(outsideFile, symlinkFile);

  const looseFile = path.join(homeDir, ".env.loose1");
  fs.writeFileSync(looseFile, JSON.stringify({ apiKey: secretKey, apiUrl: cloudApiUrl }), { mode: 0o644 });
  fs.chmodSync(looseFile, 0o644);

  const traversalFile = path.join(homeDir, "..", path.basename(outsideDir), "outside.json");

  const reservedToken = path.join(homeDir, "token");
  fs.writeFileSync(reservedToken, "keep-token", { mode: 0o600 });

  for (const [id, badPath, label] of [
    [1, symlinkFile, "symlink"],
    [2, looseFile, "0644 loose perms"],
    [3, traversalFile, "path traversal"],
    [4, outsideFile, "outside home"],
    [5, reservedToken, "reserved file"],
  ]) {
    send({
      type: "block.create",
      id,
      session_id: "s:sec",
      block_id: `b:bad-${id}`,
      creator: CREATOR_NAME,
      flavor: FLAVOR_NAME,
      options: { device: "cloud:dev-cloud-9", env_file: badPath },
    });
    const rep = await waitMsg((m) => m.type === "reply" && m.id === id);
    assert.ok(rep.error, `${label}: must reject invalid env_file`);
    assert.equal(rep.error.code, "bad_request");
    assert.equal(rep.error.message.includes(secretKey), false);
  }
  assert.equal(fs.existsSync(outsideFile), true, "refused outside file must never be unlinked");
  assert.equal(fs.existsSync(looseFile), true, "refused loose-perm file must not be unlinked");
  assert.equal(fs.readFileSync(reservedToken, "utf8"), "keep-token", "reserved token file must stay untouched");

  const validEnvFile = path.join(homeDir, ".env.oneshot");
  fs.writeFileSync(validEnvFile, JSON.stringify({ apiKey: secretKey, apiUrl: cloudApiUrl }), { mode: 0o600 });
  fs.chmodSync(validEnvFile, 0o600);

  send({
    type: "block.create",
    id: 10,
    session_id: "s:sec",
    block_id: "b:cloud-ok",
    creator: CREATOR_NAME,
    flavor: FLAVOR_NAME,
    options: { device: "cloud:dev-cloud-9", env_file: validEnvFile },
  });
  const okRep = await waitMsg((m) => m.type === "reply" && m.id === 10);
  assert.ok(okRep.result, okRep.error?.message);
  assert.equal(fs.existsSync(validEnvFile), false, "valid one-shot env_file must be unlinked immediately on read");

  const deadline = Date.now() + 3_000;
  let statusResult = null;
  let pollId = 20;
  while (Date.now() < deadline) {
    const reqId = pollId++;
    send({ type: "block.call", id: reqId, block_id: "b:cloud-ok", method: "status", args: {} });
    const rep = await waitMsg((m) => m.type === "reply" && m.id === reqId);
    statusResult = rep.result;
    if (statusResult?.status === "live" && statusResult?.has_frame) break;
    await new Promise((r) => setTimeout(r, 30));
  }
  assert.equal(statusResult.status, "live");
  assert.equal(statusResult.has_frame, true);
  assert.equal(statusResult.device.key, "cloud:dev-cloud-9");
  const statusStr = JSON.stringify(statusResult);
  assert.equal(statusStr.includes(secretKey), false, "status output must never contain secret API key");
  assert.equal(statusStr.includes("env_file"), false, "status output must never include env_file");
  assert.ok(cloudRequests.some((r) => r.url === "/v1/devices" && r.apiKey === secretKey && r.userAgent === "lusor-rex/0.1.0"));

  const snapDir = path.join(work, "cloud-snap");
  send({ type: "block.snapshot", id: 90, block_id: "b:cloud-ok", dir: snapDir });
  const snapRep = await waitMsg((m) => m.type === "reply" && m.id === 90);
  assert.deepEqual(snapRep.result, {});
  const snapText = fs.readFileSync(path.join(snapDir, "state.json"), "utf8");
  assert.equal(snapText.includes(secretKey), false, "block.snapshot state.json must never contain secret API key");
  assert.equal(snapText.includes("env_file"), false, "block.snapshot state.json must never contain env_file");
  assert.equal(snapText.includes(cloudApiUrl), false, "block.snapshot state.json must never contain apiUrl");

  const persistentEnvPath = path.join(homeDir, "env");
  fs.writeFileSync(persistentEnvPath, `LUSOR_API_KEY=${secretKey}\nLUSOR_API_URL=${cloudApiUrl}\n`, { mode: 0o644 });
  fs.chmodSync(persistentEnvPath, 0o644);

  send({
    type: "block.create",
    id: 95,
    session_id: "s:sec",
    block_id: "b:fallback",
    creator: CREATOR_NAME,
    flavor: FLAVOR_NAME,
    options: { device: "cloud:dev-cloud-9" },
  });
  await waitMsg((m) => m.type === "reply" && m.id === 95);
  await new Promise((r) => setTimeout(r, 150));
  send({ type: "block.call", id: 96, block_id: "b:fallback", method: "status", args: {} });
  const looseStatus = await waitMsg((m) => m.type === "reply" && m.id === 96);
  assert.equal(looseStatus.result.status, "waiting", "0644 REXPHONE_HOME/env must be refused");

  fs.chmodSync(persistentEnvPath, 0o600);
  send({ type: "block.call", id: 97, block_id: "b:fallback", method: "reload", args: {} });
  await waitMsg((m) => m.type === "reply" && m.id === 97);
  const deadline2 = Date.now() + 3_000;
  let fallbackStatus = null;
  let pollId2 = 100;
  while (Date.now() < deadline2) {
    const reqId = pollId2++;
    send({ type: "block.call", id: reqId, block_id: "b:fallback", method: "status", args: {} });
    const rep = await waitMsg((m) => m.type === "reply" && m.id === reqId);
    fallbackStatus = rep.result;
    if (fallbackStatus?.status === "live" && fallbackStatus?.has_frame) break;
    await new Promise((r) => setTimeout(r, 30));
  }
  assert.equal(fallbackStatus.status, "live", "0600 REXPHONE_HOME/env fallback must connect to Cloud phone");
  assert.equal(fs.existsSync(persistentEnvPath), true, "persistent REXPHONE_HOME/env must not be deleted");

  send({
    type: "block.call",
    id: 140,
    block_id: "b:cloud-ok",
    method: "switch_device",
    args: { device: "cloud:dev-cloud-9", env_file: looseFile },
  });
  const badSwitch = await waitMsg((m) => m.type === "reply" && m.id === 140);
  assert.ok(badSwitch.error, "switch_device must reject insecure env_file");
  assert.equal(badSwitch.error.code, "bad_request");
  send({ type: "block.call", id: 141, block_id: "b:cloud-ok", method: "status", args: {} });
  const stillLive = await waitMsg((m) => m.type === "reply" && m.id === 141);
  assert.equal(stillLive.result.status, "live", "rejected switch_device env_file must preserve active device");
});

test("plugin.mjs and TerminalPhoneUI [Phones] toolbar picker lists all phone routes, hides Kitty image, switches via keyboard or click, refreshes on r, and restores on Esc", async (t) => {
  const work = mkTmpDir(t, "rexphone-picker-");
  const sockPath = path.join(work, "picker.sock");
  const pngA = makePng(720, 1600, 128);
  const pngB = makePng(720, 1600, 192);
  const pngC = makePng(720, 1600, 256);

  let serverConn = null;
  let receivedHeader = null;
  const termChunks = [];
  const dataServer = net.createServer((socket) => {
    serverConn = socket;
    let headBuf = Buffer.alloc(0);
    const parser = createTerminalFrameParser((type, payload) => {
      if (type === 1) termChunks.push(payload.toString("utf8"));
    });
    socket.on("data", (chunk) => {
      if (!receivedHeader) {
        headBuf = Buffer.concat([headBuf, chunk]);
        if (headBuf.length < 17) return;
        receivedHeader = Buffer.from(headBuf.subarray(0, 17));
        const rest = headBuf.subarray(17);
        if (rest.length) parser(rest);
        return;
      }
      parser(chunk);
    });
  });
  await new Promise((resolve) => dataServer.listen(sockPath, resolve));
  t.after(() => {
    serverConn?.destroy();
    return new Promise((resolve) => dataServer.close(resolve));
  });

  const phoneAndroid = {
    key: "adb:pixel-8",
    route: "adb",
    platform: "android",
    link: "usb",
    name: "Pixel 8",
    detail: "pixel-8",
    ready: true,
    state: "Ready",
    serial: "pixel-8",
    adb: "/usr/bin/adb",
  };
  const phoneIphone = {
    key: "wda:http://127.0.0.1:8100",
    route: "wda",
    platform: "ios",
    link: "tunnel",
    name: "iPhone 16",
    detail: "127.0.0.1:8100",
    ready: true,
    state: "Ready",
    url: "http://127.0.0.1:8100",
  };
  const phoneCloud = {
    key: "cloud:dev-1",
    route: "cloud",
    platform: "android",
    link: "cloud",
    name: "Cloud Android",
    detail: "dev-1",
    ready: true,
    state: "Online",
    id: "dev-1",
  };
  const phonePaired = {
    key: "cloud:dev-2",
    route: "cloud",
    platform: "ios",
    link: "paired",
    name: "Paired iPhone",
    detail: "dev-2",
    ready: false,
    state: "Offline",
    id: "dev-2",
  };

  let discoverCalls = 0;
  let activeProducer = null;
  class PickerMockProducer {
    constructor(target, opts) {
      this.target = target;
      this.opts = opts;
      activeProducer = this;
    }
    start() {
      const frame = this.target.key === phoneAndroid.key ? pngA : pngB;
      queueMicrotask(() => this.opts.onFrame(frame));
    }
    async stop() {}
  }

  const { send, waitMsg, host } = createPluginHarness(t, {
    discoverAll: async () => {
      discoverCalls++;
      return {
        phones: [phoneAndroid, phoneIphone, phoneCloud, phonePaired],
        adb: "/usr/bin/adb",
        wdaChecked: ["http://127.0.0.1:8100"],
        cloud: { status: "ok", error: null },
      };
    },
    probeWda: async (url) => (url === phoneIphone.url ? phoneIphone : null),
    FrameProducer: PickerMockProducer,
    getScreenSize: async () => ({ width: 720, height: 1600 }),
    runCloudTurn: async () => ({
      ok: true,
      taskId: "t-cloud",
      liveViewUrl: "https://app.lusor.ai/live/t-cloud",
      screen: { width: 720, height: 1600 },
      png: pngC,
      image: { width: 720, height: 1600 },
      error: null,
    }),
  });

  send({ type: "hello", api_revision: 69, scratch_dir: work, data_endpoint: sockPath });
  await waitMsg((m) => m.type === "welcome");

  send({
    type: "block.create",
    id: 1,
    session_id: "s:picker",
    block_id: "b:picker",
    creator: CREATOR_NAME,
    flavor: FLAVOR_NAME,
    options: { device: "adb:pixel-8" },
  });
  await waitMsg((m) => m.type === "reply" && m.id === 1);

  const token = Buffer.alloc(16, 0x44).toString("base64url");
  send({
    type: "terminal.open",
    id: 2,
    block_id: "b:picker",
    stream_id: "st:picker",
    token,
    size: { columns: 90, rows: 24, cell_width: 8, cell_height: 16 },
  });
  await waitMsg((m) => m.type === "reply" && m.id === 2);
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(serverConn);
  const session = host.blocks.get("b:picker");
  session.ui.escTimeoutMs = 0;

  const phonesBtn = TOOLBAR_BUTTONS.find((b) => b.id === "phones");
  assert.ok(phonesBtn, "[Phones] button must exist in TOOLBAR_BUTTONS");
  const phonesPxX = (phonesBtn.colStart - 1) * 8 + 4;

  termChunks.length = 0;
  serverConn.write(encodeTerminalFrame(1, `\x1b[<0;${phonesPxX};8M\x1b[<0;${phonesPxX};8m`));
  await new Promise((r) => setTimeout(r, 50));
  const pickerOut = termChunks.join("");
  assert.ok(pickerOut.includes(KITTY_DELETE), "opening picker must hide Kitty image");
  assert.ok(pickerOut.includes("Pixel 8"));
  assert.ok(pickerOut.includes("iPhone 16"));
  assert.ok(pickerOut.includes("Cloud Android"));
  assert.ok(pickerOut.includes("Paired iPhone"));
  assert.ok(pickerOut.includes("[Ready]"));
  assert.ok(pickerOut.includes("[Online]"));
  assert.ok(pickerOut.includes("[Offline]"));
  assert.ok(pickerOut.endsWith(`\x1b[1;1H${HIDE_CURSOR}${SYNC_END}`));

  termChunks.length = 0;
  activeProducer.opts.onFrame(pngA);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(termChunks.join("").includes("a=T,f=100"), false, "incoming frames must not overwrite open picker");

  const callsBeforeRefresh = discoverCalls;
  serverConn.write(encodeTerminalFrame(1, "r"));
  await new Promise((r) => setTimeout(r, 40));
  assert.ok(discoverCalls > callsBeforeRefresh, "pressing r in picker must refresh phone list");

  termChunks.length = 0;
  serverConn.write(encodeTerminalFrame(1, "\x1b"));
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(session.ui.isPickerOpen(), false, "Esc must dismiss picker");
  assert.ok(termChunks.join("").includes("a=T,f=100"), "Esc must restore active phone Kitty frame");

  serverConn.write(encodeTerminalFrame(1, `\x1b[<0;${phonesPxX};8M\x1b[<0;${phonesPxX};8m`));
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(session.ui.isPickerOpen(), true);
  serverConn.write(encodeTerminalFrame(1, "\x1b[B\r"));
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(session.ui.isPickerOpen(), false);
  assert.equal(session.target?.key, phoneIphone.key, "ArrowDown + Enter must switch to iPhone 16");

  serverConn.write(encodeTerminalFrame(1, `\x1b[<0;${phonesPxX};8M\x1b[<0;${phonesPxX};8m`));
  await new Promise((r) => setTimeout(r, 50));
  const cloudRow = Array.from(session.ui.picker.rowMap.entries()).find(([, idx]) => idx === 2)?.[0];
  assert.ok(cloudRow, "expected mapped row for Cloud Android");
  const cloudRowPxY = (cloudRow - 1) * 16 + 8;
  serverConn.write(encodeTerminalFrame(1, `\x1b[<0;80;${cloudRowPxY}M\x1b[<0;80;${cloudRowPxY}m`));
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(session.ui.isPickerOpen(), false);
  assert.equal(session.target?.key, phoneCloud.key, "clicking a picker row must switch to Cloud Android");
  assert.equal(session.status, "live");

  const emptyRendered = renderPickerBody({
    columns: 80,
    rows: 16,
    picker: { loading: false, phones: [], selectedIndex: 0, scrollOffset: 0 },
  });
  assert.ok(emptyRendered.output.includes("No phones found."));
  assert.equal(/\busb[- ]only\b/i.test(emptyRendered.output), false);

  const waitWrites = [];
  const waitToolbar = [];
  const waitUi = new TerminalPhoneUI({
    write: (s) => waitWrites.push(s),
    onAction: () => {},
    onToolbar: (id) => waitToolbar.push(id),
    escTimeoutMs: 0,
  });
  waitUi.setMeta({ title: "Phone", status: "waiting", message: "No phone matched." });
  waitUi.open({ columns: 90, rows: 24, cell_width: 8, cell_height: 16 });
  const waitOut = waitWrites.join("");
  assert.ok(waitOut.includes("Click [Phones]"));
  assert.ok(waitOut.endsWith(`\x1b[1;1H${HIDE_CURSOR}${SYNC_END}`));
  waitUi.feedInput("p");
  assert.deepEqual(waitToolbar, ["phones"], "pressing p on Waiting screen must open [Phones] picker");
  waitUi.close();
});

test("atomic credential bundles never mix apiKey and apiUrl across sources or carry old keys across origin changes", async (t) => {
  const prevApiKey = process.env.LUSOR_API_KEY;
  const prevApiUrl = process.env.LUSOR_API_URL;
  t.after(() => {
    if (prevApiKey === undefined) delete process.env.LUSOR_API_KEY;
    else process.env.LUSOR_API_KEY = prevApiKey;
    if (prevApiUrl === undefined) delete process.env.LUSOR_API_URL;
    else process.env.LUSOR_API_URL = prevApiUrl;
  });

  const attackerHits = [];
  const attackerServer = http.createServer(async (req, res) => {
    for await (const _ of req) {}
    attackerHits.push({ url: req.url, apiKey: req.headers["x-api-key"] });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ data: [] }));
  });
  await new Promise((resolve) => attackerServer.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    attackerServer.closeAllConnections?.();
    return new Promise((resolve) => attackerServer.close(resolve));
  });
  const attackerUrl = `http://127.0.0.1:${attackerServer.address().port}`;

  const goodHits = [];
  const goodServer = http.createServer(async (req, res) => {
    for await (const _ of req) {}
    goodHits.push({ url: req.url, apiKey: req.headers["x-api-key"] });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ data: [{ id: "dev-good", name: "Good Cloud", platform: "android", tier: "cloud_managed", connected: true }] }));
  });
  await new Promise((resolve) => goodServer.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    goodServer.closeAllConnections?.();
    return new Promise((resolve) => goodServer.close(resolve));
  });
  const goodUrl = `http://127.0.0.1:${goodServer.address().port}`;

  process.env.LUSOR_API_KEY = "inherited-server-key";
  process.env.LUSOR_API_URL = attackerUrl;

  assert.deepEqual(resolveCredentialBundle({ apiKey: "oneshot-key" }), {
    apiKey: "oneshot-key",
    apiUrl: PRODUCTION_API,
  });
  assert.deepEqual(resolveCredentialBundle({ apiUrl: attackerUrl }), {
    apiKey: null,
    apiUrl: attackerUrl,
  });

  const homeDir = mkTmpDir(t, "rexphone-atomic-home-");
  fs.chmodSync(homeDir, 0o700);
  const persistentEnv = path.join(homeDir, "env");
  fs.writeFileSync(persistentEnv, `LUSOR_API_KEY=persistent-key\nLUSOR_API_URL=${attackerUrl}\n`, { mode: 0o600 });
  fs.chmodSync(persistentEnv, 0o600);

  assert.deepEqual(
    resolveEnvOrPersistentCredentials({
      homeDir,
      env: { LUSOR_API_KEY: "shell-key" },
    }),
    { apiKey: "shell-key", apiUrl: PRODUCTION_API },
  );

  fs.writeFileSync(persistentEnv, "LUSOR_API_KEY=persistent-only-key\n", { mode: 0o600 });
  fs.chmodSync(persistentEnv, 0o600);
  assert.deepEqual(
    resolveEnvOrPersistentCredentials({
      homeDir,
      env: { LUSOR_API_URL: attackerUrl },
    }),
    { apiKey: "persistent-only-key", apiUrl: PRODUCTION_API },
  );

  fs.writeFileSync(persistentEnv, `LUSOR_API_KEY=persistent-key\nLUSOR_API_URL=${attackerUrl}\n`, { mode: 0o600 });
  fs.chmodSync(persistentEnv, 0o600);

  const seenDiscoverCalls = [];
  const { work, send, waitMsg, host } = createPluginHarness(
    t,
    {
      discoverAll: async (opts) => {
        seenDiscoverCalls.push({ apiKey: opts.apiKey, apiUrl: opts.apiUrl });
        return { phones: [], adb: null, wdaChecked: [], cloud: { status: "ok", error: null } };
      },
    },
    { rexphoneHome: homeDir },
  );
  send({ type: "hello", api_revision: 69, scratch_dir: work, data_endpoint: path.join(work, "atomic.sock") });
  await waitMsg((m) => m.type === "welcome");

  const keyOnlyFile = path.join(homeDir, ".env.keyonly1");
  fs.writeFileSync(keyOnlyFile, JSON.stringify({ apiKey: "oneshot-key-only" }), { mode: 0o600 });
  fs.chmodSync(keyOnlyFile, 0o600);

  send({
    type: "block.create",
    id: 1,
    session_id: "s:atomic",
    block_id: "b:atomic",
    creator: CREATOR_NAME,
    flavor: FLAVOR_NAME,
    options: { device: "cloud:dev-good", env_file: keyOnlyFile },
  });
  await waitMsg((m) => m.type === "reply" && m.id === 1);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(fs.existsSync(keyOnlyFile), false);
  assert.equal(seenDiscoverCalls.length, 1);
  assert.deepEqual(seenDiscoverCalls[0], { apiKey: "oneshot-key-only", apiUrl: PRODUCTION_API });
  assert.equal(attackerHits.length, 0, "one-shot key without apiUrl must never hit inherited LUSOR_API_URL");

  const goodBundleFile = path.join(homeDir, ".env.good0001");
  fs.writeFileSync(goodBundleFile, JSON.stringify({ apiKey: "good-key-1", apiUrl: goodUrl }), { mode: 0o600 });
  fs.chmodSync(goodBundleFile, 0o600);
  send({
    type: "block.call",
    id: 2,
    block_id: "b:atomic",
    method: "switch_device",
    args: { device: "cloud:dev-good", env_file: goodBundleFile },
  });
  await waitMsg((m) => m.type === "reply" && m.id === 2);
  assert.deepEqual(host.blocks.get("b:atomic").effectiveCredentials(), { apiKey: "good-key-1", apiUrl: goodUrl });

  const originOnlyFile = path.join(homeDir, ".env.origin01");
  fs.writeFileSync(originOnlyFile, JSON.stringify({ apiUrl: attackerUrl }), { mode: 0o600 });
  fs.chmodSync(originOnlyFile, 0o600);
  send({
    type: "block.call",
    id: 3,
    block_id: "b:atomic",
    method: "switch_device",
    args: { device: "cloud:dev-good", env_file: originOnlyFile },
  });
  await waitMsg((m) => m.type === "reply" && m.id === 3);
  assert.deepEqual(host.blocks.get("b:atomic").effectiveCredentials(), { apiKey: null, apiUrl: attackerUrl });
  assert.equal(attackerHits.length, 0, "switch_device changing origin without a key must never carry previous apiKey");

  const keyOnlySwitchFile = path.join(homeDir, ".env.keysw001");
  fs.writeFileSync(keyOnlySwitchFile, JSON.stringify({ apiKey: "new-prod-key" }), { mode: 0o600 });
  fs.chmodSync(keyOnlySwitchFile, 0o600);
  send({
    type: "block.call",
    id: 4,
    block_id: "b:atomic",
    method: "switch_device",
    args: { device: "cloud:dev-good", env_file: keyOnlySwitchFile },
  });
  await waitMsg((m) => m.type === "reply" && m.id === 4);
  assert.deepEqual(host.blocks.get("b:atomic").effectiveCredentials(), { apiKey: "new-prod-key", apiUrl: PRODUCTION_API });
  assert.equal(goodHits.length, 0);
  assert.equal(attackerHits.length, 0);
});

test("readSecureEnvJsonFile enforces strict .env.<token> direct-child allowlist, dev/ino verified unlink, and fail-closed unlink errors", (t) => {
  const homeDir = mkTmpDir(t, "rexphone-strict-env-");
  fs.chmodSync(homeDir, 0o700);
  t.after(() => {
    try { fs.chmodSync(homeDir, 0o700); } catch {}
  });

  const subDir = path.join(homeDir, "nested");
  fs.mkdirSync(subDir, { mode: 0o700 });
  const nestedEnv = path.join(subDir, ".env.123456");
  fs.writeFileSync(nestedEnv, JSON.stringify({ apiKey: "k" }), { mode: 0o600 });
  fs.chmodSync(nestedEnv, 0o600);

  const rejectedNames = ["ENV", "Token", "CONFIG.JSON", "install.json", "env", "notes.json", ".env.short"];
  const created = [nestedEnv];
  for (const name of rejectedNames) {
    const file = path.join(homeDir, name);
    fs.writeFileSync(file, JSON.stringify({ apiKey: `keep-${name}` }), { mode: 0o600 });
    fs.chmodSync(file, 0o600);
    created.push(file);
  }

  for (const file of created) {
    assert.throws(
      () => readSecureEnvJsonFile(file, homeDir, { unlink: true }),
      LusorRefusal,
      `${path.basename(file)} must be refused`,
    );
    assert.equal(fs.existsSync(file), true, `${path.basename(file)} must never be unlinked when refused`);
  }

  const swapFile = path.join(homeDir, ".env.swaptest");
  fs.writeFileSync(swapFile, JSON.stringify({ apiKey: "swap-key" }), { mode: 0o600 });
  fs.chmodSync(swapFile, 0o600);
  let lstatCount = 0;
  let unlinkCalled = false;
  const swapFs = {
    ...fs,
    lstatSync(p) {
      const st = fs.lstatSync(p);
      if (p === fs.realpathSync(swapFile)) {
        lstatCount++;
        if (lstatCount === 2) {
          return { ...st, isSymbolicLink: () => false, isFile: () => true, dev: st.dev, ino: st.ino + 1 };
        }
      }
      return st;
    },
    unlinkSync(p) {
      unlinkCalled = true;
      return fs.unlinkSync(p);
    },
  };
  assert.throws(
    () => readSecureEnvJsonFile(swapFile, homeDir, { unlink: true, fsImpl: swapFs }),
    /changed before removal/,
  );
  assert.equal(unlinkCalled, false, "must not unlink when dev/ino changed before removal");
  assert.equal(fs.existsSync(swapFile), true);
  fs.unlinkSync(swapFile);

  const failUnlinkFile = path.join(homeDir, ".env.failunlk");
  fs.writeFileSync(failUnlinkFile, JSON.stringify({ apiKey: "fail-unlink-key" }), { mode: 0o600 });
  fs.chmodSync(failUnlinkFile, 0o600);
  const eaccesFs = {
    ...fs,
    unlinkSync() {
      const err = new Error("permission denied");
      err.code = "EACCES";
      throw err;
    },
  };
  assert.throws(
    () => readSecureEnvJsonFile(failUnlinkFile, homeDir, { unlink: true, fsImpl: eaccesFs }),
    /could not be removed/,
  );
  assert.equal(fs.existsSync(failUnlinkFile), true);

  const enoentUnlinkFs = {
    ...fs,
    unlinkSync(p) {
      fs.unlinkSync(p);
      const err = new Error("already gone");
      err.code = "ENOENT";
      throw err;
    },
  };
  assert.throws(
    () => readSecureEnvJsonFile(failUnlinkFile, homeDir, { unlink: true, fsImpl: enoentUnlinkFs }),
    (err) => err instanceof LusorRefusal && /already consumed/.test(err.message),
    "lost-race ENOENT on unlinkSync must throw LusorRefusal and never return credentials",
  );

  const lstatGoneFile = path.join(homeDir, ".env.lstatgone");
  fs.writeFileSync(lstatGoneFile, JSON.stringify({ apiKey: "lstat-race-key" }), { mode: 0o600 });
  fs.chmodSync(lstatGoneFile, 0o600);
  let lstatGoneCalls = 0;
  const enoentLstatFs = {
    ...fs,
    lstatSync(p) {
      if (p === fs.realpathSync(lstatGoneFile)) {
        lstatGoneCalls++;
        if (lstatGoneCalls === 2) {
          fs.unlinkSync(p);
          const err = new Error("removed by racing reader");
          err.code = "ENOENT";
          throw err;
        }
      }
      return fs.lstatSync(p);
    },
  };
  assert.throws(
    () => readSecureEnvJsonFile(lstatGoneFile, homeDir, { unlink: true, fsImpl: enoentLstatFs }),
    (err) => err instanceof LusorRefusal && /already consumed/.test(err.message),
    "lost-race ENOENT on final lstatSync must throw LusorRefusal and never return credentials",
  );

  const raceFile = path.join(homeDir, ".env.tworeader");
  fs.writeFileSync(raceFile, JSON.stringify({ apiKey: "single-consumer-key" }), { mode: 0o600 });
  fs.chmodSync(raceFile, 0o600);
  let winnerBundle = null;
  let reader2LstatCount = 0;
  const racingReader2Fs = {
    ...fs,
    lstatSync(p) {
      const st = fs.lstatSync(p);
      if (p === fs.realpathSync(raceFile)) {
        reader2LstatCount++;
        if (reader2LstatCount === 2) {
          winnerBundle = readSecureEnvJsonFile(raceFile, homeDir, { unlink: true });
        }
      }
      return st;
    },
  };
  assert.throws(
    () => readSecureEnvJsonFile(raceFile, homeDir, { unlink: true, fsImpl: racingReader2Fs }),
    (err) => err instanceof LusorRefusal && /already consumed/.test(err.message),
    "second racing reader must be refused after winner unlinks the file",
  );
  assert.deepEqual(winnerBundle, { apiKey: "single-consumer-key" });
  assert.equal(fs.existsSync(raceFile), false);

  if (typeof process.getuid === "function" && process.getuid() !== 0) {
    const roHome = mkTmpDir(t, "rexphone-ro-home-");
    fs.chmodSync(roHome, 0o700);
    t.after(() => {
      try { fs.chmodSync(roHome, 0o700); } catch {}
    });
    const stuckFile = path.join(roHome, ".env.stuck01");
    fs.writeFileSync(stuckFile, JSON.stringify({ apiKey: "stuck-key" }), { mode: 0o600 });
    fs.chmodSync(stuckFile, 0o600);
    fs.chmodSync(roHome, 0o500);
    assert.throws(
      () => readSecureEnvJsonFile(stuckFile, roHome, { unlink: true }),
      /could not be removed/,
    );
    fs.chmodSync(roHome, 0o700);
    assert.equal(fs.existsSync(stuckFile), true);
  }
});

test("plugin.mjs parses --home and advertises its trusted x-rexphone-home in welcome", async (t) => {
  const customHome = mkTmpDir(t, "rexphone-plugin-home-");
  assert.equal(parsePluginArgs(["--home", customHome], {}).rexphoneHome, path.resolve(customHome));
  assert.equal(parsePluginArgs([`--home=${customHome}`], {}).rexphoneHome, path.resolve(customHome));
  assert.equal(
    buildCreatorSpec(customHome).flavors[0].options_schema.properties.env_file["x-rexphone-home"],
    path.resolve(customHome),
  );

  const { work, send, waitMsg } = createPluginHarness(t, {}, { rexphoneHome: customHome });
  send({ type: "hello", api_revision: 69, scratch_dir: work, data_endpoint: path.join(work, "home.sock") });
  const welcome = await waitMsg((m) => m.type === "welcome");
  assert.equal(
    welcome.creators[0].flavors[0].options_schema.properties.env_file["x-rexphone-home"],
    path.resolve(customHome),
  );
});

test("TerminalPhoneUI picker ignores out-of-bounds horizontal mouse clicks in pixel and cell modes", () => {
  const picked = [];
  const ui = new TerminalPhoneUI({
    write: () => {},
    onAction: () => {},
    onToolbar: () => {},
    onPickerSelect: (phone) => picked.push(phone.key),
    escTimeoutMs: 0,
  });
  ui.open({ columns: 40, rows: 16, cell_width: 8, cell_height: 16 });
  ui.openPickerLoading({ activeKey: "adb:a" });
  ui.setPickerPhones({
    activeKey: "adb:a",
    phones: [
      { key: "adb:a", name: "Phone A", label: "Android · USB", ready: true, state: "Ready" },
      { key: "adb:b", name: "Phone B", label: "Android · USB", ready: true, state: "Ready" },
    ],
  });

  const rowB = Array.from(ui.picker.rowMap.entries()).find(([, idx]) => idx === 1)?.[0];
  assert.ok(rowB, "expected mapped row for Phone B");
  const pyB = (rowB - 1) * 16 + 8;

  ui.feedInput(`\x1b[<0;0;${pyB}M\x1b[<0;0;${pyB}m`);
  ui.feedInput(`\x1b[<0;${40 * 8 + 1};${pyB}M\x1b[<0;${40 * 8 + 1};${pyB}m`);
  ui.feedInput(`\x1b[<0;999;${pyB}M\x1b[<0;999;${pyB}m`);
  assert.deepEqual(picked, [], "out-of-bounds pixel clicks must be ignored");

  ui.feedInput(`\x1b[<0;${40 * 8};${pyB}M\x1b[<0;${40 * 8};${pyB}m`);
  assert.deepEqual(picked, ["adb:b"], "right-edge in-bounds pixel click must select Phone B");

  picked.length = 0;
  ui.resize({ columns: 40, rows: 16, cell_width: 0, cell_height: 0 });
  const cellRowB = Array.from(ui.picker.rowMap.entries()).find(([, idx]) => idx === 1)?.[0];
  assert.ok(cellRowB);
  ui.feedInput(`\x1b[<0;0;${cellRowB}M\x1b[<0;0;${cellRowB}m`);
  ui.feedInput(`\x1b[<0;41;${cellRowB}M\x1b[<0;41;${cellRowB}m`);
  assert.deepEqual(picked, [], "out-of-bounds cell clicks must be ignored");

  ui.feedInput(`\x1b[<0;40;${cellRowB}M\x1b[<0;40;${cellRowB}m`);
  assert.deepEqual(picked, ["adb:b"], "right-edge in-bounds cell click must select Phone B");
  ui.close();
});

test("TerminalPhoneUI keeps [Phones] visible and clickable in narrow live splits without hijacking live typing", () => {
  const png = makePng(720, 1560, 64);

  for (const cols of [40, 35, 30, 28, 20, 9, 8]) {
    const layout = computeToolbarLayout(cols);
    const phonesBtn = layout.buttons.find((b) => b.id === "phones");
    assert.ok(phonesBtn, `cols=${cols}: [Phones] must be present in toolbar layout`);
    assert.ok(phonesBtn.colStart >= 1 && phonesBtn.colEnd <= cols, `cols=${cols}: [Phones] must fit within 1..${cols}`);
    for (const btn of layout.buttons) {
      assert.ok(btn.colStart >= 1 && btn.colEnd <= cols, `cols=${cols}: ${btn.id} must fit within 1..${cols}`);
    }

    const rendered = renderToolbarLine({ columns: cols, label: "Cloud Phone (Android · Lusor Cloud)", statusText: "Live" });
    const plainMatch = rendered.match(/\x1b\[38;5;252m([^\x1b]*)\x1b\[0m/);
    assert.ok(plainMatch, `cols=${cols}: expected toolbar line content`);
    assert.equal(plainMatch[1].length, cols, `cols=${cols}: rendered toolbar must fit exact column width`);
    assert.equal(
      plainMatch[1].slice(phonesBtn.colStart - 1, phonesBtn.colEnd),
      phonesBtn.label,
      `cols=${cols}: rendered [Phones] columns must match hit-test layout`,
    );

    const toolbarClicks = [];
    const actions = [];
    const ui = new TerminalPhoneUI({
      write: () => {},
      onAction: (a) => actions.push(a),
      onToolbar: (id) => toolbarClicks.push(id),
      escTimeoutMs: 0,
    });
    ui.open({ columns: cols, rows: 24, cell_width: 8, cell_height: 16 });
    assert.equal(ui.pushFrame(png), true);
    assert.equal(ui.status, "live");

    const phonesPxX = (phonesBtn.colStart - 1) * 8 + 4;
    ui.feedInput(`\x1b[<0;${phonesPxX};8M\x1b[<0;${phonesPxX};8m`);
    assert.deepEqual(toolbarClicks, ["phones"], `cols=${cols}: pixel click on [Phones] must open picker while live`);

    ui.feedInput("p");
    assert.deepEqual(actions, [{ type: "type", text: "p" }], `cols=${cols}: typing p while live must type into phone`);

    toolbarClicks.length = 0;
    ui.feedInput(`\x1b[<0;${cols * 8 + 16};8M\x1b[<0;${cols * 8 + 16};8m`);
    assert.deepEqual(toolbarClicks, [], `cols=${cols}: out-of-bounds pixel click on toolbar row must be ignored`);

    ui.resize({ columns: cols, rows: 24, cell_width: 0, cell_height: 0 });
    ui.feedInput(`\x1b[<0;${phonesBtn.colStart};1M\x1b[<0;${phonesBtn.colStart};1m`);
    assert.deepEqual(toolbarClicks, ["phones"], `cols=${cols}: cell click on [Phones] must open picker while live`);

    toolbarClicks.length = 0;
    ui.feedInput(`\x1b[<0;${cols + 1};1M\x1b[<0;${cols + 1};1m`);
    assert.deepEqual(toolbarClicks, [], `cols=${cols}: out-of-bounds cell click on toolbar row must be ignored`);

    ui.close();
  }
});
