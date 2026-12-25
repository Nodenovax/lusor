import { describe, expect, test } from "bun:test";
import { resolveDeviceProfile } from "../src/device-profile.js";
import {
  createInteractEngine,
  matchElements,
  type InteractCheckerAnswer,
  type InteractCheckerImage,
  type InteractCheckerQuestion,
  type InteractDispatchOutcome,
  type InteractDispatchRequest,
  type InteractElement,
  type InteractScreenInput,
  type InteractSize,
  type InteractTransport,
} from "../src/interact-engine.js";

const ANDROID_SIZE: InteractSize = { width: 1080, height: 2400 };
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function makeElements(): InteractElement[] {
  return [
    { index: 1, label: "General", desc: "Open general settings", ident: "com.example:id/general", cls: "TextView", frame: [40, 240, 400, 88] },
    { index: 2, label: "Search", desc: "Search bar", ident: "com.example:id/search_input", cls: "EditText", frame: [40, 400, 900, 100] },
    { index: 3, label: "", desc: "Profile button", ident: "com.example:id/profile_btn", cls: "ImageButton", frame: [900, 120, 96, 96] },
    { index: 4, label: "Zero", desc: "Zero area", ident: "com.example:id/zero_area", cls: "Button", frame: [100, 600, 0, 0] },
  ];
}

function makeScreen(text: string, els: readonly InteractElement[] = makeElements()): InteractScreenInput<InteractElement> {
  return { text, els, size: ANDROID_SIZE, source: "tree", settled: true };
}

function createHarness(opts: {
  platform?: "android" | "ios";
  readMode?: "tree" | "hybrid";
  inlineCapture?: boolean;
  els?: readonly InteractElement[];
  refuse?: { verb: string; error: string };
} = {}) {
  const platform = opts.platform ?? "android";
  let readCalls = 0;
  let settleCalls = 0;
  let shotCalls = 0;
  let checkerCalls = 0;
  let inlineSeq = 0;
  const dispatched: InteractDispatchRequest[] = [];

  const ask = async (
    _purpose: string,
    _images: Record<string, InteractCheckerImage>,
    qs: Record<string, InteractCheckerQuestion>,
  ): Promise<Record<string, InteractCheckerAnswer>> => {
    checkerCalls++;
    const answers: Record<string, InteractCheckerAnswer> = {};
    for (const [key, q] of Object.entries(qs)) {
      answers[key] = q.type === "box"
        ? { box: { left: 0.4, right: 0.6, top: 0.3, bottom: 0.38 }, confidence: 0.92 }
        : { choice: "none", confidence: 0.95 };
    }
    return answers;
  };

  const transport: InteractTransport<InteractElement> = {
    platform,
    readMode: opts.readMode ?? "tree",
    profile: resolveDeviceProfile({
      platform,
      route: platform === "ios" ? "ios_native" : "android_dex",
      readMode: opts.readMode ?? "tree",
      swipeCatchSchema: platform === "ios" ? null : 2,
    }),
    size: () => ANDROID_SIZE,
    settle: async () => {
      settleCalls++;
    },
    shot: async () => {
      shotCalls++;
      return { data: TINY_PNG_BASE64, mimeType: "image/png", px: ANDROID_SIZE };
    },
    ask,
    dispatch: async (request): Promise<InteractDispatchOutcome<InteractElement>> => {
      dispatched.push(request);
      if (opts.refuse?.verb === request.verb) return { ok: false, error: opts.refuse.error };
      if (opts.inlineCapture && request.capture) {
        inlineSeq++;
        return { ok: true, settledCapture: makeScreen(`inline-${inlineSeq}`, opts.els) };
      }
      return { ok: true };
    },
    readScreen: async () => {
      readCalls++;
      return makeScreen(`screen-${readCalls}`, opts.els);
    },
  };

  return {
    engine: createInteractEngine(transport),
    dispatched,
    counts: () => ({ readCalls, settleCalls, shotCalls, checkerCalls }),
  };
}

