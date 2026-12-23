import { describe, expect, test } from "bun:test";
import type { IndexedElement } from "../src/extensions/mobile-use/elements.js";
import type { MobileSession } from "../src/extensions/mobile-use/session.js";
import {
  classifyClearedField,
  createTyping,
  normalizeFieldText,
  typedDisplayMatches,
  type TypeMismatch,
} from "../src/extensions/mobile-use/typing.js";

function makeField(overrides: Partial<IndexedElement> = {}): IndexedElement {
  const text = overrides.text ?? "";
  return {
    index: 1,
    bounds: { left: 20, top: 100, right: 380, bottom: 160 },
    text,
    stable_id: "field-1",
    resource_id: "com.example.app:id/search_input",
    class_name: "android.widget.EditText",
    focused: true,
    field_text: "field_text" in overrides ? overrides.field_text : text,
    ...overrides,
  };
}

interface DispatchedCall {
  verb: string;
  params: Record<string, unknown>;
}

function makeTypingHarness(opts: {
  captures: IndexedElement[][];
  stealthInput?: boolean;
}) {
  const dispatched: DispatchedCall[] = [];
  const logs: string[] = [];
  let captureIdx = 0;

  const session = {
    config: {
      session_id: "s-typing-clear",
      stealth_input: opts.stealthInput ?? true,
    },
    egress: {
      scrub: (s: string) => s,
      project: (s: string) => s,
      hasSecret: () => false,
    },
    console: {
      info: (msg: string) => logs.push(msg),
      log: () => {},
      warn: () => {},
      error: () => {},
    },
    pi: {
      on: () => {},
    },
    screenshotsBlocked: () => false,
    provenance: { note: () => "" },
    lastInteractiveElements: [] as IndexedElement[],
    deviceMutationSeq: 1,
    matchTypedField: (els: readonly IndexedElement[], target: IndexedElement) =>
      els.find((e) => e.resource_id === target.resource_id && e.class_name === target.class_name),
    dispatchTypedVerb: async (verb: string, params: Record<string, unknown>) => {
      dispatched.push({ verb, params });
      return { ok: true as const };
    },
    maybeCapture: async () => {
      const next = opts.captures[captureIdx] ?? opts.captures[opts.captures.length - 1] ?? [];
      captureIdx++;
      session.lastInteractiveElements = next;
      return { shown: "", elements: "" };
    },
  };

  const typing = createTyping(session as unknown as MobileSession);
  return { typing, dispatched, logs };
}

describe("normalizeFieldText and hint matching", () => {
  test("strips leading and trailing zero-width format characters and whitespace", () => {
    expect(normalizeFieldText("\u200bSearch or ask")).toBe("Search or ask");
    expect(normalizeFieldText(" \uFEFF\u200C\u200D\u2060Search\u200B ")).toBe("Search");
    expect(normalizeFieldText("\u200b\u2060\uFEFF   ")).toBe("");
  });

  test("preserves internal ZWJ and ZWNJ joiners in normalizeFieldText", () => {
    const familyEmoji = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}";
    const persianWord = "می\u200Cخواهم";

    expect(normalizeFieldText(` \u200B${familyEmoji}\uFEFF `)).toBe(familyEmoji);
    expect(normalizeFieldText(`\u200B${persianWord}\u2060`)).toBe(persianWord);
  });

  test("typedDisplayMatches rejects glued placeholder-prefixed text and requires a hint separator", () => {
    expect(typedDisplayMatches("\u200bSearch or askmaple", "maple", false, "Search or ask")).toBe(false);
    expect(typedDisplayMatches("Search or askmaple", "maple", false, "Search or ask")).toBe(false);
    expect(typedDisplayMatches("Search or ask\nmaple", "maple", false, "Search or ask")).toBe(true);
    expect(typedDisplayMatches("maple, Search or ask", "maple", false, "Search or ask")).toBe(true);
  });

  test("typedDisplayMatches preserves internal joiners when removing leading or trailing hints", () => {
    const familyEmoji = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}";
    const persianWord = "می\u200Cخواهم";

    expect(typedDisplayMatches(`Search or ask: ${persianWord}`, persianWord, false, "Search or ask")).toBe(true);
    expect(typedDisplayMatches(`Search or ask: ${familyEmoji}`, familyEmoji, false, "Search or ask")).toBe(true);
    expect(typedDisplayMatches(`${familyEmoji}, Search or ask`, familyEmoji, false, "\u200bSearch or ask")).toBe(true);
    expect(typedDisplayMatches(`${persianWord} Search or ask`, persianWord, false, "Search or ask")).toBe(true);
    expect(typedDisplayMatches(`Search or ask: میخواهم`, persianWord, false, "Search or ask")).toBe(false);
  });
});

