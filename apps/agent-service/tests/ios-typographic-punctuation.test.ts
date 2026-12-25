import { AsyncLocalStorage } from "node:async_hooks";
import { describe, expect, test } from "bun:test";
import type { ScreenView } from "../src/screen-reader.js";
import type { ShellCommandResult } from "../src/extensions/mobile-use/dispatch.js";
import { registerIos } from "../src/extensions/mobile-use/ios.js";
import type { MobileSession } from "../src/extensions/mobile-use/session.js";
import {
  createTyping,
  foldTypographicPunctuation,
  iosShowsTyped,
  typedDisplayMatches,
  verifyScreenTypedView,
} from "../src/extensions/mobile-use/typing.js";

function okCommand(commandId: string, capture?: unknown): ShellCommandResult {
  return {
    ok: true,
    stdout: "",
    stderr: "",
    exit_code: 0,
    command_id: commandId,
    ...(capture !== undefined ? { capture } : {}),
  };
}

function makeScreenView(reads: ScreenView["reads"]): ScreenView {
  const els: ScreenView["els"] = reads.map((r) => ({
    index: null,
    type: "text" as const,
    src: "screen" as const,
    label: r.text,
    desc: "",
    ident: "",
    cls: "",
    value: "",
    on: null,
    frame: [...r.frame] as [number, number, number, number],
  }));
  return {
    seq: 1,
    at: 1,
    ms: {},
    app: "",
    shot: { data: "", mimeType: "image/png" },
    pending: null,
    covered: false,
    size: { width: 393, height: 852 },
    title: "",
    reads,
    els,
    text: JSON.stringify({
      elements: els.map((e) => ({ text: e.label })),
    }),
  };
}

interface DispatchedTypeCall {
  verb: string;
  params: Record<string, unknown>;
  options?: Record<string, unknown>;
}

