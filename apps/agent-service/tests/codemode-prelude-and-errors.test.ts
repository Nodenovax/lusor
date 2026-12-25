import { describe, expect, test } from "bun:test";
import { withDeviceScriptPrelude } from "../src/extensions/device-tools.js";
import { allToolResultText, firstToolResultText } from "../src/extensions/mobile-use/elements.js";
import { capEventStringFields } from "../src/extensions/mobile-use/events.js";
import { boundCodemodeResult, registerToolEvents } from "../src/extensions/mobile-use/tool-events.js";
import type { MobileSession } from "../src/extensions/mobile-use/session.js";

type ToolCallRecord = { tool: string; args: Record<string, unknown> };
type MockToolHandler = (args: Record<string, unknown>) => unknown | Promise<unknown>;

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
  ...args: string[]
) => (...values: unknown[]) => Promise<unknown>;

function createMockTools(overrides: Partial<Record<string, MockToolHandler>> = {}) {
  const calls: ToolCallRecord[] = [];
  const defaults: Record<string, MockToolHandler> = {
    device_tap: () => ({ ok: true }),
    device_longTap: () => ({ ok: true }),
    device_fill: () => ({ ok: true }),
    device_wait: () => ({ ok: true }),
    device_openApp: () => ({ ok: true }),
    device_scroll: () => ({ ok: true }),
    device_swipe: () => ({ ok: true }),
    device_back: () => ({ ok: true }),
    device_pressHome: () => ({ ok: true }),
    device_press: () => ({ ok: true }),
    device_textContent: () => ({ text: "sample" }),
    device_isVisible: () => ({ visible: true }),
    device_count: () => ({ count: 1 }),
    device_goto: () => ({ ok: true }),
    device_snapshot: () => ({ seq: 1, app: "com.example", title: "Home", elements: [] }),
    device_screenshot: () => ({ width: 1080, height: 2400 }),
    device_scrape: () => ({ url: "app://example", screensRead: 1, reachedEnd: true }),
    device_crawl: () => ({ count: 0, end_proven: true, next: null, pages: [] }),
  };
  const tools: Record<string, (args: Record<string, unknown>) => Promise<unknown>> = {};
  for (const name of new Set([...Object.keys(defaults), ...Object.keys(overrides)])) {
    const handler = overrides[name] ?? defaults[name]!;
    tools[name] = async (args: Record<string, unknown>) => {
      calls.push({ tool: name, args });
      return await handler(args);
    };
  }
  return { tools, calls };
}

async function runPreludeScript(
  code: string,
  overrides: Partial<Record<string, MockToolHandler>> = {},
) {
  const { tools, calls } = createMockTools(overrides);
  const wrapped = withDeviceScriptPrelude(code, 30_000);
  const fn = new AsyncFunction("tools", wrapped);
  const value = await fn(tools);
  return { value, calls };
}

