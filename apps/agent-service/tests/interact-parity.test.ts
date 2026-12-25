import { describe, expect, test } from "bun:test";
import type { ExtensionToolContext } from "@earendil-works/pi-coding-agent";
import { resolveDeviceProfile } from "@lusor/local/device-profile";
import {
  createInteractEngine,
  type InteractCheckerAnswer,
  type InteractCheckerImage,
  type InteractCheckerQuestion,
  type InteractDispatchRequest,
  type InteractScreenInput,
} from "@lusor/local/interact-engine";
import {
  createDeviceRuns,
  DeviceScriptError,
  type DeviceElement,
  type DeviceHooks,
} from "../src/extensions/device-tools.js";

const SCREEN_SIZE = { width: 1080, height: 2400 };
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function makeElements(title: "Settings" | "General"): DeviceElement[] {
  return title === "General"
    ? [
        { index: 1, label: "About", desc: "About this phone", ident: "com.example:id/about", cls: "TextView", frame: [40, 240, 400, 88] },
        { index: 2, label: "Search", desc: "Search field", ident: "com.example:id/search_input", cls: "EditText", frame: [40, 400, 900, 100] },
      ]
    : [
        { index: 1, label: "General", desc: "Open general settings", ident: "com.example:id/general", cls: "TextView", frame: [40, 240, 400, 88] },
        { index: 2, label: "Search", desc: "Search field", ident: "com.example:id/search_input", cls: "EditText", frame: [40, 400, 900, 100] },
        { index: 3, label: "Display", desc: "Display settings", ident: "com.example:id/display", cls: "TextView", frame: [40, 560, 400, 88] },
      ];
}

function serializeScreen(title: "Settings" | "General", els: readonly DeviceElement[]): string {
  return JSON.stringify({
    app: "com.android.settings",
    title,
    elements: els.map((e) => ({
      type: e.cls,
      ...(e.label ? { text: e.label } : {}),
      ...(e.desc ? { desc: e.desc } : {}),
      ...(e.ident ? { res: e.ident } : {}),
      box: [e.frame[0], e.frame[1], e.frame[0] + e.frame[2], e.frame[1] + e.frame[3]],
    })),
  });
}

function createHarness(opts: { platform?: "android" | "ios"; readMode?: "tree" | "hybrid"; readyOnAsk?: number; els?: DeviceElement[] } = {}) {
  const platform = opts.platform ?? "android";
  const mode = opts.readMode ?? "tree";
  let screenTitle: "Settings" | "General" = "Settings";
  let readCalls = 0;
  let shotCalls = 0;
  let checkerCalls = 0;
  let onWaitCalls = 0;
  const dispatched: InteractDispatchRequest[] = [];

  const shot = async () => {
    shotCalls++;
    return { data: TINY_PNG_BASE64, mimeType: "image/png", px: SCREEN_SIZE };
  };

  const ask = async (
    _purpose: string,
    _images: Record<string, InteractCheckerImage>,
    qs: Record<string, InteractCheckerQuestion>,
  ): Promise<Record<string, InteractCheckerAnswer>> => {
    checkerCalls++;
    const hit = opts.readyOnAsk === undefined || checkerCalls >= opts.readyOnAsk;
    const answers: Record<string, InteractCheckerAnswer> = {};
    for (const [key, q] of Object.entries(qs)) {
      answers[key] = q.type === "noul"
        ? { noul: hit ? 0.94 : 0.08 }
        : { box: { left: 0.4, right: 0.6, top: 0.2, bottom: 0.28 }, confidence: 0.91 };
    }
    return answers;
  };

  const engine = createInteractEngine<DeviceElement>({
    platform,
    readMode: mode,
    profile: resolveDeviceProfile({
      platform,
      route: platform === "ios" ? "ios_native" : "android_dex",
      readMode: mode,
      swipeCatchSchema: platform === "ios" ? null : 2,
      checkerConfigured: mode === "hybrid",
    }),
    size: () => SCREEN_SIZE,
    shot,
    ask,
    dispatch: async (request) => {
      dispatched.push(request);
      if (request.verb === "tap" && Number(request.params.y) === 284) screenTitle = "General";
      return { ok: true };
    },
    readScreen: async (): Promise<InteractScreenInput<DeviceElement>> => {
      readCalls++;
      const els = opts.els ?? makeElements(screenTitle);
      const text = serializeScreen(screenTitle, els);
      return { text, tree: text, els, size: SCREEN_SIZE, source: "tree", app: "com.android.settings", settled: true };
    },
  });

  const hooks: DeviceHooks = {
    platform,
    sessionId: "parity-session",
    readMode: mode,
    checkerConfigured: mode === "hybrid",
    requireChecker: false,
    egress: { project: (value) => value },
    size: () => SCREEN_SIZE,
    shot,
    ask,
    readTree: async () => {
      const r = await engine.read({ fresh: true, raw: true });
      return { els: [...r.screen.els], text: r.screen.text };
    },
    engine,
    currentEls: () => (engine.currentEls ? [...engine.currentEls] : undefined),
    readScreen: async () => (await engine.read({ fresh: true, raw: true })).screen.text,
    openUrl: async () => ({ ok: false, text: "", details: {} }),
    backButton: () => null,
    progress: async () => {},
    mayContinue: () => true,
    mutationSeq: () => engine.mutationSeq,
    foregroundApp: () => "com.android.settings",
    foregroundNow: async () => "com.android.settings",
    currentTree: () => engine.currentTree,
    onWait: () => {
      onWaitCalls++;
    },
  };

  const runs = createDeviceRuns(hooks);
  const snapshot = async (callId: string) => {
    const r = await engine.read({ fresh: true, raw: false });
    runs.noteRead(callId, { els: [...r.screen.els], text: r.screen.text }, "tree");
    return r.screen;
  };

  return { engine, runs, dispatched, snapshot, counts: () => ({ readCalls, shotCalls, checkerCalls, onWaitCalls }) };
}

