import { describe, expect, test } from "bun:test";
import type { ExtensionAPI, ToolDefinition } from "@earendil-works/pi-coding-agent";
import type {
  DeviceDriver,
  FrameOutcome,
  ScreenshotOutcome,
  VerbOutcome,
} from "@lusor/local/device-driver";
import type { StructuredNode } from "@lusor/format";
import {
  createMobileUseExtension,
  PICTURE_ONLY_TOOLS,
  TREE_DOWNGRADE_NOTICE,
} from "../src/extensions/mobile-use/session.js";

type EventHandler = (event: Record<string, unknown>, ctx: Record<string, unknown>) => unknown;

function makeNode(resourceId: string, text: string): StructuredNode & { package_name: string } {
  return {
    stable_id: resourceId,
    class_name: "android.widget.TextView",
    text,
    content_desc: "",
    resource_id: resourceId,
    package_name: "com.android.settings",
    depth: 0,
    visibility_pct: 100,
    bounds: { left: 20, top: 100, right: 400, bottom: 180 },
    flags: {
      clickable: true,
      enabled: true,
      focusable: true,
      focused: false,
      scrollable: false,
      checkable: false,
      checked: false,
      selected: false,
      long_clickable: false,
      password: false,
    },
  };
}

interface TestHarnessOptions {
  initialActiveTools?: string[];
  streamFrameOutcome?: FrameOutcome;
}

async function setupHybridSession(opts: TestHarnessOptions = {}) {
  const tools = new Map<string, ToolDefinition>();
  const handlers = new Map<string, EventHandler[]>();
  let activeTools = opts.initialActiveTools
    ? [...opts.initialActiveTools]
    : [
        "device_snapshot",
        "device_tap",
        "device_fill",
        "device_screenshot",
        "screenshot",
        "check_image",
        "watch_video",
        "list_apps",
        "codemode",
        "done",
      ];
  const setActiveCalls: string[][] = [];

  const pi = {
    on: (name: string, fn: EventHandler) => {
      const list = handlers.get(name) ?? [];
      list.push(fn);
      handlers.set(name, list);
    },
    registerTool: (def: ToolDefinition) => {
      tools.set(def.name, def);
    },
    appendEntry: () => undefined,
    getActiveTools: () => [...activeTools],
    setActiveTools: (next: string[]) => {
      setActiveCalls.push([...next]);
      activeTools = [...next];
    },
    setThinkingLevel: () => undefined,
  } as unknown as ExtensionAPI;

  const streamOutcome: FrameOutcome = opts.streamFrameOutcome ?? {
    answered: false,
    status: 404,
    body: "no_stream",
    reason: "never_started",
    miss: "no_stream",
  };

  const driver: DeviceDriver = {
    async dispatch(): Promise<VerbOutcome> {
      return { answered: true, reply: { ok: true } };
    },
    async capture() {
      return {
        answered: true,
        reply: {
          nodes: [makeNode("com.android.settings:id/title", "Settings")],
          screen_dimensions: "1080x2400",
        },
      };
    },
    async shell() {
      return { answered: true, reply: { status: "sent" } };
    },
    async takeScreenshot(): Promise<ScreenshotOutcome> {
      return { answered: false, status: 503, body: "unavailable" };
    },
    async latestScreenshot(): Promise<FrameOutcome> {
      return { answered: false, status: 404, body: "none" };
    },
    async streamFrame(): Promise<FrameOutcome> {
      return streamOutcome;
    },
    async deviceDetails() {
      return null;
    },
    async vaultCapability() {
      return null;
    },
    async foregroundApp() {
      return { bundleId: "com.android.settings", name: "Settings" };
    },
    async channelShell() {
      return { answered: true, reply: { success: true, output: "" } };
    },
    async clipboard() {
      return { answered: true, reply: { ok: true } };
    },
    async stopRecording() {
      return { ok: true, status: 200, reply: null };
    },
    async startRecording() {
      return { ok: true, status: 200, reply: null };
    },
    async holdSavedFrames() {
      return { ok: true, status: 200, reply: null };
    },
    async readScreen() {
      return { answered: false, status: 501, body: "unused" };
    },
  };

  const ext = createMobileUseExtension(
    {
      MOBILE_USE_PLATFORM: "android",
      MOBILE_USE_OWN_ANDROID: "1",
      MOBILE_USE_DEVICE_SHELL: "1",
      MOBILE_USE_DEVICE_ID: "dev-tree-downgrade",
      MOBILE_USE_SESSION_ID: "sess-tree-downgrade",
      MOBILE_USE_READ_MODE: "hybrid",
      MOBILE_USE_ADB_POST_DELAY_MS: "0",
      MOBILE_USE_TASK: "Inspect settings",
    },
    { deviceDriver: driver },
  );
  await ext(pi);

  const emitToolResult = async (event: {
    toolName: string;
    toolCallId: string;
    content: Array<{ type: "text"; text: string }>;
    details?: Record<string, unknown>;
    isError?: boolean;
    parentToolCallId?: string;
  }) => {
    let current = { ...event };
    for (const handler of handlers.get("tool_result") ?? []) {
      const patch = await handler(current, {});
      if (patch && typeof patch === "object" && "content" in patch && Array.isArray(patch.content)) {
        current = { ...current, content: patch.content as Array<{ type: "text"; text: string }> };
      }
    }
    return current;
  };

  const emitBeforeAgentStart = async () => {
    let systemPrompt: string | undefined;
    const messages: Array<{ customType?: string; content?: string; display?: boolean }> = [];
    const ctx = {
      abort: () => undefined,
      sessionManager: {
        getHeader: () => undefined,
        getEntries: () => [],
        getBranch: () => [],
        getSessionFile: () => undefined,
      },
    };
    for (const handler of handlers.get("before_agent_start") ?? []) {
      const res = await handler(
        { messageType: "user", prompt: "Inspect settings", systemPrompt: "" },
        ctx,
      );
      if (res && typeof res === "object") {
        if ("systemPrompt" in res && typeof res.systemPrompt === "string") {
          systemPrompt = res.systemPrompt;
        }
        if ("message" in res && res.message && typeof res.message === "object") {
          messages.push(res.message as { customType?: string; content?: string; display?: boolean });
        }
      }
    }
    return { systemPrompt, messages };
  };

  return {
    tools,
    getActiveTools: () => [...activeTools],
    setActiveCalls,
    emitToolResult,
    emitBeforeAgentStart,
  };
}