describe("AGENT_PAGE_PRELUDE via withDeviceScriptPrelude", () => {
  test("setTimeout delays via device_wait, chunks > 5000ms, clamps > 30000ms, and supports microtask zero/NaN delays", async () => {
    const single = await runPreludeScript(`
      let argGot = null;
      await new Promise((r) => setTimeout((v) => { argGot = v; r(); }, 2500, "done"));
      return argGot;
    `);
    expect(single.value).toBe("done");
    expect(single.calls).toEqual([{ tool: "device_wait", args: { ms: 2500 } }]);

    const chunked = await runPreludeScript(`
      await new Promise((r) => setTimeout(r, 12_300));
      return "ok";
    `);
    expect(chunked.value).toBe("ok");
    expect(chunked.calls).toEqual([
      { tool: "device_wait", args: { ms: 5000 } },
      { tool: "device_wait", args: { ms: 5000 } },
      { tool: "device_wait", args: { ms: 2300 } },
    ]);

    const clamped = await runPreludeScript(`
      await new Promise((r) => setTimeout(r, 90_000));
      return "clamped";
    `);
    expect(clamped.value).toBe("clamped");
    expect(clamped.calls).toEqual([
      { tool: "device_wait", args: { ms: 5000 } },
      { tool: "device_wait", args: { ms: 5000 } },
      { tool: "device_wait", args: { ms: 5000 } },
      { tool: "device_wait", args: { ms: 5000 } },
      { tool: "device_wait", args: { ms: 5000 } },
      { tool: "device_wait", args: { ms: 5000 } },
    ]);

    const immediate = await runPreludeScript(`
      const seen = [];
      await new Promise((r) => setTimeout(() => { seen.push("zero"); r(); }, 0));
      await new Promise((r) => setTimeout(() => { seen.push("neg"); r(); }, -10));
      await new Promise((r) => setTimeout(() => { seen.push("nan"); r(); }, Number.NaN));
      return seen;
    `);
    expect(immediate.value).toEqual(["zero", "neg", "nan"]);
    expect(immediate.calls).toEqual([]);
  });

  test("clearTimeout cancels before first wait and mid-chunk, and device_wait rejection does not invoke callback", async () => {
    const cancelledImmediate = await runPreludeScript(`
      let fired = false;
      const h = setTimeout(() => { fired = true; }, 2500);
      clearTimeout(h);
      await Promise.resolve();
      await Promise.resolve();
      return fired;
    `);
    expect(cancelledImmediate.value).toBe(false);
    expect(cancelledImmediate.calls).toEqual([]);

    let releaseFirstChunk: (() => void) | null = null;
    const cancelledMidChunk = await runPreludeScript(
      `
        let fired = false;
        const h = setTimeout(() => { fired = true; }, 12_000);
        await new Promise((r) => setTimeout(r, 0));
        clearTimeout(h);
        await new Promise((r) => setTimeout(r, 0));
        return fired;
      `,
      {
        device_wait: async () => {
          await new Promise<void>((resolve) => {
            releaseFirstChunk = resolve;
            queueMicrotask(() => releaseFirstChunk?.());
          });
          return { ok: true };
        },
      },
    );
    expect(cancelledMidChunk.value).toBe(false);
    expect(cancelledMidChunk.calls).toEqual([{ tool: "device_wait", args: { ms: 5000 } }]);

    const aborted = await runPreludeScript(
      `
        let fired = false;
        setTimeout(() => { fired = true; }, 1000);
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
        return fired;
      `,
      {
        device_wait: async () => {
          throw new Error("aborted");
        },
      },
    );
    expect(aborted.value).toBe(false);
    expect(aborted.calls).toEqual([{ tool: "device_wait", args: { ms: 1000 } }]);
  });

  test("page.openApp forwards plain objects, http(s) URLs, and package strings cleanly", async () => {
    const res = await runPreludeScript(`
      await page.openApp({ app: "com.android.settings" });
      await page.openApp({ app: "com.example.app", activity: ".MainActivity" });
      await page.openApp({ url: "https://example.com/path" });
      await page.openApp("https://example.org/docs");
      await page.openApp("com.android.chrome");
    `);
    expect(res.calls).toEqual([
      { tool: "device_openApp", args: { app: "com.android.settings" } },
      { tool: "device_openApp", args: { app: "com.example.app", activity: ".MainActivity" } },
      { tool: "device_openApp", args: { url: "https://example.com/path" } },
      { tool: "device_openApp", args: { url: "https://example.org/docs" } },
      { tool: "device_openApp", args: { app: "com.android.chrome" } },
    ]);
  });

  test("page.swipe supports direction strings, direction objects, {from,to}, and {startX,startY,endX,endY}", async () => {
    const res = await runPreludeScript(`
      await page.swipe("down");
      await page.swipe({ direction: "up" });
      await page.swipe({ from: { x: 100, y: 800 }, to: { x: 100, y: 200 } });
      await page.swipe({ startX: 50, startY: 400, endX: 550, endY: 400 });
    `);
    expect(res.calls).toEqual([
      { tool: "device_scroll", args: { direction: "down" } },
      { tool: "device_scroll", args: { direction: "up" } },
      { tool: "device_swipe", args: { startX: 100, startY: 800, endX: 100, endY: 200 } },
      { tool: "device_swipe", args: { startX: 50, startY: 400, endX: 550, endY: 400 } },
    ]);
  });

  test("Playwright aliases on page delegate cleanly to device_* tools", async () => {
    const res = await runPreludeScript(`
      await page.back();
      await page.home();
      await page.click({ ref: "e2" }, { timeout: 1500 });
      await page.click("e3");
      await page.wait(500);
      await page.wait({ selector: { text: "Loaded" }, timeout: 2000 });
      await page.press("Enter");
      await page.press("Search", { ref: "e1" }, { timeout: 1000 });
    `);
    expect(res.calls).toEqual([
      { tool: "device_back", args: {} },
      { tool: "device_pressHome", args: {} },
      { tool: "device_tap", args: { selector: { ref: "e2" }, timeout: 1500 } },
      { tool: "device_tap", args: { selector: { ref: "e3" } } },
      { tool: "device_wait", args: { ms: 500 } },
      { tool: "device_wait", args: { selector: { text: "Loaded" }, timeout: 2000 } },
      { tool: "device_press", args: { key: "Enter" } },
      { tool: "device_press", args: { key: "Search", selector: { ref: "e1" }, timeout: 1000 } },
    ]);
  });

  test("locator.last() resolves count - 1 for actions/queries, handles empty count, and refuses describe and refLocator", async () => {
    const matched = await runPreludeScript(
      `
        await page.getByText("Row").last().tap({ timeout: 2000 });
        const txt = await page.getByLabel("Item").last().textContent();
        const vis = await page.getByTestId("com.example:id/item").last().isVisible();
        const cnt = await page.getByText("Row").last().count();
        await page.getByText("Row").last().waitFor({ state: "visible", timeout: 1500 });
        return { txt, vis, cnt };
      `,
      {
        device_count: () => ({ count: 3 }),
        device_textContent: () => ({ text: "Last item" }),
        device_isVisible: () => ({ visible: true }),
      },
    );
    expect(matched.value).toEqual({ txt: "Last item", vis: true, cnt: 1 });
    expect(matched.calls).toEqual([
      { tool: "device_count", args: { selector: { text: "Row" } } },
      { tool: "device_tap", args: { selector: { text: "Row", index: 2 }, timeout: 2000 } },
      { tool: "device_count", args: { selector: { desc: "Item" } } },
      { tool: "device_textContent", args: { selector: { desc: "Item", index: 2 } } },
      { tool: "device_count", args: { selector: { res: "com.example:id/item" } } },
      { tool: "device_isVisible", args: { selector: { res: "com.example:id/item", index: 2 } } },
      { tool: "device_count", args: { selector: { text: "Row" } } },
      { tool: "device_count", args: { selector: { text: "Row" } } },
      { tool: "device_wait", args: { selector: { text: "Row", index: 2 }, state: "visible", timeout: 1500 } },
    ]);

    const empty = await runPreludeScript(
      `
        const vis = await page.getByText("Missing").last().isVisible();
        const cnt = await page.getByText("Missing").last().count();
        await page.getByText("Missing").last().waitFor({ state: "hidden" });
        await page.getByText("Missing").last().waitFor({ state: "detached" });
        const errors = [];
        for (const step of [
          () => page.getByText("Missing").last().tap(),
          () => page.getByText("Missing").last().textContent(),
          () => page.getByText("Missing").last().waitFor({ state: "visible" }),
        ]) {
          try {
            await step();
          } catch (e) {
            errors.push(e.message);
          }
        }
        return { vis, cnt, errors };
      `,
      {
        device_count: () => ({ count: 0 }),
      },
    );
    expect(empty.value).toEqual({
      vis: false,
      cnt: 0,
      errors: [
        'NotFoundError: page.getByText("Missing").last() matched 0 elements',
        'NotFoundError: page.getByText("Missing").last() matched 0 elements',
        'NotFoundError: page.getByText("Missing").last() matched 0 elements',
      ],
    });
    expect(empty.calls.slice(0, 4).every((c) => c.tool === "device_count")).toBe(true);
    expect(empty.calls.slice(4).map((c) => c.tool)).toEqual([
      "device_count", "device_wait", "device_count",
      "device_count", "device_wait", "device_count",
      "device_count", "device_wait", "device_count",
    ]);

    await expect(
      runPreludeScript(`page.getByDescription("share icon").last();`),
    ).rejects.toThrow(/does not support index/);

    await expect(
      runPreludeScript(`page.getByRef("e0").last();`),
    ).rejects.toThrow(/is not part of page/);
  });

  test("existing ref and describe index guards remain enforced", async () => {
    await expect(
      runPreludeScript(`await page.tap({ ref: "e0", index: 0 });`),
    ).rejects.toThrow(/snapshot ref targets do not support index/);

    await expect(
      runPreludeScript(`await page.click({ describe: "search icon", index: 0 });`),
    ).rejects.toThrow(/describe selectors do not support index/);

    await expect(
      runPreludeScript(`page.getByRef({ ref: "e0", index: 1 });`),
    ).rejects.toThrow(/snapshot ref targets do not support index/);

    await expect(
      runPreludeScript(`page.getByDescription("search icon").first();`),
    ).rejects.toThrow(/does not support index/);

    await expect(
      runPreludeScript(`page.getByDescription("search icon").nth(0);`),
    ).rejects.toThrow(/does not support index/);

    await expect(
      runPreludeScript(`await page.press("Enter", { ref: "e0", index: 0 });`),
    ).rejects.toThrow(/snapshot ref targets do not support index/);
  });
});