function resultText(res: Record<string, unknown>): string {
  const content = res.content;
  if (!Array.isArray(content)) return "";
  return content
    .map((item) => (typeof item === "object" && item !== null && "text" in item && typeof item.text === "string" ? item.text : ""))
    .join("\n");
}

function isResultError(res: Record<string, unknown>): boolean {
  if (res.isError === true) return true;
  const details = res.details;
  return typeof details === "object" && details !== null && "error" in details && details.error === true;
}

async function expectStaleRef(promise: Promise<unknown>): Promise<DeviceScriptError> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(DeviceScriptError);
    if (err instanceof DeviceScriptError) {
      expect(err.kind).toBe("StaleRefError");
      expect(err.message).toMatch(/StaleRefError/);
      return err;
    }
  }
  throw new Error("expected StaleRefError");
}

describe("DeviceRun + InteractEngine snapshot ref parity", () => {
  const ctx = {} as ExtensionToolContext;

  test("snapshot followed by direct { ref, seq } tap and fill dispatches with 0 checker and 0 shot calls", async () => {
    const h = createHarness({ readMode: "tree" });
    const snap = await h.snapshot("snap-1");
    expect(snap.seq).toBe(1);
    expect(snap.els.map((e) => e.ref)).toEqual(["e0", "e1", "e2"]);

    const tapRes = await h.runs.execute("tap-1", undefined, undefined, ctx, (sig, run) =>
      run.tap({ ref: "e0", seq: snap.seq }, sig, ctx),
    );
    expect(isResultError(tapRes)).toBe(false);
    expect(h.engine.snapshotSeq).toBe(2);

    const fillRes = await h.runs.execute("fill-1", undefined, undefined, ctx, (sig, run) =>
      run.fill({ ref: "e1", seq: h.engine.snapshotSeq, value: "coffee" }, sig, ctx),
    );
    expect(isResultError(fillRes)).toBe(false);
    expect(h.dispatched.map((d) => d.verb)).toEqual(["tap", "tap", "type"]);
    expect(h.counts()).toEqual({ readCalls: 3, shotCalls: 0, checkerCalls: 0, onWaitCalls: 0 });
  });

  test("explicit wait and out-of-band mutation reject stale { ref, seq } with StaleRefError and 0 dispatches", async () => {
    const h = createHarness({ readMode: "tree" });
    const snap1 = await h.snapshot("snap-1");

    const waitRes = await h.runs.execute("wait-1", undefined, undefined, ctx, (sig, run) =>
      run.wait({ ms: 1 }, sig, ctx),
    );
    expect(isResultError(waitRes)).toBe(false);
    expect(h.engine.disclosedRead).toBeNull();

    const waitErr = await expectStaleRef(
      h.runs.execute("tap-stale", undefined, undefined, ctx, (sig, run) =>
        run.tap({ ref: "e0", seq: snap1.seq }, sig, ctx),
      ),
    );
    expect(waitErr.message).toMatch(/Fresh screen:/);
    expect(h.dispatched).toHaveLength(0);

    const snap2 = await h.snapshot("snap-2");
    h.engine.noteMutation();

    await expectStaleRef(
      h.runs.execute("fill-stale", undefined, undefined, ctx, (sig, run) =>
        run.fill({ ref: "e1", seq: snap2.seq, value: "tea" }, sig, ctx),
      ),
    );
    expect(h.dispatched).toHaveLength(0);
  });

  test("immediate-hit waitFor preserves active snapshot refs with 0 extra reads while sleeping poll retires them", async () => {
    const immediate = createHarness({ readMode: "hybrid", readyOnAsk: 1 });
    const snapImmediate = await immediate.snapshot("snap-1");
    const readsBeforeImmediate = immediate.counts().readCalls;

    const hitRes = await immediate.runs.execute("wait-hit", undefined, undefined, ctx, (sig, run) =>
      run.wait({ selector: { text: "General" }, timeout: 1000 }, sig, ctx),
    );
    expect(isResultError(hitRes)).toBe(false);
    expect(immediate.counts().readCalls).toBe(readsBeforeImmediate);
    expect(immediate.engine.disclosedRead?.seq).toBe(snapImmediate.seq);

    const tapAfterImmediate = await immediate.runs.execute("tap-ok", undefined, undefined, ctx, (sig, run) =>
      run.tap({ ref: "e0", seq: snapImmediate.seq }, sig, ctx),
    );
    expect(isResultError(tapAfterImmediate)).toBe(false);
    expect(immediate.dispatched.map((d) => d.verb)).toEqual(["tap"]);

    const sleeping = createHarness({ readMode: "hybrid", readyOnAsk: 2 });
    const snapSleeping = await sleeping.snapshot("snap-1");

    const pollRes = await sleeping.runs.execute("wait-poll", undefined, undefined, ctx, (sig, run) =>
      run.wait({ selector: { text: "Ready" }, timeout: 2000 }, sig, ctx),
    );
    expect(isResultError(pollRes)).toBe(false);
    expect(sleeping.counts().onWaitCalls).toBe(1);
    expect(sleeping.engine.disclosedRead).toBeNull();

    await expectStaleRef(
      sleeping.runs.execute("tap-stale", undefined, undefined, ctx, (sig, run) =>
        run.tap({ ref: "e0", seq: snapSleeping.seq }, sig, ctx),
      ),
    );
    expect(sleeping.dispatched).toHaveLength(0);
  });

  test("fill sets an iPhone picker wheel by ref or selector, even to a percent, and never taps, types or drags", async () => {
    const els: DeviceElement[] = [
      { index: 1, label: "", desc: "", ident: "", value: "17 o\u2019clock", cls: "PickerWheel", frame: [140, 316, 60, 292] },
      { index: 2, label: "Tip", desc: "", ident: "", value: "10%", cls: "PickerWheel", frame: [204, 316, 50, 292] },
      { index: 3, label: "Volume", desc: "", ident: "", cls: "Slider", frame: [40, 700, 600, 40] },
    ];
    const h = createHarness({ platform: "ios", els });
    const snap = await h.snapshot("snap-1");

    const byRef = await h.runs.execute("fill-ref", undefined, undefined, ctx, (sig, run) =>
      run.fill({ ref: "e0", seq: snap.seq, value: "9" }, sig, ctx),
    );
    const bySelector = await h.runs.execute("fill-text", undefined, undefined, ctx, (sig, run) =>
      run.fill({ selector: { text: "Tip" }, value: "30%" }, sig, ctx),
    );

    expect(isResultError(byRef)).toBe(false);
    expect(isResultError(bySelector)).toBe(false);
    expect(h.dispatched.map((d) => [d.verb, d.params])).toEqual([
      ["set_value", { x: 170, y: 462, value: "9" }],
      ["set_value", { x: 229, y: 462, value: "30%" }],
    ]);
    expect(h.counts()).toMatchObject({ shotCalls: 0, checkerCalls: 0 });
  });

  test("fill on Android does not treat PickerWheel elements as iOS picker wheels for ref or selector", async () => {
    const els: DeviceElement[] = [
      { index: 1, label: "Month", desc: "", ident: "", cls: "PickerWheel", frame: [140, 316, 200, 100] },
      { index: 2, label: "Level", desc: "", ident: "", cls: "PickerWheel", frame: [100, 500, 400, 80], range: { min: 0, max: 100, current: 10 } },
    ];
    const h = createHarness({ platform: "android", els });
    const snap = await h.snapshot("snap-1");

    const refTextRes = await h.runs.execute("fill-android-ref", undefined, undefined, ctx, (sig, run) =>
      run.fill({ ref: "e0", seq: snap.seq, value: "May" }, sig, ctx),
    );
    const selTextRes = await h.runs.execute("fill-android-sel", undefined, undefined, ctx, (sig, run) =>
      run.fill({ selector: { text: "Month" }, value: "June" }, sig, ctx),
    );

    const snap2 = await h.snapshot("snap-2");
    const refSliderRes = await h.runs.execute("fill-android-slider-ref", undefined, undefined, ctx, (sig, run) =>
      run.fill({ ref: "e1", seq: snap2.seq, value: "50%" }, sig, ctx),
    );
    const selSliderRes = await h.runs.execute("fill-android-slider-sel", undefined, undefined, ctx, (sig, run) =>
      run.fill({ selector: { text: "Level" }, value: "50%" }, sig, ctx),
    );

    for (const res of [refTextRes, selTextRes, refSliderRes, selSliderRes]) {
      expect(isResultError(res)).toBe(false);
      expect(resultText(res)).not.toContain("set picker wheel");
    }
    expect(resultText(refTextRes)).toContain("filled");
    expect(resultText(selTextRes)).toContain("filled");
    expect(resultText(refSliderRes)).toContain("slider");
    expect(resultText(selSliderRes)).toContain("slider");
    expect(h.dispatched.some((d) => d.verb === "set_value")).toBe(false);
    expect(h.dispatched.map((d) => d.verb)).toEqual(["tap", "type", "tap", "type", "tap", "swipe", "tap", "swipe"]);
  });
});