function makeIosTransportHarness(opts: {
  onType: (params: Record<string, unknown>, callIndex: number) => ShellCommandResult;
  readBackTrees?: string[];
  iosReadCap?: number;
}) {
  const calls: DispatchedTypeCall[] = [];
  const logs: string[] = [];
  let typeCallCount = 0;
  let stateCallCount = 0;
  const trees = opts.readBackTrees ?? [];

  const session: Record<string, unknown> = {
    config: {
      platform: "ios",
      session_id: "s-ios-typographic",
      stealth_input: false,
      adb_post_delay_ms: 0,
      halt_on_interruption: false,
    },
    typedSecretValues: new Set<string>(),
    redactSecretsFromString: (s: string) => s,
    deviceClock: { ready: async () => {} },
    ensureScrubRegistryComplete: async () => null,
    takeEarlyScreenIo: () => undefined,
    console: {
      log: () => {},
      info: (msg: string) => logs.push(msg),
      warn: () => {},
      error: () => {},
    },
    pi: { on: () => {} },
    noteCaptureForSaveHold: async () => {},
    elementsShowRegisteredValue: () => false,
    noteScreen: () => {},
    noteScreenRead: () => {},
    readElementIds: () => {},
    keepStreamShot: async () => ({ ok: true as const }),
    screenReaderFor: async () => null,
    readScreenWithApp: async () => {
      throw new Error("unexpected screen reader call");
    },
    commitScreenRead: async () => {},
    SCREEN_READ_FAILED_TEXT: "screen unread",
    registerToolMU: () => {},
    byokScreen: false,
    screenSession: false,
    deviceReadFields: () => ({}),
    deviceProgressField: () => undefined,
    processProgressField: async () => {},
    screenSnapshotResult: async () => ({ content: [], details: {} }),
    byokScreenSnapshot: async () => ({ content: [], details: {} }),
    noteDeviceRead: (_id: string, res: unknown) => res,
    firstScreenAsTheAppReads: () => {},
    readPolicy: { base: "tree" },
    deviceProfile: async () => ({}),
    screenReaderNow: () => null,
    readIsCurrent: () => true,
    iosTakesHidKeys: async () => true,
    screenshotsBlocked: () => false,
    sleepWithAbort: async () => false,
    launching: async (_app: string, run: () => Promise<unknown>) => run(),
    sessionShotCache: { clear: () => {}, get: async () => null },
    sessionCheckerProblem: () => "disabled",
    jevAskEgress: async () => {
      throw new Error("unexpected checker call");
    },
    onJudgeUsage: () => {},
    dispatchContext: new AsyncLocalStorage(),
    iosTapGestureRefusal: async () => null,
    shellDispatchOutcome: (r: ShellCommandResult) =>
      r.ok ? { ok: true } : { ok: false, error: r.error_message, ...(r.unsupported ? { unsupported: true } : {}) },
    IOS_READ_CAP: opts.iosReadCap ?? 500,
    pictureReader: null,
    registerDeviceMode: () => {},
    deviceScriptHooks: () => ({}),
    interactEngine: undefined,
    egress: {
      scrub: (s: string) => s,
      project: (s: string) => s,
      hasSecret: () => false,
    },
    provenance: { note: () => "" },
    typeVaultSecret: async () => ({ content: [], details: {} }),
    probeForegroundApp: async () => null,
    mapShot: async () => ({ error: "disabled" }),
    captureForScreen: async () => null,
    frameTakenAt: new WeakMap(),
    markDeviceMutation: () => {},
    awaitReplayCapturesBeforeMutation: async () => {},
    IOS_TYPED_LINE_PT: 24,
    deviceMutationSeq: 1,
    deviceMutationAtMs: 0,
    lastInputAckAtMs: 0,
    iosReadSettles: true,
    lastInteractiveElements: [],
    lastCaptureNodes: [],
    matchTypedField: () => undefined,
    maybeCapture: async () => null,
    enrichChromeOnlyTree: async () => null,
    dispatchTypedVerb: async (
      verb: string,
      params: Record<string, unknown>,
      _signal?: AbortSignal,
      options?: Record<string, unknown>,
    ): Promise<ShellCommandResult> => {
      calls.push({ verb, params: { ...params }, options });
      if (verb === "type") {
        const res = opts.onType(params, typeCallCount);
        typeCallCount++;
        return res;
      }
      if (verb === "get_ui_state") {
        const tree = trees[Math.min(stateCallCount, Math.max(0, trees.length - 1))] ?? "";
        stateCallCount++;
        return okCommand(`cmd-${stateCallCount}`, {
          a11y_tree: tree,
          phone_state: { packageName: "com.example.notes" },
          device_context: { screen_bounds: { width: 393, height: 852 } },
        });
      }
      return okCommand("cmd-other");
    },
  };

  const typing = createTyping(session as unknown as MobileSession);
  session.typedValueMatches = typing.typedValueMatches;
  session.typeMismatchMessage = typing.typeMismatchMessage;
  session.typedLiteralNote = () => "";
  session.logTypeRetry = typing.logTypeRetry;

  registerIos(session as unknown as MobileSession);
  const transport = (session as unknown as MobileSession).activeTransport;
  if (!transport) throw new Error("registerIos did not set activeTransport");
  return { transport, calls, logs };
}

describe("foldTypographicPunctuation", () => {
  test("folds all 16 typographic punctuation and space code points to ASCII equivalents", () => {
    expect(foldTypographicPunctuation("\u2018\u2019\u201B\u2032")).toBe("''''");
    expect(foldTypographicPunctuation("\u201C\u201D\u201F\u2033")).toBe('""""');
    expect(foldTypographicPunctuation("\u2010\u2011\u2013\u2014\u2212")).toBe("-----");
    expect(foldTypographicPunctuation("a\u00A0b\u202Fc\u2009d")).toBe("a b c d");
  });

  test("preserves plain ASCII and genuinely unmappable Unicode unchanged", () => {
    expect(foldTypographicPunctuation("Hello, world! 'test' \"ok\" - 123")).toBe(
      "Hello, world! 'test' \"ok\" - 123",
    );
    expect(foldTypographicPunctuation("café 東京 😀")).toBe("café 東京 😀");
    const zwj = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}";
    expect(foldTypographicPunctuation(zwj)).toBe(zwj);
  });
});