describe("classifyClearedField", () => {
  test("recognizes unflagged placeholder after typed suffix is cleared when preTypeField matches", () => {
    const preTypeField = makeField({ text: "\u200bSearch or ask" });
    const beforeField = makeField({ text: "\u200bSearch or askmaple" });
    const afterField = makeField({ text: "Search or ask" });
    const first: TypeMismatch = { actual: beforeField.text, moved: false, field: beforeField };

    expect(classifyClearedField({ afterField, first, typed: "maple", preTypeField })).toBe("placeholder");
  });

  test("handles suffix or prefix typed text with optional separating space when preTypeField matches", () => {
    const preTypeField = makeField({ text: "\u200bSearch or ask" });
    const suffixSpaceBefore = makeField({ text: "\u200bSearch or ask maple" });
    const prefixBefore = makeField({ text: "maple\u200bSearch or ask" });
    const prefixSpaceBefore = makeField({ text: "maple Search or ask" });
    const afterField = makeField({ text: "\u200bSearch or ask" });

    expect(
      classifyClearedField({
        afterField,
        first: { actual: suffixSpaceBefore.text, moved: false, field: suffixSpaceBefore },
        typed: "maple",
        preTypeField,
      }),
    ).toBe("placeholder");
    expect(
      classifyClearedField({
        afterField,
        first: { actual: prefixBefore.text, moved: false, field: prefixBefore },
        typed: "maple",
        preTypeField,
      }),
    ).toBe("placeholder");
    expect(
      classifyClearedField({
        afterField,
        first: { actual: prefixSpaceBefore.text, moved: false, field: prefixSpaceBefore },
        typed: "maple",
        preTypeField,
      }),
    ).toBe("placeholder");
  });

  test("rejects residual real text without matching pre-type placeholder as not_empty", () => {
    const beforeField = makeField({ text: "9123" });
    const afterField = makeField({ text: "9" });
    const first: TypeMismatch = { actual: beforeField.text, moved: false, field: beforeField };

    expect(
      classifyClearedField({
        afterField,
        first,
        typed: "123",
      }),
    ).toBe("not_empty");
    expect(
      classifyClearedField({
        afterField,
        first,
        typed: "123",
        preTypeField: makeField({ text: "" }),
      }),
    ).toBe("not_empty");
    expect(
      classifyClearedField({
        afterField,
        first,
        typed: "123",
        preTypeField: makeField({ text: "Search or ask" }),
      }),
    ).toBe("not_empty");
  });

  test("recognizes flagged hint with zero-width prefix as placeholder even when text did not change", () => {
    const beforeField = makeField({
      text: "\u200bSearch or ask",
      hint: "Search or ask",
    });
    const afterField = makeField({
      text: "\u200bSearch or ask",
      hint: "Search or ask",
    });
    const first: TypeMismatch = { actual: beforeField.text, moved: false, field: beforeField };

    expect(classifyClearedField({ afterField, first, typed: "maple" })).toBe("placeholder");
  });

  test("recognizes pre-type placeholder restored after partial type", () => {
    const preTypeField = makeField({ text: "\u200bSearch or ask" });
    const beforeField = makeField({ text: "\u200bSearch or asksam" });
    const afterField = makeField({ text: "Search or ask" });
    const first: TypeMismatch = { actual: beforeField.text, moved: false, field: beforeField };

    expect(
      classifyClearedField({
        afterField,
        first,
        typed: "sample query",
        preTypeField,
      }),
    ).toBe("placeholder");
  });

  test("returns empty when post-clear text is empty or only zero-width characters", () => {
    const beforeField = makeField({ text: "oldmaple" });
    const first: TypeMismatch = { actual: beforeField.text, moved: false, field: beforeField };

    expect(classifyClearedField({ afterField: makeField({ text: "" }), first, typed: "maple" })).toBe("empty");
    expect(
      classifyClearedField({ afterField: makeField({ text: "\u200b \uFEFF" }), first, typed: "maple" }),
    ).toBe("empty");
  });

  test("rejects no-op clear without flagged hint as not_empty", () => {
    const preTypeField = makeField({ text: "Search or ask" });
    const unchanged = makeField({ text: "Search or ask" });
    const first: TypeMismatch = { actual: unchanged.text, moved: false, field: unchanged };

    expect(
      classifyClearedField({
        afterField: unchanged,
        first,
        typed: "maple",
        preTypeField,
      }),
    ).toBe("not_empty");
  });

  test("rejects partial or unrelated post-clear text as not_empty", () => {
    const preTypeField = makeField({ text: "Search or ask" });
    const beforeField = makeField({ text: "existing draft maple" });
    const afterField = makeField({ text: "existing" });
    const first: TypeMismatch = { actual: beforeField.text, moved: false, field: beforeField };

    expect(
      classifyClearedField({
        afterField,
        first,
        typed: "maple",
        preTypeField,
      }),
    ).toBe("not_empty");
  });

  test("aborts non-empty password and secret fields as not_empty", () => {
    const pwBefore = makeField({
      text: "Enter passwordsecret",
      password: true,
      resource_id: "com.example:id/input",
    });
    const pwAfter = makeField({
      text: "Enter password",
      hint: "Enter password",
      password: true,
      resource_id: "com.example:id/input",
    });
    expect(
      classifyClearedField({
        afterField: pwAfter,
        first: { actual: pwBefore.text, moved: false, field: pwBefore },
        typed: "secret",
        preTypeField: makeField({ text: "Enter password", password: true, resource_id: "com.example:id/input" }),
      }),
    ).toBe("not_empty");

    const secureIdBefore = makeField({
      text: "PIN1234",
      resource_id: "com.example:id/password_field",
    });
    const secureIdAfter = makeField({
      text: "PIN",
      resource_id: "com.example:id/password_field",
    });
    expect(
      classifyClearedField({
        afterField: secureIdAfter,
        first: { actual: secureIdBefore.text, moved: false, field: secureIdBefore },
        typed: "1234",
      }),
    ).toBe("not_empty");

    const maskedBefore = makeField({ text: "••••••1234", resource_id: "com.example:id/input" });
    const maskedAfter = makeField({ text: "••••••", resource_id: "com.example:id/input" });
    expect(
      classifyClearedField({
        afterField: maskedAfter,
        first: { actual: maskedBefore.text, moved: false, field: maskedBefore },
        typed: "1234",
      }),
    ).toBe("not_empty");

    const emptyPassword = makeField({ text: "", password: true, resource_id: "com.example:id/password_field" });
    expect(
      classifyClearedField({
        afterField: emptyPassword,
        first: { actual: "••••", moved: false, field: maskedAfter },
        typed: "secret",
      }),
    ).toBe("empty");
  });
});