describe("allToolResultText and codemode tool-events persistence", () => {
  test("allToolResultText joins all text blocks and strips matching headed clock line", () => {
    const result = {
      content: [
        { type: "text", text: "[Device time: 10:00]" },
        { type: "text", text: "Script failed\nWall time 0.0 seconds\nOutput:\n" },
        { type: "image", data: "AAAA", mimeType: "image/png" },
        { type: "text", text: "Script error:\nReferenceError: nope is not defined" },
      ],
    };
    expect(firstToolResultText(result, "[Device time: 10:00]")).toBe(
      "Script failed\nWall time 0.0 seconds\nOutput:\n",
    );
    expect(allToolResultText(result, "[Device time: 10:00]")).toBe(
      "Script failed\nWall time 0.0 seconds\nOutput:\n\nScript error:\nReferenceError: nope is not defined",
    );
    expect(allToolResultText("plain text")).toBe("plain text");
    expect(allToolResultText(null)).toBe("");
  });

  test("registerToolEvents persists full redacted codemode Script error and clear non-script-tool refusal", async () => {
    type Handler = (event: Record<string, unknown>, ctx: Record<string, unknown>) => unknown;
    const handlers = new Map<string, Handler[]>();
    const writtenEvents: Array<{ type: string; data: Record<string, unknown> }> = [];

    const mockMobile = {
      pi: {
        on(name: string, fn: Handler) {
          const list = handlers.get(name) ?? [];
          list.push(fn);
          handlers.set(name, list);
        },
        sendUserMessage() {},
      },
      spendCapStopped: false,
      phoneOffline: null,
      streamStop: null,
      readEvidence: { noteTyped() {}, note() {}, noteImage() {} },
      provenance: { noteTyped() {} },
      sourceCorpus: { typed() {}, note() {}, image() {} },
      repeatWatch: false,
      endForNoProgress: async () => {},
      codemodeCalls: new Map(),
      repeatCallBefore: new Map(),
      typedTask: null,
      typedTaskRefusal: () => null,
      fieldCheck: null,
      typedTaskCalls: new Map(),
      questionGuard: null,
      questionCalls: new Map(),
      console,
      config: { session_id: "", control_url: "" },
      journalJudgeVerdict() {},
      egress: {
        project<T>(value: T): T {
          if (typeof value === "string") {
            return value.replaceAll("SECRET_TOKEN", "[REDACTED]") as T;
          }
          return value;
        },
      },
      codemodeScheduled: () => false,
      takeDeviceTicket() {},
      POST_SETTLE_NEUTRAL_TOOLS: new Set<string>(),
      postSettleCalls: new Map(),
      postSettleSeq: 0,
      startedToolCallsCount: 0,
      egressDeep: <T>(v: T) => v,
      toolMayCaptureUi: () => false,
      nextUiStateIndex: 0,
      replayCaptureEnabled: () => false,
      REPLAY_ACTION_TOOLS: new Set<string>(),
      allocateReplayStepIndex: () => 0,
      iterations: 1,
      lastAssistantInferenceModel: "test-model",
      modelSpec: () => "test-model",
      currentScreen: null,
      screenReadSeq: 0,
      appMapTargetLabel: () => "",
      appMap: { startSteps() {}, endSteps() {}, noteAction() {} },
      activeToolCalls: new Map(),
      journal() {},
      writeEvent(type: string, data: Record<string, unknown>) {
        writtenEvents.push({ type, data });
      },
      eventParentTool: () => ({}),
      eventScreen: (s: unknown) => s,
      publicModelLabel: () => "lusor",
      deviceClock: { value: null, takeLine: () => null },
      treeInContent: () => null,
      clockHeadedCalls: new Map(),
      seenImages: [],
      SEEN_IMAGES_KEPT: 4,
      releaseDeviceTicket() {},
      deviceMutationCalls: new Set(),
      toolCallsCount: 0,
      toolFailed: (_result: unknown, isError?: boolean) => isError === true,
      chainReportedFailure: () => false,
      toolCallCounts: {},
      chainScreens: new Map(),
      deviceEventCalls: new Map(),
      recordJudgeStep() {},
      askHumanSteering: new Map(),
      reserveReplayCapture: () => undefined,
      writeEventWithReplayFrame: async () => {},
    } as unknown as MobileSession;

    registerToolEvents(mockMobile);

    const runHandlers = async (name: string, event: Record<string, unknown>) => {
      const results: unknown[] = [];
      for (const fn of handlers.get(name) ?? []) {
        results.push(await fn(event, { abort() {}, model: undefined }));
      }
      return results;
    };

    const blockedRead = await runHandlers("tool_call", {
      toolCallId: "child-1",
      parentToolCallId: "cm-1",
      toolName: "read",
      input: { path: "skill://example/SKILL.md" },
    });
    expect(blockedRead[0]).toEqual({
      block: true,
      reason: expect.stringContaining("call 'read' directly as a top-level tool outside codemode"),
    });

    const blockedListApps = await runHandlers("tool_call", {
      toolCallId: "child-2",
      parentToolCallId: "cm-1",
      toolName: "list_apps",
      input: {},
    });
    expect(blockedListApps[0]).toEqual({
      block: true,
      reason: expect.stringContaining("call 'list_apps' directly as a top-level tool outside codemode"),
    });

    const blockedWatchVideo = await runHandlers("tool_call", {
      toolCallId: "child-3",
      parentToolCallId: "cm-1",
      toolName: "watch_video",
      input: {},
    });
    expect(blockedWatchVideo[0]).toEqual({
      block: true,
      reason: expect.stringContaining("call 'watch_video' directly as a top-level tool outside codemode"),
    });

    await runHandlers("tool_execution_start", {
      toolCallId: "cm-fail-1",
      toolName: "codemode",
      args: { code: "await page.openApp({ app: 'x' })" },
    });
    await runHandlers("tool_execution_end", {
      toolCallId: "cm-fail-1",
      toolName: "codemode",
      isError: true,
      result: {
        content: [
          { type: "text", text: "Script failed\nWall time 0.0 seconds\nOutput:\n" },
          {
            type: "text",
            text: "console line SECRET_TOKEN\nScript error:\nTypeError: Cannot read properties of undefined (reading 'x')",
          },
        ],
        details: { calls: [] },
      },
    });

    const completed = writtenEvents.find(
      (e) => e.type === "action_completed" && e.data.call_id === "cm-fail-1",
    );
    expect(completed).toBeDefined();
    expect(completed?.data.is_error).toBe(true);
    expect(completed?.data.result).toContain("Script error:");
    expect(completed?.data.result).toContain(
      "TypeError: Cannot read properties of undefined (reading 'x')",
    );
    expect(completed?.data.result).toContain("console line [REDACTED]");
    expect(String(completed?.data.result)).not.toContain("SECRET_TOKEN");

    const longOutput = "x".repeat(20_000);
    await runHandlers("tool_execution_start", {
      toolCallId: "cm-fail-2",
      toolName: "codemode",
      args: { code: "console.log('big')" },
    });
    await runHandlers("tool_execution_end", {
      toolCallId: "cm-fail-2",
      toolName: "codemode",
      isError: true,
      result: {
        content: [
          { type: "text", text: "Script failed\nWall time 1.2 seconds\nOutput:\n" },
          { type: "text", text: `${longOutput}\nScript error:\nRangeError: boom` },
        ],
        details: { calls: [] },
      },
    });

    const completedLong = writtenEvents.find(
      (e) => e.type === "action_completed" && e.data.call_id === "cm-fail-2",
    );
    expect(completedLong).toBeDefined();
    expect(String(completedLong?.data.result).length).toBeLessThanOrEqual(12_000);
    expect(completedLong?.data.result).toContain("Script error:\nRangeError: boom");
  });

  test("lastLocator auto-waits on initial 0 matches for actions and visible waitFor, while keeping queries and hidden waitFor fast", async () => {
    let waits = 0;
    const delayed = await runPreludeScript(
      `
        await page.getByText("Row").last().tap({ timeout: 4000 });
        await page.getByText("Row").last().fill("hello", { timeout: 3000 });
        await page.getByText("Row").last().press("Enter", { timeout: 2500 });
        await page.getByText("Row").last().longTap({ duration: 800, timeout: 2000 });
        const label = await page.getByText("Row").last().textContent({ timeout: 1500 });
        await page.getByText("Row").last().scrollIntoViewIfNeeded({ timeout: 3500 });
        await page.getByText("Row").last().waitFor({ state: "visible", timeout: 4500 });
        return label;
      `,
      {
        device_count: () => ({ count: waits > 0 ? 2 : 0 }),
        device_wait: (args) => {
          if (args.state === "visible") waits++;
          return { ok: true };
        },
        device_textContent: () => ({ text: "Row 2" }),
      },
    );
    expect(delayed.value).toBe("Row 2");
    expect(delayed.calls[0]).toEqual({ tool: "device_count", args: { selector: { text: "Row" } } });
    expect(delayed.calls[1]).toEqual({
      tool: "device_wait",
      args: { selector: { text: "Row" }, state: "visible", timeout: 4000 },
    });
    expect(delayed.calls[2]).toEqual({ tool: "device_count", args: { selector: { text: "Row" } } });
    expect(delayed.calls[3]).toEqual({
      tool: "device_tap",
      args: { selector: { text: "Row", index: 1 }, timeout: 4000 },
    });

    let visibleWaits = 0;
    const delayedWaitFor = await runPreludeScript(
      `await page.getByText("Delayed").last().waitFor({ state: "visible", timeout: 4500 });`,
      {
        device_count: () => ({ count: visibleWaits > 0 ? 3 : 0 }),
        device_wait: () => {
          visibleWaits++;
          return { ok: true };
        },
      },
    );
    expect(delayedWaitFor.calls).toEqual([
      { tool: "device_count", args: { selector: { text: "Delayed" } } },
      { tool: "device_wait", args: { selector: { text: "Delayed" }, state: "visible", timeout: 4500 } },
      { tool: "device_count", args: { selector: { text: "Delayed" } } },
      { tool: "device_wait", args: { selector: { text: "Delayed", index: 2 }, state: "visible", timeout: 4500 } },
    ]);

    await expect(
      runPreludeScript(
        `await page.getByText("Missing").last().tap({ timeout: 1000 });`,
        { device_count: () => ({ count: 0 }) },
      ),
    ).rejects.toThrow(/NotFoundError:/);

    const fastZero = await runPreludeScript(
      `
        const vis = await page.getByText("Absent").last().isVisible();
        const cnt = await page.getByText("Absent").last().count();
        await page.getByText("Absent").last().waitFor({ state: "hidden" });
        await page.getByText("Absent").last().waitFor({ state: "detached" });
        return { vis, cnt };
      `,
      { device_count: () => ({ count: 0 }) },
    );
    expect(fastZero.value).toEqual({ vis: false, cnt: 0 });
    expect(fastZero.calls.filter((c) => c.tool === "device_wait")).toEqual([]);
  });

  test("boundCodemodeResult enforces UTF-8 byte budget without splitting multi-byte sequences or dropping Script error", () => {
    const encoder = new TextEncoder();
    const cjkInput = `${"漢".repeat(6_000)}\nScript error:\nTypeError: cjk failure`;
    const cjkBounded = boundCodemodeResult(cjkInput);
    expect(encoder.encode(cjkBounded).byteLength).toBeLessThanOrEqual(12_000);
    expect(cjkBounded).toContain("Script error:\nTypeError: cjk failure");
    expect(Buffer.from(cjkBounded, "utf8").toString("utf8")).toBe(cjkBounded);

    const emojiInput = `${"😀".repeat(4_000)}\nScript error:\nRangeError: emoji failure`;
    const emojiBounded = boundCodemodeResult(emojiInput);
    expect(encoder.encode(emojiBounded).byteLength).toBeLessThanOrEqual(12_000);
    expect(emojiBounded).toContain("Script error:\nRangeError: emoji failure");
    expect(Buffer.from(emojiBounded, "utf8").toString("utf8")).toBe(emojiBounded);

    const eventCapped = capEventStringFields({ result: emojiBounded }) as { result: string };
    expect(eventCapped.result).toBe(emojiBounded);
    expect(eventCapped.result).toContain("Script error:\nRangeError: emoji failure");
  });
});