describe("InteractEngine core parity", () => {
  test("consecutive tap, fill, scroll, press, and back stay at <= 1 read per action and reuse settled capture", async () => {
    const h = createHarness();
    h.engine.adoptRead(makeScreen("screen-initial"), { settled: true });

    const results = [
      await h.engine.tap({ selector: { kind: "text", value: "General" } }),
      await h.engine.fill({ selector: { kind: "res", value: "search_input" }, text: "coffee" }),
      await h.engine.scroll({ direction: "down" }),
      await h.engine.press({ key: "Enter" }),
      await h.engine.back(),
    ];

    for (const r of results) {
      expect(r.ok).toBe(true);
      expect(r.settledCapture?.screen).toBeDefined();
    }

    expect(h.counts()).toEqual({ readCalls: 5, settleCalls: 5, shotCalls: 0, checkerCalls: 0 });
    expect(h.dispatched.map((d) => d.verb)).toEqual(["tap", "tap", "type", "swipe", "key", "back"]);
    expect(h.dispatched[1]?.capture).toBe(false);

    const cached = await h.engine.read({ fresh: false });
    expect(cached.reused).toBe(true);
    expect(cached.screen.text).toBe("screen-5");
    expect(h.counts().readCalls).toBe(5);
  });

  test("inline settledCapture from dispatch triggers 0 extra readScreen and 0 settle calls", async () => {
    const h = createHarness({ inlineCapture: true });
    h.engine.adoptRead(makeScreen("screen-initial"), { settled: true });

    const tapRes = await h.engine.tap({ selector: { kind: "text", value: "General" } });
    const scrollRes = await h.engine.scroll({ direction: "down" });

    expect(tapRes.ok).toBe(true);
    expect(tapRes.settledCapture?.screen).toBe("inline-1");
    expect(scrollRes.ok).toBe(true);
    expect(scrollRes.settledCapture?.screen).toBe("inline-2");
    expect(h.counts()).toEqual({ readCalls: 0, settleCalls: 0, shotCalls: 0, checkerCalls: 0 });
  });

  test("raw direct tap, fill, and scroll dispatch with 0 reads and 0 checker calls", async () => {
    const h = createHarness({ readMode: "hybrid" });

    const tapRes = await h.engine.tap({ x: 240, y: 284, raw: true, capture: false });
    const fillRes = await h.engine.fill({ x: 490, y: 450, text: "tea", raw: true, capture: false });
    const scrollRes = await h.engine.scroll({ direction: "down", raw: true, capture: false });

    expect(tapRes.ok).toBe(true);
    expect(fillRes.ok).toBe(true);
    expect(scrollRes.ok).toBe(true);
    expect(h.dispatched.map((d) => d.verb)).toEqual(["tap", "tap", "type", "swipe"]);
    expect(h.dispatched[0]?.params).toMatchObject({ x: 240, y: 284 });
    expect(h.counts()).toEqual({ readCalls: 0, settleCalls: 0, shotCalls: 0, checkerCalls: 0 });
  });

  test("valid-frame selectors resolve directly with 0 checker calls while zero-area and indexed describe fail cleanly", async () => {
    const els: InteractElement[] = [
      ...makeElements(),
      { index: 5, label: "General", desc: "", ident: "com.example:id/general_two", cls: "TextView", frame: [40, 720, 400, 88] },
    ];
    const h = createHarness({ readMode: "tree", els });
    h.engine.adoptRead(makeScreen("screen-initial", els), { settled: true });

    expect(matchElements(els, { kind: "text", value: "General" }).map((e) => e.ident)).toEqual([
      "com.example:id/general",
      "com.example:id/general_two",
    ]);

    const byDesc = await h.engine.tap({ selector: { kind: "desc", value: "Profile button" }, capture: false });
    expect(byDesc.ok).toBe(true);
    expect(byDesc.point).toEqual({ x: 948, y: 168 });

    const byNth = await h.engine.tap({ selector: { kind: "text", value: "General", index: 1 }, capture: false });
    expect(byNth.ok).toBe(true);
    expect(byNth.point).toEqual({ x: 240, y: 764 });

    const zeroArea = await h.engine.tap({ selector: { kind: "res", value: "zero_area" }, capture: false });
    expect(zeroArea.ok).toBe(false);

    const readsBeforeIndexedDescribe = h.counts().readCalls;
    const indexedDescribe = await h.engine.tap({ selector: { kind: "describe", value: "icon", index: 0 }, capture: false });
    expect(indexedDescribe.ok).toBe(false);
    expect(indexedDescribe.error).toMatch(/index/i);

    expect(h.dispatched).toHaveLength(2);
    expect(h.counts().readCalls).toBe(readsBeforeIndexedDescribe);
    expect(h.counts().checkerCalls).toBe(0);
    expect(h.counts().shotCalls).toBe(0);
  });

  test("recent dispatches on iOS, invalidates earlier snapshot refs, and keeps clear unsupported", async () => {
    const h = createHarness({ platform: "ios", readMode: "tree" });
    const initial = h.engine.adoptRead(makeScreen("screen-initial"), { settled: true });
    expect(h.engine.resolveSnapshotRef("e0", initial.seq)?.semanticLabel).toBe("General");

    const recentRes = await h.engine.recent({ raw: true, capture: false });
    expect(recentRes).toMatchObject({ ok: true, verb: "recent" });
    expect(h.dispatched).toHaveLength(1);
    expect(h.dispatched[0]?.verb).toBe("recent");
    expect(h.dispatched[0]?.params).toEqual({});
    expect(h.engine.resolveSnapshotRef("e0", initial.seq)).toBeNull();
    expect(h.engine.snapshotRefs()).toEqual([]);

    const clearRes = await h.engine.clear({ raw: true, capture: false });
    expect(clearRes.ok).toBe(false);
    expect(clearRes.verb).toBe("clear");
    expect(clearRes.unsupported).toBe(true);
    expect(h.dispatched).toHaveLength(1);
  });

  describe("fill on an iPhone picker wheel", () => {
    const wheels: InteractElement[] = [
      { index: 1, label: "", value: "17 o\u2019clock", cls: "PickerWheel", frame: [140, 316, 60, 292] },
      { index: 2, label: "", value: "00 minutes", cls: "PickerWheel", frame: [204, 316, 50, 292] },
      { index: 3, label: "Title", ident: "title", cls: "TextField", frame: [40, 150, 300, 22] },
    ];

    test("sets the row with set_value at the wheel's centre, without a tap or typing", async () => {
      const h = createHarness({ platform: "ios", els: wheels });
      const snap = h.engine.adoptRead(makeScreen("wheels", wheels), { settled: true });

      const res = await h.engine.fill({ ref: "e1", seq: snap.seq, text: "35", capture: false });

      expect(res).toMatchObject({ ok: true, verb: "fill", ref: "e1", point: { x: 229, y: 462 } });
      expect(h.dispatched.map((d) => [d.verb, d.params])).toEqual([["set_value", { x: 229, y: 462, value: "35" }]]);
      expect(h.counts()).toEqual({ readCalls: 0, settleCalls: 0, shotCalls: 0, checkerCalls: 0 });
    });

    test("reports the runner's refusal of a row the wheel does not have", async () => {
      const error = "value_not_set: the wheel shows '00 minutes', not '75'";
      const h = createHarness({ platform: "ios", els: wheels, refuse: { verb: "set_value", error } });
      h.engine.adoptRead(makeScreen("wheels", wheels), { settled: true });

      expect(await h.engine.fill({ ref: "e1", text: "75", capture: false })).toMatchObject({ ok: false, verb: "fill", error });
      expect(h.dispatched).toHaveLength(1);
    });

    test("refuses a stale wheel ref before anything is sent", async () => {
      const h = createHarness({ platform: "ios", els: wheels });
      const snap = h.engine.adoptRead(makeScreen("wheels", wheels), { settled: true });
      await h.engine.fill({ ref: "e0", seq: snap.seq, text: "9", capture: false });

      const stale = await h.engine.fill({ ref: "e1", seq: snap.seq, text: "35", capture: false });

      expect(stale.ok).toBe(false);
      expect(stale.staleRef).toBeDefined();
      expect(h.dispatched.map((d) => d.verb)).toEqual(["set_value"]);
    });

    test("still taps and types into a text field beside the wheels", async () => {
      const h = createHarness({ platform: "ios", els: wheels });
      h.engine.adoptRead(makeScreen("wheels", wheels), { settled: true });

      expect((await h.engine.fill({ selector: { kind: "res", value: "title" }, text: "35", capture: false })).ok).toBe(true);
      expect(h.dispatched.map((d) => d.verb)).toEqual(["tap", "type"]);
    });
  });
});