describe("typedDisplayMatches typographic punctuation folding", () => {
  test("matches straight display against curly/typographic typed input and vice versa", () => {
    expect(typedDisplayMatches("don't", "don\u2019t", false)).toBe(true);
    expect(typedDisplayMatches("don\u2019t", "don't", false)).toBe(true);
    expect(typedDisplayMatches('"quoted" - item', "\u201Cquoted\u201D \u2014 item", false)).toBe(true);
    expect(typedDisplayMatches("\u201Cquoted\u201D \u2013 item", '"quoted" - item', false)).toBe(true);
    expect(typedDisplayMatches("100 USD", "100\u00A0USD", false)).toBe(true);
    expect(typedDisplayMatches("100\u202Fkm", "100 km", false)).toBe(true);
    expect(typedDisplayMatches("5-3", "5\u22123", false)).toBe(true);
  });

  test("handles appended text, numeric affixes, and hints without weakening mismatch detection", () => {
    expect(typedDisplayMatches("Note: don\u2019t forget", "don't forget", true)).toBe(true);
    expect(typedDisplayMatches("Note: don't forget", "don\u2019t forget", true)).toBe(true);
    expect(typedDisplayMatches("$\u00A01,250.50", "1250.50", false)).toBe(true);
    expect(typedDisplayMatches("100\u202F%", "100", false)).toBe(true);
    expect(typedDisplayMatches("Search or ask: don\u2019t", "don't", false, "Search or ask")).toBe(true);
    expect(typedDisplayMatches("Search or askmaple", "maple", false, "Search or ask")).toBe(false);
    expect(typedDisplayMatches("cafe", "café", false)).toBe(false);
    expect(typedDisplayMatches("dont", "don\u2019t", false)).toBe(false);
    expect(typedDisplayMatches('a"b', "a\u2019b", false)).toBe(false);
  });
});

describe("iosShowsTyped and verifyScreenTypedView typographic punctuation folding", () => {
  const edges = [20, 360] as const;

  test("matches OCR straight vs curly quotes, dashes, and NBSP in both directions", () => {
    const straightReads = [{ text: 'It\'s "ready" - 10 km', frame: [24, 120, 220, 24] as const }];
    const curlyTyped = "It\u2019s \u201Cready\u201D \u2014 10\u00A0km";
    expect(iosShowsTyped(straightReads, curlyTyped, false, edges)).toBe(true);

    const curlyReads = [{ text: "It\u2019s \u201Cready\u201D \u2014 10\u202Fkm", frame: [24, 120, 220, 24] as const }];
    const straightTyped = 'It\'s "ready" - 10 km';
    expect(iosShowsTyped(curlyReads, straightTyped, false, edges)).toBe(true);
  });

  test("matches clipped long text with typographic punctuation differences", () => {
    const clippedStraight = [{ text: "…message - don't forget", frame: [24, 120, 320, 24] as const }];
    expect(
      iosShowsTyped(clippedStraight, "It\u2019s a very long message \u2014 don\u2019t forget", false, edges),
    ).toBe(true);

    const clippedCurly = [{ text: "…message \u2014 don\u2019t forget", frame: [24, 120, 320, 24] as const }];
    expect(
      iosShowsTyped(clippedCurly, "It's a very long message - don't forget", false, edges),
    ).toBe(true);
  });

  test("strips trailing caret artifact cleanly when display uses curly quotes for straight input", () => {
    const view = makeScreenView([{ text: "don\u2019t|", frame: [24, 120, 90, 24], junk: false }]);
    const result = verifyScreenTypedView({
      view,
      typed: "don't",
      appended: false,
      frame: { x: 20, y: 100, width: 340, height: 60 },
      fallbackSize: { width: 393, height: 852 },
      lineTolerancePt: 24,
    });
    expect(result.mismatch).toBeNull();
    expect(result.view.reads[0]?.text).toBe("don\u2019t");
    expect(result.view.els[0]?.label).toBe("don\u2019t");
  });

  test("rejects genuine non-punctuation mismatches", () => {
    const reads = [{ text: "cafe", frame: [24, 120, 80, 24] as const }];
    expect(iosShowsTyped(reads, "café", false, edges)).toBe(false);
  });
});