describe("hybrid-to-tree downgrade active tool filtering", () => {
  test("drops device_screenshot and picture-only tools on no_stream downgrade and delivers one-time tree notice", async () => {
    const harness = await setupHybridSession();
    const screenshotTool = harness.tools.get("screenshot");
    const snapshotTool = harness.tools.get("device_snapshot");
    expect(screenshotTool).toBeDefined();
    expect(snapshotTool).toBeDefined();

    const progress = { cursor: { next: "read screen" }, list: [] };
    const dummyCtx = {} as never;

    const shotResult = await screenshotTool!.execute("call-1", { progress }, undefined, undefined, dummyCtx);
    const shotText = shotResult.content.map((c) => ("text" in c ? c.text : "")).join("\n");
    expect(shotText).toContain("device_snapshot");

    expect(harness.setActiveCalls).toHaveLength(1);
    expect(harness.getActiveTools()).toEqual([
      "device_snapshot",
      "device_tap",
      "device_fill",
      "list_apps",
      "codemode",
      "done",
    ]);
    for (const picTool of PICTURE_ONLY_TOOLS) {
      expect(harness.getActiveTools()).not.toContain(picTool);
    }

    const snapResult = await snapshotTool!.execute("call-2", { progress }, undefined, undefined, dummyCtx);
    const firstResult = await harness.emitToolResult({
      toolName: "device_snapshot",
      toolCallId: "call-2",
      content: snapResult.content.filter((c): c is { type: "text"; text: string } => c.type === "text"),
      details: snapResult.details as Record<string, unknown>,
    });
    const firstText = firstResult.content.map((c) => c.text).join("\n");
    expect(firstText).toContain(TREE_DOWNGRADE_NOTICE);
    expect(firstText).toContain("device_screenshot");
    expect(firstText).toContain("tree-only");

    const secondResult = await harness.emitToolResult({
      toolName: "device_snapshot",
      toolCallId: "call-3",
      content: [{ type: "text", text: '{"seq":2,"elements":[]}' }],
    });
    const secondText = secondResult.content.map((c) => c.text).join("\n");
    expect(secondText).not.toContain(TREE_DOWNGRADE_NOTICE);

    await screenshotTool!.execute("call-4", { progress }, undefined, undefined, dummyCtx);
    expect(harness.setActiveCalls).toHaveLength(1);

    const nextTurn = await harness.emitBeforeAgentStart();
    expect(nextTurn.systemPrompt).toBeDefined();
    expect(nextTurn.systemPrompt).not.toContain("watch_video({maxSeconds?");
    expect(nextTurn.messages.some((m) => m.customType === "lusor-tree-downgrade")).toBe(false);
  });

  test("delivers tree downgrade notice via before_agent_start if not yet consumed by tool_result", async () => {
    const harness = await setupHybridSession();
    const progress = { cursor: { next: "read screen" }, list: [] };
    await harness.tools.get("screenshot")!.execute("call-1", { progress }, undefined, undefined, {} as never);

    const nextTurn = await harness.emitBeforeAgentStart();
    expect(nextTurn.messages).toContainEqual({
      customType: "lusor-tree-downgrade",
      content: TREE_DOWNGRADE_NOTICE,
      display: false,
    });

    const laterResult = await harness.emitToolResult({
      toolName: "device_snapshot",
      toolCallId: "call-2",
      content: [{ type: "text", text: '{"seq":1,"elements":[]}' }],
    });
    expect(laterResult.content.map((c) => c.text).join("\n")).not.toContain(TREE_DOWNGRADE_NOTICE);
  });

  test("does not call setActiveTools when active tools are empty or already exclude picture-only tools", async () => {
    const emptyHarness = await setupHybridSession({ initialActiveTools: [] });
    const progress = { cursor: { next: "read screen" }, list: [] };
    await emptyHarness.tools.get("screenshot")!.execute("call-1", { progress }, undefined, undefined, {} as never);
    expect(emptyHarness.setActiveCalls).toHaveLength(0);
    expect(emptyHarness.getActiveTools()).toEqual([]);

    const filteredHarness = await setupHybridSession({
      initialActiveTools: ["device_snapshot", "device_tap", "list_apps", "done"],
      streamFrameOutcome: {
        answered: false,
        status: 404,
        body: "stream dropped",
        reason: "dropped",
        miss: "no_stream",
      },
    });
    await filteredHarness.tools.get("screenshot")!.execute("call-2", { progress }, undefined, undefined, {} as never);
    expect(filteredHarness.setActiveCalls).toHaveLength(0);
    expect(filteredHarness.getActiveTools()).toEqual(["device_snapshot", "device_tap", "list_apps", "done"]);

    const result = await filteredHarness.emitToolResult({
      toolName: "device_snapshot",
      toolCallId: "call-3",
      content: [{ type: "text", text: '{"seq":1,"elements":[]}' }],
    });
    expect(result.content.map((c) => c.text).join("\n")).toContain(TREE_DOWNGRADE_NOTICE);
  });
});