describe("retypeAndReadBack clear flag behavior", () => {
  test("sends clear: true on retry when clear leaves only an unflagged placeholder", async () => {
    const preTypeField = makeField({ text: "\u200bSearch or ask" });
    const beforeField = makeField({ text: "\u200bSearch or askmaple" });
    const afterClearField = makeField({ text: "Search or ask" });
    const afterRetypeField = makeField({ text: "maple" });

    const { typing, dispatched, logs } = makeTypingHarness({
      captures: [[afterClearField], [afterRetypeField]],
    });

    const mismatch = await typing.retypeAndReadBack(
      { actual: beforeField.text, moved: false, field: beforeField },
      "maple",
      undefined,
      {},
      undefined,
      preTypeField,
    );

    expect(mismatch).toBeNull();
    expect(dispatched.map((c) => c.verb)).toEqual(["clear", "type"]);
    expect(dispatched[1]?.params.clear).toBe(true);
    expect(dispatched[1]?.params.text).toBe("maple");
    expect(logs.some((l) => l.includes('"clear":"placeholder"'))).toBe(true);
  });

  test("detects glued placeholder-prefixed first fill with hint and retries via clear then type(clear: true)", async () => {
    const preTypeField = makeField({ text: "\u200bSearch or ask", hint: "Search or ask" });
    const afterFirstFill = makeField({ text: "\u200bSearch or askmaple", hint: "Search or ask" });
    const afterClearField = makeField({ text: "\u200bSearch or ask", hint: "Search or ask" });
    const afterRetypeField = makeField({ text: "maple", hint: "Search or ask" });

    const { typing, dispatched, logs } = makeTypingHarness({
      captures: [[afterFirstFill], [afterClearField], [afterRetypeField]],
    });

    const firstMismatch = await typing.typedFieldMismatch(preTypeField, "maple", undefined);
    expect(firstMismatch).not.toBeNull();
    expect(firstMismatch?.actual).toBe("\u200bSearch or askmaple");

    const retryMismatch = await typing.retypeAndReadBack(
      firstMismatch!,
      "maple",
      undefined,
      {},
      undefined,
      preTypeField,
    );

    expect(retryMismatch).toBeNull();
    expect(dispatched.map((c) => c.verb)).toEqual(["clear", "type"]);
    expect(dispatched[1]?.params.clear).toBe(true);
    expect(dispatched[1]?.params.text).toBe("maple");
    expect(logs.some((l) => l.includes('"clear":"placeholder"'))).toBe(true);
  });

  test("sends clear: true on retry when clear leaves a flagged hint with zero-width prefix", async () => {
    const beforeField = makeField({
      text: "\u200bSearch or ask",
      hint: "Search or ask",
    });
    const afterClearField = makeField({
      text: "\u200bSearch or ask",
      hint: "Search or ask",
    });
    const afterRetypeField = makeField({
      text: "maple",
      hint: "Search or ask",
    });

    const { typing, dispatched } = makeTypingHarness({
      captures: [[afterClearField], [afterRetypeField]],
    });

    const mismatch = await typing.retypeAndReadBack(
      { actual: beforeField.text, moved: false, field: beforeField },
      "maple",
      undefined,
    );

    expect(mismatch).toBeNull();
    expect(dispatched.map((c) => c.verb)).toEqual(["clear", "type"]);
    expect(dispatched[1]?.params.clear).toBe(true);
  });

  test("sends clear: false on retry when clear leaves the field genuinely empty", async () => {
    const beforeField = makeField({ text: "stalemaple" });
    const afterClearField = makeField({ text: "" });
    const afterRetypeField = makeField({ text: "maple" });

    const { typing, dispatched, logs } = makeTypingHarness({
      captures: [[afterClearField], [afterRetypeField]],
    });

    const mismatch = await typing.retypeAndReadBack(
      { actual: beforeField.text, moved: false, field: beforeField },
      "maple",
      undefined,
    );

    expect(mismatch).toBeNull();
    expect(dispatched.map((c) => c.verb)).toEqual(["clear", "type"]);
    expect(dispatched[1]?.params.clear).toBe(false);
    expect(logs.some((l) => l.includes('"clear":"empty"'))).toBe(true);
  });

  test("aborts without retyping when clear is a no-op on non-hint text", async () => {
    const unchangedField = makeField({ text: "existing text" });
    const { typing, dispatched, logs } = makeTypingHarness({
      captures: [[unchangedField]],
    });

    const mismatch = await typing.retypeAndReadBack(
      { actual: unchangedField.text, moved: false, field: unchangedField },
      "maple",
      undefined,
    );

    expect(mismatch).not.toBeNull();
    expect(mismatch?.uncleared).toBe(true);
    expect(mismatch?.actual).toBe("existing text");
    expect(dispatched.map((c) => c.verb)).toEqual(["clear"]);
    expect(logs.some((l) => l.includes('"clear":"not_empty"'))).toBe(true);
  });
});