describe("iOS transport type dispatch HID unmapped retry", () => {
  test("does zero retries on normal success path", async () => {
    const { transport, calls } = makeIosTransportHarness({
      onType: () => okCommand("cmd-1"),
      readBackTrees: [
        'TextField, {{20, 100}, {340, 44}}, value: don\'t, Keyboard Focused',
      ],
    });

    const outcome = await transport.dispatch({
      verb: "type",
      params: { text: "don\u2019t", clear: true },
      capture: false,
    });

    expect(outcome.ok).toBe(true);
    const typeCalls = calls.filter((c) => c.verb === "type");
    expect(typeCalls).toHaveLength(1);
    expect(typeCalls[0]?.params.text).toBe("don\u2019t");
  });

  test("retries once with folded ASCII on 'no HID key mapping' and accepts folded or smart-punctuated read-back", async () => {
    const { transport, calls } = makeIosTransportHarness({
      onType: (params) => {
        const text = String(params.text ?? "");
        if (/[\u2018\u2019\u201C\u201D\u2014\u00A0]/.test(text)) {
          return {
            ok: false,
            error_message: "no HID key mapping for character '\\u2019'",
            unsupported: true,
          };
        }
        return okCommand("cmd-retry");
      },
      readBackTrees: [
        'TextField, {{20, 100}, {340, 44}}, value: It\u2019s "done" - 5 km, Keyboard Focused',
      ],
    });

    const outcome = await transport.dispatch({
      verb: "type",
      params: { text: "It\u2019s \u201Cdone\u201D \u2014 5\u00A0km", clear: true },
      capture: false,
    });

    expect(outcome.ok).toBe(true);
    const typeCalls = calls.filter((c) => c.verb === "type");
    expect(typeCalls).toHaveLength(2);
    expect(typeCalls[0]?.params.text).toBe("It\u2019s \u201Cdone\u201D \u2014 5\u00A0km");
    expect(typeCalls[1]?.params.text).toBe('It\'s "done" - 5 km');
  });

  test("uses folded text on subsequent iosTypeReadBack retry after HID unmapped recovery", async () => {
    const { transport, calls } = makeIosTransportHarness({
      onType: (params) => {
        const text = String(params.text ?? "");
        if (/[\u2019]/.test(text)) {
          return { ok: false, error_message: "No HID key mapping for U+2019" };
        }
        return okCommand("cmd-ok");
      },
      readBackTrees: [
        'TextField, {{20, 100}, {340, 44}}, value: partial, Keyboard Focused',
        'TextField, {{20, 100}, {340, 44}}, value: don\'t, Keyboard Focused',
      ],
    });

    const outcome = await transport.dispatch({
      verb: "type",
      params: { text: "don\u2019t", clear: true },
      capture: false,
    });

    expect(outcome.ok).toBe(true);
    const typeCalls = calls.filter((c) => c.verb === "type");
    expect(typeCalls).toHaveLength(3);
    expect(typeCalls[0]?.params.text).toBe("don\u2019t");
    expect(typeCalls[1]?.params.text).toBe("don't");
    expect(typeCalls[2]?.params.text).toBe("don't");
    expect(typeCalls[2]?.params.clear).toBe(true);
  });

  test("preserves fail-closed refusal without retry for unmappable emoji, CJK, and accented characters", async () => {
    for (const unmappable of ["hello 😀", "東京", "café"]) {
      const { transport, calls } = makeIosTransportHarness({
        onType: () => ({
          ok: false,
          error_message: `no HID key mapping for input "${unmappable}"`,
          unsupported: true,
        }),
      });

      const outcome = await transport.dispatch({
        verb: "type",
        params: { text: unmappable, clear: true },
        capture: false,
      });

      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.error).toContain("no HID key mapping");
        expect(outcome.unsupported).toBe(true);
      }
      expect(calls.filter((c) => c.verb === "type")).toHaveLength(1);
    }
  });

  test("preserves fail-closed refusal when folded retry still fails on unmappable Unicode", async () => {
    const { transport, calls } = makeIosTransportHarness({
      onType: (params) => ({
        ok: false,
        error_message: `no HID key mapping for "${String(params.text ?? "")}"`,
        unsupported: true,
      }),
    });

    const outcome = await transport.dispatch({
      verb: "type",
      params: { text: "don\u2019t 😀", clear: true },
      capture: false,
    });

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.error).toBe('no HID key mapping for "don\'t 😀"');
      expect(outcome.unsupported).toBe(true);
    }
    const typeCalls = calls.filter((c) => c.verb === "type");
    expect(typeCalls).toHaveLength(2);
    expect(typeCalls[0]?.params.text).toBe("don\u2019t 😀");
    expect(typeCalls[1]?.params.text).toBe("don't 😀");
  });

  test("does not retry on unrelated dispatch errors even when text contains curly quotes", async () => {
    const { transport, calls } = makeIosTransportHarness({
      onType: () => ({
        ok: false,
        error_message: "device busy",
      }),
    });

    const outcome = await transport.dispatch({
      verb: "type",
      params: { text: "don\u2019t", clear: true },
      capture: false,
    });

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.error).toBe("device busy");
    expect(calls.filter((c) => c.verb === "type")).toHaveLength(1);
  });

  test("accepts capped iOS read-back prefix when typographic punctuation differs", async () => {
    const { transport } = makeIosTransportHarness({
      iosReadCap: 10,
      onType: () => okCommand("cmd-cap"),
      readBackTrees: [
        'TextField, {{20, 100}, {340, 44}}, value: It\u2019s a lon, Keyboard Focused',
      ],
    });

    const outcome = await transport.dispatch({
      verb: "type",
      params: { text: "It's a long message that exceeds the read cap", clear: true },
      capture: false,
    });

    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(String(outcome.details?.literal_note ?? "")).toContain("reads back only the first 10 characters");
    }
  });

  test("preserves leading numeric minus sign while keeping typographic minus and phone/date formatting matches", () => {
    expect(typedDisplayMatches("\u22125", "5", false)).toBe(false);
    expect(typedDisplayMatches("-5", "5", false)).toBe(false);
    expect(typedDisplayMatches("\u2212 5", "5", false)).toBe(false);
    expect(typedDisplayMatches("-$5", "5", false)).toBe(false);
    expect(typedDisplayMatches("-5%", "5", false)).toBe(false);
    expect(typedDisplayMatches("5", "-5", false)).toBe(false);

    expect(typedDisplayMatches("\u22125", "-5", false)).toBe(true);
    expect(typedDisplayMatches("-5", "\u22125", false)).toBe(true);
    expect(typedDisplayMatches("\u22121,000", "-1000", false)).toBe(true);

    expect(typedDisplayMatches("555-1234", "5551234", false)).toBe(true);
    expect(typedDisplayMatches("2026-12-24", "20261224", false)).toBe(true);
    expect(typedDisplayMatches("(555) 123-4567", "5551234567", false)).toBe(true);

    expect(iosShowsTyped([{ text: "\u22125", frame: [20, 100, 40, 24] }], "5", false, [0, 393])).toBe(false);
    expect(iosShowsTyped([{ text: "-5", frame: [20, 100, 40, 24] }], "5", false, [0, 393])).toBe(false);
    expect(iosShowsTyped([{ text: "\u221212345", frame: [20, 100, 90, 24] }], "12345", false, [0, 393])).toBe(false);
    expect(iosShowsTyped([{ text: "5", frame: [20, 100, 40, 24] }], "-5", false, [0, 393])).toBe(false);
    expect(iosShowsTyped([{ text: "\u22125", frame: [20, 100, 40, 24] }], "-5", false, [0, 393])).toBe(true);
    expect(iosShowsTyped([{ text: "\u22125|", frame: [20, 100, 40, 24] }], "-5", false, [0, 393])).toBe(true);
    expect(iosShowsTyped([{ text: "555-1234", frame: [20, 100, 100, 24] }], "5551234", false, [0, 393])).toBe(true);
  });
});
