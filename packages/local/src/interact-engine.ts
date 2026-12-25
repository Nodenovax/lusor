import { PRESS_KEYS, type OnlyFilter, type PressKey, type Verbosity } from "@lusor/format";
import type { JevAnswer, JevImage, JevQuestion } from "./checker.js";
import type { DeviceDetails } from "./device-driver.js";
import {
  observedRoute,
  resolveDeviceProfile,
  type DeviceFacts,
  type DeviceProfile,
  type DeviceRoute,
  type ProfileReadMode,
} from "./device-profile.js";
import {
  kindOf,
  locate,
  revalidating,
  shotCache,
  strictMultiMatch,
  tapSize,
  visibleWords,
  type JudgeAsk,
  type Located,
  type LocateIo,
  type Shot,
} from "./interact-core.js";
import {
  interruptionLook,
  pastInterruptions,
  type InterruptionAnswers,
  type InterruptionFrame,
  type InterruptionJudge,
  type InterruptionKind,
  type InterruptionPress,
  type InterruptionSeen,
} from "./interruption.js";
import { iosEdgeBack } from "./ios-rows.js";
import { swipeOffKeyboard, type KeyboardGuard, type SwipeLine } from "./keyboard-rect.js";
import { TREE_READS_NO_PICTURE } from "./read-gate.js";
import { planPageScroll, type PageScroll } from "./scroll-planner.js";

export { visibleWords };

export type InteractFrame = readonly [number, number, number, number];
export type InteractSize = { width: number; height: number };
export type InteractPoint = { x: number; y: number };
export type InteractScrollDirection = "up" | "down" | "left" | "right";
export type InteractReadSource = "tree" | "screen";
export type InteractLocatedBy = "checker" | "tree" | "ref";
export type InteractSelectorKind = "text" | "desc" | "res" | "describe";
export type InteractInterruptionMode = "off" | "passcode" | "all";
export type InteractSendGateSkip = "mechanical";
export type InteractReadFresh = boolean | "verified" | { after: number };
export type InteractCheckerImage = JevImage;
export type InteractCheckerQuestion = JevQuestion;
export type InteractCheckerAnswer = JevAnswer;

export const INTERACT_PRESS_KEY_CODES: Readonly<Record<PressKey, number>> = {
  Enter: 66,
  Backspace: 67,
  Tab: 61,
  Escape: 111,
  ArrowUp: 19,
  ArrowDown: 20,
  ArrowLeft: 21,
  ArrowRight: 22,
  Search: 66,
};

export const INTERACT_A11Y_PRESS_KEYS: readonly PressKey[] = ["Enter", "Backspace", "Search"];
export const INTERACT_A11Y_KEY_CODES: ReadonlySet<number> = new Set([3, 4, 66, 67, 187]);
export const INTERACT_IOS_HID_KEYS: Partial<Record<PressKey, "backspace" | "tab" | "escape">> = {
  Backspace: "backspace",
  Tab: "tab",
  Escape: "escape",
};

const DEFAULT_SWIPE_MS = 300;
const DEFAULT_LONG_TAP_MS = 1000;
const DEFAULT_IOS_EDGE_SIZE: InteractSize = { width: 430, height: 932 };
const STOPPED_MESSAGE = "stopped: the run was stopped before this action finished";
const SECURE_ENTRY_MESSAGE = "screenshots are briefly unavailable while a secure entry is being requested";
const BARE_INDEX_ERROR = 'bare element index targeting is not supported; pass a snapshot ref ({ ref: "e0" }) or a selector ({ text, desc, or res, with optional 0-based index })';
const REF_INDEX_ERROR = "snapshot ref targets do not support index; pass a single ref";
const DESCRIBE_INDEX_ERROR = "describe selectors do not support index; name the specific occurrence in describe instead";

export class InteractStoppedError extends Error {
  override readonly name = "InteractStoppedError";
  readonly aborted = true;
  constructor(verb?: string) {
    super(verb ? `${verb}: ${STOPPED_MESSAGE}` : STOPPED_MESSAGE);
  }
}

export interface StaleRefErrorOptions<E extends InteractElement = InteractElement> {
  ref: string;
  expectedSeq: number | null;
  currentSeq: number;
  screen: InteractScreen<E> | null;
  reason?: string;
}

export class StaleRefError<E extends InteractElement = InteractElement> extends Error {
  override readonly name = "StaleRefError";
  readonly code = "stale_ref" as const;
  readonly ref: string;
  readonly expectedSeq: number | null;
  readonly currentSeq: number;
  readonly screen: InteractScreen<E> | null;

  constructor(options: StaleRefErrorOptions<E>) {
    const detail = options.reason ?? (
      options.expectedSeq !== null && options.expectedSeq !== options.currentSeq
        ? `snapshot ref "${options.ref}" belongs to snapshot seq ${options.expectedSeq}, but current snapshot seq is ${options.currentSeq}`
        : `snapshot ref "${options.ref}" is not valid on current snapshot seq ${options.currentSeq}`
    );
    super(`StaleRefError: ${detail}; read the fresh snapshot and retry`);
    this.ref = options.ref;
    this.expectedSeq = options.expectedSeq;
    this.currentSeq = options.currentSeq;
    this.screen = options.screen;
  }
}

export interface InteractElement {
  ref?: string;
  index?: number | null;
  label: string;
  desc?: string;
  ident?: string;
  cls: string;
  frame: InteractFrame;
  value?: string;
  src?: InteractReadSource;
  range?: { min: number; max: number; current?: number };
}

export interface InteractSnapshotRef<E extends InteractElement = InteractElement> {
  ref: string;
  seq: number;
  index: number;
  element: E;
  box: InteractFrame;
  semanticLabel: string;
}

export type ParsedSnapshotRef =
  | { ok: true; ref: string; expectedSeq: number | null }
  | { ok: false; error: string };

export interface InteractSelector {
  kind: InteractSelectorKind;
  value: string;
  index?: number;
  exact?: boolean;
}

export type InteractTarget<E extends InteractElement = InteractElement> =
  | InteractPoint
  | { ref: string; seq?: number }
  | { element: E; words?: string; kind?: string; questions?: { row: string; vis: string } }
  | { selector: InteractSelector }
  | { words: string; frame?: InteractFrame | null; kind?: string; questions?: { row: string; vis: string } };

export interface InteractPairSnapshot {
  tree: string;
  application?: string;
  [field: string]: unknown;
}

export interface InteractScrollArea {
  container?: unknown;
  anyForward?: boolean;
  [field: string]: unknown;
}

export interface InteractReadProjection {
  only?: OnlyFilter;
  verbosity?: Verbosity;
  full?: boolean;
}

export type ParsedReadProjection =
  | { ok: true; value: InteractReadProjection | undefined }
  | { ok: false };

export interface InteractScreen<E extends InteractElement = InteractElement> {
  text: string;
  tree?: string;
  full?: string;
  pairSnapshot?: InteractPairSnapshot;
  area?: InteractScrollArea;
  cannotScrollDown?: boolean;
  els: readonly E[];
  size: InteractSize;
  source: InteractReadSource;
  app?: string;
  projection?: InteractReadProjection;
  shot?: InteractCheckerImage & { px?: InteractSize };
  settled?: boolean;
  still?: boolean;
  frameTakenAtMs?: number;
  seq: number;
  refs?: readonly InteractSnapshotRef<E>[];
  details?: Record<string, unknown>;
}

export type InteractScreenInput<E extends InteractElement = InteractElement> = Omit<InteractScreen<E>, "seq" | "refs"> & {
  mutationSeq?: number;
  seq?: number;
  refs?: readonly InteractSnapshotRef<E>[];
};

export interface InteractSettledCapture<E extends InteractElement = InteractElement> {
  screen: string;
  seq: number;
  read: InteractScreen<E>;
}

export interface InteractDispatchRequest {
  verb: string;
  params: Record<string, unknown>;
  capture: boolean;
  plannedScroll?: boolean;
  element?: InteractElement;
  ref?: string;
  semanticLabel?: string;
  located?: InteractLocateRecord;
  raw?: boolean;
  reply?: boolean;
  sendGateSkip?: InteractSendGateSkip;
}

export interface InteractDispatchOutcome<E extends InteractElement = InteractElement> {
  ok: boolean;
  error?: string;
  unsupported?: true;
  reply?: unknown;
  details?: Record<string, unknown>;
  settledCapture?: InteractScreenInput<E>;
}

export interface InteractScreenshotResult {
  data: string;
  mimeType: string;
  width?: number;
  height?: number;
  details?: Record<string, unknown>;
}

export interface InteractCallOptions {
  signal?: AbortSignal;
}

export interface InteractActionOptions extends InteractCallOptions {
  /** Skip screen-checker locate and interruption checks (0 checker calls). Default: false. */
  raw?: boolean;
  /** Settle and return the post-action screen while updating the single cache. Default: true. */
  capture?: boolean;
  stealth?: boolean;
  /** Request raw transport reply metadata (`catch_check_ms`, `catch_gap_ms`, `catch_skipped`, `input_unconfirmed`, `capture.hold`). */
  reply?: boolean;
  /** Pass through mechanical send-gate bypass while preserving lock and foreign-app guards. */
  sendGateSkip?: InteractSendGateSkip;
  checkInterruptions?: boolean | InteractInterruptionMode;
  haltOnInterruption?: boolean;
}

export interface InteractLocateOptions extends InteractCallOptions {
  raw?: boolean;
  purpose?: string;
  verb?: string;
  strictMultiMatch?: boolean;
}

export interface InteractLocateRecord {
  verdict: Located["verdict"];
  by: InteractLocatedBy;
  x: number;
  y: number;
  w: number;
  h: number;
  confidence: number | null;
  noul: number | null;
}

export type InteractLocateResult<E extends InteractElement = InteractElement> =
  | {
      ok: true;
      point: InteractPoint;
      element?: E;
      ref?: string;
      refSeq?: number;
      semanticLabel?: string;
      located?: InteractLocateRecord;
    }
  | {
      ok: false;
      error: string;
      element?: E;
      ref?: string;
      semanticLabel?: string;
      located?: InteractLocateRecord;
      staleRef?: StaleRefError<E>;
      screen?: InteractScreen<E>;
    };

type TargetFields<E extends InteractElement> = {
  target?: InteractTarget<E>;
  ref?: string;
  seq?: number;
  refSeq?: number;
  x?: number;
  y?: number;
  element?: E;
  selector?: InteractSelector;
  words?: string;
  frame?: InteractFrame | null;
  kind?: string;
  questions?: { row: string; vis: string };
  purpose?: string;
};

export interface InteractTapInput<E extends InteractElement = InteractElement> extends InteractActionOptions, TargetFields<E> {
  count?: number;
  irreversible?: boolean;
}

export interface InteractLongTapInput<E extends InteractElement = InteractElement> extends InteractActionOptions, TargetFields<E> {
  durationMs?: number;
}

export interface InteractFillInput<E extends InteractElement = InteractElement> extends InteractActionOptions, TargetFields<E> {
  text: string;
  clear?: boolean;
}

export type InteractSwipeInput =
  | (InteractActionOptions & {
      startX: number;
      startY: number;
      endX: number;
      endY: number;
      durationMs?: number;
      holdMs?: number;
      extraParams?: Record<string, unknown>;
      [field: string]: unknown;
    })
  | (InteractActionOptions & {
      raw: true;
      holdMs?: number;
      extraParams?: Record<string, unknown>;
      [field: string]: unknown;
    });

export interface InteractScrollInput extends InteractActionOptions {
  direction: InteractScrollDirection;
  by?: "device" | "scrape";
  route?: "device" | "scrape";
  travel?: number;
  move?: number;
  from?: { avoid?: number; span: readonly [number, number] };
  tree?: string;
  size?: InteractSize;
}

export interface InteractPressInput<E extends InteractElement = InteractElement> extends InteractActionOptions, TargetFields<E> {
  key?: PressKey;
  keyCode?: number;
  irreversible?: boolean;
}

export interface InteractOpenInput extends InteractActionOptions {
  app: string;
  activity?: string;
  freshLaunch?: boolean;
}

export interface InteractStopInput extends InteractActionOptions {
  app: string;
}

export interface InteractReadOptions extends InteractCallOptions {
  /** Force a fresh device read (`true`, `"verified"`, or `{ after }`) instead of reusing the current cached screen. Default: false. */
  fresh?: InteractReadFresh;
  /** Skip interruption checks on the read. Default: false. */
  raw?: boolean;
  /** Read the current screen without triggering repair actions or checker calls. Default: false. */
  observational?: boolean;
  /** Activate snapshot refs from this read for caller ref lookups. Default: true. */
  discloseRefs?: boolean;
  checkInterruptions?: boolean | InteractInterruptionMode;
  haltOnInterruption?: boolean;
}

export interface InteractScreenshotOptions extends InteractCallOptions {
  fresh?: boolean;
  settle?: boolean;
}

export interface InteractReadResult<E extends InteractElement = InteractElement> {
  screen: InteractScreen<E>;
  reused: boolean;
  mutationSeq: number;
  interruptionNotes?: string[];
}

export interface InteractActionResult<E extends InteractElement = InteractElement> {
  ok: boolean;
  verb: string;
  unsupported?: true;
  reply?: unknown;
  screen?: InteractScreen<E>;
  settledCapture?: InteractSettledCapture<E>;
  reusedCapture?: boolean;
  captureError?: string;
  point?: InteractPoint;
  element?: E;
  ref?: string;
  semanticLabel?: string;
  located?: InteractLocateRecord;
  staleRef?: StaleRefError<E>;
  scroll?: PageScroll;
  startY?: number;
  slowDrag?: boolean;
  interruptionClosed?: boolean;
  interruptionNotes?: string[];
  details?: Record<string, unknown>;
  error?: string;
}

export interface InteractRouteFacts extends Partial<Omit<DeviceFacts, "platform">> {
  route?: DeviceRoute;
  nativeTunnel?: boolean;
}

export interface InteractTransport<E extends InteractElement = InteractElement> {
  readonly platform: "ios" | "android";
  readMode?: ProfileReadMode | (() => ProfileReadMode);
  screenshotReadMode?: ProfileReadMode | (() => ProfileReadMode);
  profile?: DeviceProfile | ((signal?: AbortSignal) => DeviceProfile | Promise<DeviceProfile>);
  deviceDetails?(signal?: AbortSignal): Promise<DeviceDetails | null>;
  routeFacts?(): InteractRouteFacts;
  dispatch(request: InteractDispatchRequest, signal?: AbortSignal): Promise<InteractDispatchOutcome<E>>;
  readScreen(options: { fresh: InteractReadFresh; afterAction?: boolean; raw?: boolean; observational?: boolean; projection?: InteractReadProjection }, signal?: AbortSignal): Promise<InteractScreenInput<E>>;
  shot?(options: { fresh?: boolean; settle?: boolean }, signal?: AbortSignal): Promise<Shot>;
  takeScreenshot?(signal?: AbortSignal): Promise<InteractScreenshotResult>;
  ask?: JudgeAsk;
  interruptionJudge?: InterruptionJudge<InteractScreen<E>> | ((screen: InteractScreen<E>, signal?: AbortSignal) => Promise<InterruptionSeen | null>);
  settle?(verb: string, signal?: AbortSignal): Promise<void>;
  size?(): InteractSize | null;
  backButton?(screen: InteractScreen<E> | null): InteractPoint | null;
  iosHidKeys?(signal?: AbortSignal): Promise<boolean>;
  canStopApp?: boolean;
  a11yEngine?: boolean;
  keyboardGuard?(screen: InteractScreen<E> | null): KeyboardGuard | undefined;
  mayContinue?(): boolean;
  haltOnInterruption?: boolean | (() => boolean);
  strictMultiMatch?: boolean;
  unlabeledLocate?: "tree_box" | "crop";
  sleep?(ms: number, signal?: AbortSignal): Promise<boolean>;
  onOpen?(app: string, run: () => Promise<InteractDispatchOutcome<E>>, signal?: AbortSignal): Promise<InteractDispatchOutcome<E>>;
  externalSeq?: { get(): number; bump(): number };
}

export interface InteractEngineOptions {
  interruptionMode?: InteractInterruptionMode;
  haltOnInterruption?: boolean;
  strictMultiMatch?: boolean;
  unlabeledLocate?: "tree_box" | "crop";
}

interface GestureSchemas {
  swipeCatch: number | null;
  heldDrag: number | null;
  slowDrag: number | null;
}

interface RefDispatchGuard {
  ref: string;
  seq: number;
  expectedSeq: number | null;
}

function refGuardFor<E extends InteractElement>(
  target: InteractTarget<E>,
  resolved: Extract<InteractLocateResult<E>, { ok: true }>,
): RefDispatchGuard | undefined {
  if (resolved.ref === undefined || resolved.refSeq === undefined) return undefined;
  let expectedSeq: number | null = null;
  if ("ref" in target) {
    const parsed = parseSnapshotRef(target.ref, target.seq);
    if (parsed.ok) expectedSeq = parsed.expectedSeq;
  }
  return { ref: resolved.ref, seq: resolved.refSeq, expectedSeq };
}

const SWIPE_CONTROL_KEYS: ReadonlySet<string> = new Set([
  "raw",
  "capture",
  "signal",
  "reply",
  "sendGateSkip",
  "checkInterruptions",
  "haltOnInterruption",
  "extraParams",
  "holdMs",
]);
const PLANNED_SWIPE_KEYS = ["hold_ms", "hold_end_ms", "catch_after_ms", "catch_hold_ms", "catch_back_px", "measured"] as const;

const finiteNumber = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const norm = (s: string): string => s.replace(/\s+/g, " ").trim().toLowerCase();
const locatedBy = (by: Located["by"]): InteractLocatedBy => (by === "tree" ? "tree" : "checker");
const toLocateRecord = (l: Located): InteractLocateRecord => ({
  verdict: l.verdict,
  by: locatedBy(l.by),
  x: l.x,
  y: l.y,
  w: l.w,
  h: l.h,
  confidence: l.confidence,
  noul: l.noul,
});
const frameCenter = (f: InteractFrame): InteractPoint => ({
  x: Math.round(f[0] + f[2] / 2),
  y: Math.round(f[1] + f[3] / 2),
});

function hasValidFrame(frame: InteractFrame | null | undefined, size: InteractSize | null): frame is InteractFrame {
  if (!Array.isArray(frame) || frame.length !== 4) return false;
  const [x, y, w, h] = frame;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) return false;
  if (w <= 0 || h <= 0) return false;
  if (size && size.width > 0 && size.height > 0) {
    const cx = x + w / 2;
    const cy = y + h / 2;
    if (cx < 0 || cy < 0 || cx > size.width || cy > size.height) return false;
  }
  return true;
}

const SLIDER_CLASS = /slider|seekbar/i;

function hasSliderRange(el: Pick<InteractElement, "range">): boolean {
  return !!el.range && Number.isFinite(el.range.min) && Number.isFinite(el.range.max) && el.range.max > el.range.min;
}

function isSliderElement(el: Pick<InteractElement, "cls" | "range">, kind?: string): boolean {
  return kind === "slider" || SLIDER_CLASS.test(el.cls) || hasSliderRange(el);
}

const PICKER_WHEEL_CLASS = /^(?:XCUIElementType)?PickerWheel$/;

/** An iPhone picker wheel: it takes no keyboard focus, so a fill sets its row through the runner instead of typing. */
export function isPickerWheel(el: Pick<InteractElement, "cls"> | null | undefined): boolean {
  return !!el && PICKER_WHEEL_CLASS.test(el.cls);
}

function resolveElementKind(
  el: Pick<InteractElement, "cls" | "range">,
  rawKind: string,
  realTree: boolean,
  isFill: boolean,
): string {
  if (isFill && !isSliderElement(el, rawKind)) return "text field";
  if (!realTree && rawKind === "list item") return "element";
  return rawKind;
}

function isRealTreeElement(
  el: Pick<InteractElement, "src">,
  screenSource: InteractReadSource | undefined,
  defaultRealTree: boolean,
): boolean {
  const src = el.src ?? screenSource;
  return src !== undefined ? src !== "screen" : defaultRealTree;
}

function fallbackKindsCollide(a: string, b: string): boolean {
  return a === b || a === "element" || b === "element";
}

function collidingFallbackElements<E extends InteractElement>(
  els: readonly E[],
  words: string,
  kind: string,
  screenSource: InteractReadSource | undefined,
  defaultRealTree: boolean,
  isFill: boolean,
): E[] {
  const targetNorm = norm(words);
  if (!targetNorm) return [];
  return els.filter((other) => {
    if (norm(visibleWords(other)) !== targetNorm) return false;
    const otherRealTree = isRealTreeElement(other, screenSource, defaultRealTree);
    const otherKind = resolveElementKind(other, kindOf(other.cls), otherRealTree, isFill);
    return fallbackKindsCollide(otherKind, kind);
  });
}

function hasFallbackWordCollision<E extends InteractElement>(
  els: readonly E[],
  target: E,
  words: string,
  kind: string,
  screenSource: InteractReadSource | undefined,
  defaultRealTree: boolean,
  isFill: boolean,
): boolean {
  const targetNorm = norm(words);
  if (!targetNorm) return false;
  for (const other of els) {
    if (other === target || (other.ref && target.ref && other.ref === target.ref)) continue;
    if (norm(visibleWords(other)) !== targetNorm) continue;
    const otherRealTree = isRealTreeElement(other, screenSource, defaultRealTree);
    const otherKind = resolveElementKind(other, kindOf(other.cls), otherRealTree, isFill);
    if (fallbackKindsCollide(otherKind, kind)) return true;
  }
  return false;
}

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

function visualOrderKey(frame: InteractFrame): readonly [number, number] {
  return [Math.round((frame[1] + frame[3] / 2) / 8), frame[0] + frame[2] / 2];
}

function indexedMatchOverrides<E extends InteractElement>(
  picked: E,
  matches: readonly E[],
  size: InteractSize | null,
  realTree: boolean,
  isFill: boolean,
): { questions?: { row: string; vis: string } } {
  const words = visibleWords(picked).trim();
  if (!words) return {};
  const rawKind = kindOf(picked.cls);
  const kind = resolveElementKind(picked, rawKind, realTree, isFill);
  const sameWords = matches.filter((m) =>
    norm(visibleWords(m)) === norm(words) && (m === picked || hasValidFrame(m.frame, size)),
  );
  const posCue =
    size && size.width > 0 && size.height > 0 && hasValidFrame(picked.frame, size)
      ? (() => {
          const cx = picked.frame[0] + picked.frame[2] / 2;
          const cy = picked.frame[1] + picked.frame[3] / 2;
          const xPct = Math.max(0, Math.min(100, Math.round((cx / size.width) * 100)));
          const yPct = Math.max(0, Math.min(100, Math.round((cy / size.height) * 100)));
          return `near ${xPct}% from the left and ${yPct}% from the top`;
        })()
      : null;

  let target: string;
  if (sameWords.length > 1) {
    const allFramed = sameWords.every((m) => hasValidFrame(m.frame, size));
    const ordered = allFramed
      ? [...sameWords].sort((a, b) => {
          const [ay, ax] = visualOrderKey(a.frame);
          const [by, bx] = visualOrderKey(b.frame);
          return ay - by || ax - bx;
        })
      : sameWords;
    const rank = ordered.indexOf(picked) + 1;
    if (rank <= 0) return {};
    const cues: string[] = [`${rank} of ${ordered.length}`];
    if (allFramed) cues.push("top-to-bottom, left-to-right");
    if (posCue) cues.push(posCue);
    target = `${ordinal(rank)} "${words}" ${kind} (${cues.join(", ")})`;
  } else {
    if (!posCue) return {};
    target = `"${words}" ${kind} (${posCue})`;
  }

  const area = kind === "list item" ? "full width area" : "area";
  return {
    questions: {
      row: `The ${target} in \`screen\`. Select the ${area} of that tappable ${kind}.`,
      vis: `Is the ${target} visible in \`screen\`, fully or partly?`,
    },
  };
}

function mergeSignals(a?: AbortSignal, b?: AbortSignal): AbortSignal | undefined {
  if (a && b) return AbortSignal.any([a, b]);
  return a ?? b;
}

function throwIfAborted(signal: AbortSignal | undefined, verb?: string): void {
  if (signal?.aborted) throw new InteractStoppedError(verb);
}

async function raceAbort<T>(work: Promise<T>, signal: AbortSignal | undefined, verb?: string): Promise<T> {
  if (!signal) return work;
  if (signal.aborted) {
    void work.catch(() => {});
    throw new InteractStoppedError(verb);
  }
  let onAbort = () => {};
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(new InteractStoppedError(verb));
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    return await Promise.race([work, aborted]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(true);
  if (ms <= 0) return Promise.resolve(false);
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve(true);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve(false);
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

const CANONICAL_REF_RE = /^e(0|[1-9]\d*)$/;
const INPUT_REF_RE = /^@?(?:s(0|[1-9]\d*):)?(e(?:0|[1-9]\d*))$/;

export function semanticLabelOf(el: Pick<InteractElement, "label" | "desc" | "ident" | "cls" | "value">): string {
  const words = visibleWords(el).trim();
  if (words) return words;
  const label = el.label.trim();
  if (label) return label;
  const desc = (el.desc ?? "").trim();
  if (desc) return desc;
  return (el.ident ?? "").trim();
}

export function parseSnapshotRef(rawRef: string, explicitSeq?: number): ParsedSnapshotRef {
  if (typeof rawRef !== "string") {
    return { ok: false, error: 'snapshot ref must be a string such as "e0", "@e0", or "s1:e0"' };
  }
  const trimmed = rawRef.trim();
  const match = INPUT_REF_RE.exec(trimmed);
  if (!match) {
    return { ok: false, error: `invalid snapshot ref ${JSON.stringify(rawRef)}: expected "e0", "@e0", or "s<seq>:e0"` };
  }
  const inlineRaw = match[1];
  const canonicalRef = match[2]!;
  let inlineSeq: number | null = null;
  if (inlineRaw !== undefined) {
    const parsedInline = Number(inlineRaw);
    if (!Number.isSafeInteger(parsedInline) || parsedInline < 0) {
      return { ok: false, error: `invalid snapshot seq in ref ${JSON.stringify(rawRef)}` };
    }
    inlineSeq = parsedInline;
  }
  if (explicitSeq !== undefined) {
    if (typeof explicitSeq !== "number" || !Number.isSafeInteger(explicitSeq) || explicitSeq < 0) {
      return { ok: false, error: `invalid snapshot seq ${String(explicitSeq)}: expected a non-negative integer` };
    }
    if (inlineSeq !== null && inlineSeq !== explicitSeq) {
      return { ok: false, error: `conflicting snapshot seq: ref ${JSON.stringify(rawRef)} specifies ${inlineSeq} but seq is ${explicitSeq}` };
    }
    return { ok: true, ref: canonicalRef, expectedSeq: explicitSeq };
  }
  return { ok: true, ref: canonicalRef, expectedSeq: inlineSeq };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseOnlyFilter(value: unknown): OnlyFilter | undefined {
  switch (value) {
    case "all":
    case "clickable":
    case "focused":
    case "editable":
      return value;
    default:
      return undefined;
  }
}

function parseVerbosity(value: unknown): Verbosity | undefined {
  switch (value) {
    case "compact":
    case "default":
    case "full":
      return value;
    default:
      return undefined;
  }
}

export function parseReadProjection(raw: unknown): ParsedReadProjection {
  if (raw === undefined) return { ok: true, value: undefined };
  if (!isPlainRecord(raw)) return { ok: false };
  for (const key of Object.keys(raw)) {
    if (key !== "only" && key !== "verbosity" && key !== "full") return { ok: false };
  }
  let only: OnlyFilter | undefined;
  if ("only" in raw && raw.only !== undefined) {
    only = parseOnlyFilter(raw.only);
    if (!only) return { ok: false };
  }
  let verbosity: Verbosity | undefined;
  if ("verbosity" in raw && raw.verbosity !== undefined) {
    verbosity = parseVerbosity(raw.verbosity);
    if (!verbosity) return { ok: false };
  }
  let full: boolean | undefined;
  if ("full" in raw && raw.full !== undefined) {
    if (typeof raw.full !== "boolean") return { ok: false };
    full = raw.full;
  }
  const normalized: InteractReadProjection = {
    ...(only && only !== "all" ? { only } : {}),
    ...(verbosity && verbosity !== "default" ? { verbosity } : {}),
    ...(full === true ? { full: true } : {}),
  };
  return {
    ok: true,
    value: Object.keys(normalized).length > 0 ? normalized : undefined,
  };
}

export function normalizeReadProjection(input: InteractReadProjection | undefined): InteractReadProjection | undefined {
  const parsed = parseReadProjection(input);
  return parsed.ok ? parsed.value : undefined;
}

export function sameReadProjection(
  a: InteractReadProjection | undefined,
  b: InteractReadProjection | undefined,
): boolean {
  const na = normalizeReadProjection(a);
  const nb = normalizeReadProjection(b);
  return na?.only === nb?.only && na?.verbosity === nb?.verbosity && na?.full === nb?.full;
}

function syncSerializedScreenText<E extends InteractElement>(
  text: string,
  source: InteractReadSource,
  seq: number,
  els: readonly E[],
): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{")) return text;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return text;
  }
  if (!isPlainRecord(parsed)) return text;
  if (source === "screen" && parsed.source !== "screenshot") return text;
  const rawElements = Array.isArray(parsed.elements) ? parsed.elements : null;
  if (source === "tree" && !rawElements) return text;
  let elementsChanged = false;
  let nextElements: unknown[] | undefined;
  if (rawElements && rawElements.length === els.length) {
    nextElements = rawElements.map((item, idx) => {
      const ref = els[idx]?.ref;
      if (!ref || !isPlainRecord(item)) return item;
      if (item.ref === ref) return item;
      elementsChanged = true;
      const { ref: _oldRef, ...rest } = item;
      return { ref, ...rest };
    });
  }
  if (parsed.seq === seq && !elementsChanged) return text;
  const { source: screenSource, seq: _oldSeq, ...rest } = parsed;
  const synced: Record<string, unknown> = screenSource !== undefined ? { source: screenSource, seq } : { seq };
  for (const [key, value] of Object.entries(rest)) {
    synced[key] = key === "elements" && nextElements !== undefined ? nextElements : value;
  }
  return JSON.stringify(synced);
}

function stampSnapshotRefs<E extends InteractElement>(
  els: readonly E[],
  snapshotSeq: number,
): {
  els: readonly E[];
  refs: readonly InteractSnapshotRef<E>[];
  refMap: Map<string, InteractSnapshotRef<E>>;
} {
  const preCounts = new Map<string, number>();
  for (const el of els) {
    if (typeof el.ref === "string" && CANONICAL_REF_RE.test(el.ref)) {
      preCounts.set(el.ref, (preCounts.get(el.ref) ?? 0) + 1);
    }
  }
  const used = new Set<string>();
  for (const [candidate, count] of preCounts) {
    if (count === 1) used.add(candidate);
  }
  let nextId = 0;
  const allocateRef = (): string => {
    while (used.has(`e${nextId}`)) nextId++;
    const assigned = `e${nextId}`;
    used.add(assigned);
    nextId++;
    return assigned;
  };
  const stampedEls: E[] = [];
  const refs: InteractSnapshotRef<E>[] = [];
  const refMap = new Map<string, InteractSnapshotRef<E>>();
  for (let i = 0; i < els.length; i++) {
    const el = els[i]!;
    const ref = typeof el.ref === "string" && preCounts.get(el.ref) === 1 ? el.ref : allocateRef();
    const stampedEl: E = { ...el, ref };
    const box: InteractFrame = [stampedEl.frame[0], stampedEl.frame[1], stampedEl.frame[2], stampedEl.frame[3]];
    const entry: InteractSnapshotRef<E> = {
      ref,
      seq: snapshotSeq,
      index: i,
      element: stampedEl,
      box,
      semanticLabel: semanticLabelOf(stampedEl),
    };
    stampedEls.push(stampedEl);
    refs.push(entry);
    refMap.set(ref, entry);
  }
  return { els: stampedEls, refs, refMap };
}

type ExtractedTarget<E extends InteractElement> =
  | { kind: "none" }
  | { kind: "error"; error: string }
  | { kind: "target"; target: InteractTarget<E> };

function hasBareIndex(value: unknown): boolean {
  return isPlainRecord(value) && "index" in value && value.index !== undefined;
}

function unsupportedTargetIndexError(value: unknown): string | null {
  if (!hasBareIndex(value)) return null;
  if (isPlainRecord(value)) {
    if ("ref" in value && value.ref !== undefined) return REF_INDEX_ERROR;
    if ("describe" in value && value.describe !== undefined) return DESCRIBE_INDEX_ERROR;
  }
  return BARE_INDEX_ERROR;
}

type MergedSnapshotSeq =
  | { ok: true; seq: number | undefined }
  | { ok: false; error: string };

function readOwnField(value: unknown, key: string): unknown {
  if (!isPlainRecord(value)) return undefined;
  return value[key];
}

function mergeExplicitSnapshotSeq(
  sources: ReadonlyArray<readonly [label: string, value: unknown]>,
): MergedSnapshotSeq {
  let resolved: { label: string; value: number } | null = null;
  for (const [label, value] of sources) {
    if (value === undefined) continue;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
      return { ok: false, error: `invalid snapshot seq ${String(value)}: expected a non-negative integer` };
    }
    if (resolved !== null && resolved.value !== value) {
      return {
        ok: false,
        error: `conflicting snapshot seq: ${resolved.label} is ${resolved.value} but ${label} is ${value}`,
      };
    }
    if (resolved === null) {
      resolved = { label, value };
    }
  }
  return { ok: true, seq: resolved?.value };
}

const REF_CONFLICTING_TARGET_KEYS = ["x", "y", "element", "selector", "words"] as const;

function conflictingTargetKeys(value: unknown): string[] {
  if (!isPlainRecord(value)) return [];
  const conflicts: string[] = [];
  for (const key of REF_CONFLICTING_TARGET_KEYS) {
    if (value[key] !== undefined) conflicts.push(key);
  }
  return conflicts;
}

function mixedRefTargetError(value: unknown): string | null {
  if (!isPlainRecord(value) || !("ref" in value) || value.ref === undefined) return null;
  const conflicts = conflictingTargetKeys(value);
  return conflicts.length > 0 ? `snapshot ref target cannot be combined with ${conflicts.join(", ")}` : null;
}

function extractTarget<E extends InteractElement>(input: TargetFields<E>): ExtractedTarget<E> {
  const indexErr = unsupportedTargetIndexError(input);
  if (indexErr !== null) return { kind: "error", error: indexErr };
  if (input.target !== undefined) {
    const targetIndexErr = unsupportedTargetIndexError(input.target);
    if (targetIndexErr !== null) return { kind: "error", error: targetIndexErr };
    const targetMixedRefErr = mixedRefTargetError(input.target);
    if (targetMixedRefErr !== null) return { kind: "error", error: targetMixedRefErr };
    if (input.ref !== undefined) {
      return { kind: "error", error: "cannot pass both target and ref" };
    }
    if (isPlainRecord(input.target) && "ref" in input.target && input.target.ref !== undefined) {
      const outerConflicts = conflictingTargetKeys(input);
      if (outerConflicts.length > 0) {
        return { kind: "error", error: `snapshot ref target cannot be combined with ${outerConflicts.join(", ")}` };
      }
      const merged = mergeExplicitSnapshotSeq([
        ["target.seq", readOwnField(input.target, "seq")],
        ["target.refSeq", readOwnField(input.target, "refSeq")],
        ["seq", input.seq],
        ["refSeq", input.refSeq],
      ]);
      if (!merged.ok) return { kind: "error", error: merged.error };
      if (merged.seq !== undefined) {
        return { kind: "target", target: { ...input.target, seq: merged.seq } };
      }
      return { kind: "target", target: input.target };
    }
    if (
      input.seq !== undefined
      || input.refSeq !== undefined
      || readOwnField(input.target, "seq") !== undefined
      || readOwnField(input.target, "refSeq") !== undefined
    ) {
      return { kind: "error", error: "snapshot seq requires a ref target" };
    }
    return { kind: "target", target: input.target };
  }
  if (input.ref !== undefined) {
    const mixedRefErr = mixedRefTargetError(input);
    if (mixedRefErr !== null) return { kind: "error", error: mixedRefErr };
    const merged = mergeExplicitSnapshotSeq([
      ["seq", input.seq],
      ["refSeq", input.refSeq],
    ]);
    if (!merged.ok) return { kind: "error", error: merged.error };
    return { kind: "target", target: merged.seq !== undefined ? { ref: input.ref, seq: merged.seq } : { ref: input.ref } };
  }
  if (input.seq !== undefined || input.refSeq !== undefined) {
    return { kind: "error", error: "snapshot seq requires a ref target" };
  }
  if (input.x !== undefined || input.y !== undefined) {
    return { kind: "target", target: { x: input.x ?? NaN, y: input.y ?? NaN } };
  }
  if (input.element !== undefined) {
    return {
      kind: "target",
      target: {
        element: input.element,
        ...(input.words !== undefined ? { words: input.words } : {}),
        ...(input.kind !== undefined ? { kind: input.kind } : {}),
        ...(input.questions !== undefined ? { questions: input.questions } : {}),
      },
    };
  }
  if (input.selector !== undefined) return { kind: "target", target: { selector: input.selector } };
  if (input.words !== undefined) {
    return {
      kind: "target",
      target: {
        words: input.words,
        ...(input.frame !== undefined ? { frame: input.frame } : {}),
        ...(input.kind !== undefined ? { kind: input.kind } : {}),
        ...(input.questions !== undefined ? { questions: input.questions } : {}),
      },
    };
  }
  return { kind: "none" };
}

export function matchElements<E extends InteractElement>(els: readonly E[], sel: InteractSelector): E[] {
  const want = norm(sel.value);
  if (!want) return [];
  const exact = sel.exact !== false;
  const textMatch = (candidate: string | undefined): boolean => {
    const c = norm(candidate ?? "");
    if (!c) return false;
    return exact ? c === want : c.includes(want);
  };
  if (sel.kind === "text") return els.filter((e) => textMatch(e.label));
  if (sel.kind === "desc") {
    const byDesc = els.filter((e) => textMatch(e.desc));
    if (byDesc.length > 0) return byDesc;
    return els.filter((e) => textMatch(e.label));
  }
  if (sel.kind === "res") {
    return els.filter((e) => {
      const id = norm(e.ident ?? "");
      if (!id) return false;
      return id === want || id.endsWith(`:id/${want}`) || id.endsWith(`/${want}`);
    });
  }
  return [];
}

/**
 * Single flat interaction engine owning all 14 device verbs, one screen cache (`currentRead`, `currentEls`,
 * `mutationSeq`, `settledCapture` reuse), one capability-driven `planPageScroll` path, and one locate and
 * interruption pipeline.
 */
export class InteractEngine<E extends InteractElement = InteractElement> {
  private localSeq = 0;
  private lastObservedMutationSeq: number;
  private generation = 0;
  private cachedRead: InteractScreen<E> | null = null;
  private cachedReadMutationSeq: number | null = null;
  private cachedReadRaw = false;
  private cachedSettled: InteractSettledCapture<E> | null = null;
  private cachedSettledMutationSeq: number | null = null;
  private readonly screenMutationSeq = new WeakMap<InteractScreen<E>, number>();
  private cachedRefMap: Map<string, InteractSnapshotRef<E>> = new Map();
  private activeRefMap: Map<string, InteractSnapshotRef<E>> = new Map();
  private activeRefSeq = -1;
  private readonly frames: ReturnType<typeof shotCache>;
  private readonly interruptionAnswers: InterruptionAnswers = new Map();
  private readonly pageInterruptions = { closed: 0 };
  private readonly schemaProbe: (() => Promise<GestureSchemas | null>) | null;
  private readonly interruptionMode: InteractInterruptionMode;
  private readonly defaultHaltOnInterruption: boolean | undefined;
  private readonly defaultStrictMultiMatch: boolean | undefined;
  private readonly unlabeledLocate: "tree_box" | "crop";

  constructor(private readonly transport: InteractTransport<E>, options: InteractEngineOptions = {}) {
    this.lastObservedMutationSeq = this.mutationSeq;
    this.interruptionMode = options.interruptionMode ?? "off";
    this.defaultHaltOnInterruption = options.haltOnInterruption;
    this.defaultStrictMultiMatch = options.strictMultiMatch;
    this.unlabeledLocate = options.unlabeledLocate ?? transport.unlabeledLocate ?? "crop";
    this.frames = shotCache(
      async () => {
        if (!this.transport.shot) return { error: "no screenshot capture is configured" };
        if (this.readMode() === "tree") return { error: TREE_READS_NO_PICTURE };
        if (!this.mayContinue()) return { error: SECURE_ENTRY_MESSAGE };
        return this.transport.shot({ fresh: false, settle: false });
      },
      () => this.mutationSeq,
    );
    this.schemaProbe = transport.deviceDetails
      ? revalidating<GestureSchemas | null>(
          async () => {
            try {
              const details = await this.transport.deviceDetails!(AbortSignal.timeout(5_000));
              if (!details) return null;
              const info = details.device_info;
              return {
                swipeCatch: finiteNumber(info?.swipe_catch_schema),
                heldDrag: finiteNumber(info?.held_drag_schema),
                slowDrag: finiteNumber(info?.slow_drag_ms),
              };
            } catch {
              return null;
            }
          },
          (v) => v !== null,
        )
      : null;
  }

  get platform(): "ios" | "android" {
    return this.transport.platform;
  }

  get mutationSeq(): number {
    return this.transport.externalSeq ? this.transport.externalSeq.get() : this.localSeq;
  }

  get snapshotSeq(): number {
    this.syncMutationGeneration();
    return this.generation;
  }

  get currentRead(): InteractScreen<E> | null {
    return this.cachedRead && this.cachedReadMutationSeq === this.mutationSeq ? this.cachedRead : null;
  }

  get disclosedRead(): InteractScreen<E> | null {
    this.syncMutationGeneration();
    const current = this.currentRead;
    return current !== null && this.activeRefSeq === current.seq ? current : null;
  }

  get currentEls(): readonly E[] | undefined {
    return this.currentRead?.els;
  }

  concealRefs(): void {
    this.syncMutationGeneration();
    this.activeRefMap = new Map();
    this.activeRefSeq = -1;
  }

  discloseCurrentRead(): InteractScreen<E> | null {
    this.syncMutationGeneration();
    const current = this.currentRead;
    if (!current || this.cachedReadRaw) return null;
    this.activeRefMap = this.cachedRefMap;
    this.activeRefSeq = current.seq;
    return current;
  }

  snapshotRefs(): readonly InteractSnapshotRef<E>[] {
    const current = this.disclosedRead;
    return current?.refs ?? [];
  }

  resolveSnapshotRef(ref: string, seq?: number): InteractSnapshotRef<E> | null {
    const parsed = parseSnapshotRef(ref, seq);
    if (!parsed.ok) return null;
    const current = this.disclosedRead;
    if (!current) return null;
    if (parsed.expectedSeq !== null && parsed.expectedSeq !== current.seq) return null;
    return this.activeRefMap.get(parsed.ref) ?? null;
  }

  get currentTree(): string {
    const read = this.currentRead;
    return read ? (read.tree ?? read.pairSnapshot?.tree ?? read.full ?? read.text) : "";
  }

  get settledCapture(): InteractSettledCapture<E> | null {
    return this.cachedSettled && this.cachedSettledMutationSeq === this.mutationSeq ? this.cachedSettled : null;
  }

  readMode(): ProfileReadMode {
    const m = this.transport.readMode;
    return typeof m === "function" ? m() : (m ?? "hybrid");
  }

  private screenshotReadMode(): ProfileReadMode {
    const m = this.transport.screenshotReadMode;
    return typeof m === "function" ? m() : (m ?? this.readMode());
  }

  /** Record a screen read produced outside `read()` into the single cache at the current `mutationSeq`. */
  adoptRead(
    input: InteractScreenInput<E>,
    options: { settled?: boolean; discloseRefs?: boolean; raw?: boolean } = {},
  ): InteractScreen<E> {
    const mutationSeq = this.mutationSeq;
    const settled = Boolean(options.settled || input.settled);
    const discloseRefs = options.discloseRefs !== false;
    const raw = options.raw === true;
    const { screen, refMap } = this.stampScreen(input, mutationSeq);
    this.storeScreen(screen, settled, refMap, mutationSeq, discloseRefs, raw);
    return screen;
  }

  /** Hydrate empty restored screen text at `seq` without advancing `generation` or disclosing concealed refs. */
  hydrateReadText(seq: number, rawText: string): boolean {
    this.syncMutationGeneration();
    const current = this.cachedRead;
    if (
      !current
      || this.cachedReadRaw
      || this.cachedReadMutationSeq !== this.mutationSeq
      || current.seq !== seq
      || current.text
      || !rawText.trim()
    ) {
      return false;
    }
    const text = syncSerializedScreenText(rawText, current.source, seq, current.els);
    if (!text) return false;
    const updated: InteractScreen<E> = {
      ...current,
      text,
      ...(current.tree === "" ? { tree: text } : {}),
    };
    const mutationSeq = this.screenMutationSeq.get(current) ?? this.cachedReadMutationSeq;
    this.screenMutationSeq.set(updated, mutationSeq);
    this.cachedRead = updated;
    if (this.cachedSettled && this.cachedSettled.seq === seq) {
      this.cachedSettled = { ...this.cachedSettled, screen: text, read: updated };
    }
    return true;
  }

  /** Advance the monotonic snapshot generation floor in O(1) without adopting a screen. */
  seedSnapshotSeq(floor: number): void {
    this.syncMutationGeneration();
    if (Number.isSafeInteger(floor) && floor > this.generation) {
      this.generation = floor;
      this.invalidate();
    }
  }

  /** Clear cached screen, settled capture, and shot state without advancing `mutationSeq` or skipping a snapshot generation. */
  invalidate(): void {
    this.syncMutationGeneration();
    this.cachedRead = null;
    this.cachedReadMutationSeq = null;
    this.cachedReadRaw = false;
    this.cachedSettled = null;
    this.cachedSettledMutationSeq = null;
    this.cachedRefMap = new Map();
    this.activeRefMap = new Map();
    this.activeRefSeq = -1;
    this.frames.clear();
  }

  /** Advance `mutationSeq` and invalidate cached screen and shot state (for out-of-band mutations). */
  noteMutation(): number {
    const next = this.transport.externalSeq ? this.transport.externalSeq.bump() : ++this.localSeq;
    this.invalidate();
    return next;
  }

  /** Resolve the active `DeviceProfile` using connect-time gesture schemas (`swipe_catch_schema`, `held_drag_schema`, `slow_drag_ms`). */
  async profile(signal?: AbortSignal): Promise<DeviceProfile> {
    throwIfAborted(signal, "profile");
    const explicit = this.transport.profile;
    if (explicit) {
      return typeof explicit === "function" ? raceAbort(Promise.resolve(explicit(signal)), signal, "profile") : explicit;
    }
    const facts = this.transport.routeFacts?.() ?? {};
    const schemas = await this.gestureSchemas(signal);
    const swipeCatchSchema = facts.swipeCatchSchema !== undefined ? facts.swipeCatchSchema : schemas.swipeCatch;
    const heldDragSchema = facts.heldDragSchema !== undefined ? facts.heldDragSchema : schemas.heldDrag;
    const slowDragMs = facts.slowDragMs !== undefined ? facts.slowDragMs : schemas.slowDrag;
    const route = facts.route ?? observedRoute({
      platform: this.transport.platform,
      nativeTunnel: facts.nativeTunnel,
      swipeCatchSchema,
      heldDragSchema,
    });
    return resolveDeviceProfile({
      ...facts,
      platform: this.transport.platform,
      route,
      readMode: facts.readMode ?? this.readMode(),
      swipeCatchSchema,
      heldDragSchema,
      slowDragMs,
      checkerConfigured: facts.checkerConfigured ?? (this.readMode() !== "tree" && Boolean(this.transport.ask)),
    });
  }

  /** Plan a directional page scroll strictly from `DeviceProfile.scrollCapability` via `planPageScroll`. */
  async planScroll(
    direction: InteractScrollDirection,
    options: Pick<InteractScrollInput, "by" | "route" | "travel" | "move" | "from" | "tree" | "size" | "raw" | "signal"> = {},
    signal?: AbortSignal,
  ): Promise<{ profile: DeviceProfile; scroll: PageScroll; size: InteractSize; startY?: number; slowDrag: boolean }> {
    const sig = mergeSignals(options.signal, signal);
    throwIfAborted(sig, "scroll");
    const profile = await this.profile(sig);
    const { size, tree: resolvedTree } = await this.resolveSize(options.size, Boolean(options.raw), sig);
    const tree = options.tree ?? (this.currentTree || resolvedTree || "");
    const mode = options.by ?? options.route;
    const distance = options.travel ?? options.move;
    const pageRoute = mode === "scrape" || distance !== undefined || options.from !== undefined
      ? {
          by: "scrape" as const,
          ...(distance !== undefined ? { move: distance } : {}),
          ...(options.from !== undefined ? { from: options.from } : {}),
        }
      : { by: "device" as const };
    const scroll = planPageScroll(profile, direction, size, tree, pageRoute);
    const startY = finiteNumber(scroll.params.startY) ?? undefined;
    const slowDrag =
      profile.platform === "android"
      && (direction === "up" || direction === "down")
      && profile.scrollCapability !== "caught_flick"
      && (profile.slowDragMs ?? 0) > 0
      && pageRoute.by === "scrape";
    return { profile, scroll, size, ...(startY !== undefined ? { startY } : {}), slowDrag };
  }

  /** Locate a target through the single locate path (0 checker calls when `raw`, tree-only, ref, or unique/indexed valid-frame non-slider match; at most 1 box-center check otherwise). */
  async locate(
    target: InteractTarget<E>,
    options: InteractLocateOptions = {},
    signal?: AbortSignal,
  ): Promise<InteractLocateResult<E>> {
    const sig = mergeSignals(options.signal, signal);
    throwIfAborted(sig, "locate");
    const raw = options.raw === true;
    const purpose = options.purpose ?? "locate";
    const isFill = options.verb === "fill" || /\bfill\b/i.test(purpose);
    const mode = this.readMode();
    const canCheck = !raw && mode !== "tree" && Boolean(this.transport.ask);
    const strict = strictMultiMatch({
      strictMultiMatch: options.strictMultiMatch ?? this.defaultStrictMultiMatch ?? this.transport.strictMultiMatch,
    });

    const indexErr = unsupportedTargetIndexError(target);
    if (indexErr !== null) {
      return { ok: false, error: indexErr };
    }

    const mixedRefErr = mixedRefTargetError(target);
    if (mixedRefErr !== null) {
      return { ok: false, error: mixedRefErr };
    }

    if (
      !(isPlainRecord(target) && "ref" in target && target.ref !== undefined)
      && (readOwnField(target, "seq") !== undefined || readOwnField(target, "refSeq") !== undefined)
    ) {
      return { ok: false, error: "snapshot seq requires a ref target" };
    }

    if ("x" in target && "y" in target) {
      if (!Number.isFinite(target.x) || !Number.isFinite(target.y) || target.x < 0 || target.y < 0) {
        return { ok: false, error: "target coordinates must be finite numbers of 0 or more" };
      }
      return { ok: true, point: { x: target.x, y: target.y } };
    }

    if ("ref" in target) {
      const merged = mergeExplicitSnapshotSeq([
        ["seq", target.seq],
        ["refSeq", readOwnField(target, "refSeq")],
      ]);
      if (!merged.ok) return { ok: false, error: merged.error };
      return this.locateSnapshotRef(target.ref, merged.seq, canCheck, purpose, isFill, sig);
    }

    if ("element" in target) {
      return this.locateElement(target.element, target, canCheck, purpose, isFill, sig);
    }

    if ("selector" in target) {
      const sel = target.selector;
      if (sel.kind === "describe") {
        if (sel.index !== undefined) {
          return { ok: false, error: DESCRIBE_INDEX_ERROR };
        }
        if (!canCheck) return { ok: false, error: "describe requires a screen checker (unavailable in raw or tree-only mode)" };
        const describeKind = isFill && !/\b(?:slider|seek\s*bar)\b/i.test(sel.value)
          ? "text field"
          : "element";
        return this.locateByChecker(sel.value, null, describeKind, undefined, `${purpose}: ${sel.value}`, undefined, sig);
      }
      const { screen } = await this.read({ fresh: false, raw: false, checkInterruptions: false, discloseRefs: false, signal: sig });
      const matches = matchElements(screen.els, sel);
      if (sel.index !== undefined) {
        if (!Number.isInteger(sel.index) || sel.index < 0) {
          return { ok: false, error: `invalid selector index ${String(sel.index)}` };
        }
        const picked = matches[sel.index];
        if (!picked) return { ok: false, error: `selector ${sel.kind}=${JSON.stringify(sel.value)}[${sel.index}] matched ${matches.length} element(s)` };
        const effectiveSize = screen.size.width > 0 && screen.size.height > 0 ? screen.size : this.knownSize();
        if (!hasValidFrame(picked.frame, effectiveSize)) {
          return {
            ok: false,
            error: `selector ${sel.kind}=${JSON.stringify(sel.value)}[${sel.index}] matched an element with no usable bounds on this screen`,
            element: picked,
            ...(picked.ref ? { ref: picked.ref } : {}),
          };
        }
        const realTree = (picked.src ?? screen.source ?? (this.readMode() === "screen" ? "screen" : "tree")) !== "screen";
        const directFrame = !isSliderElement(picked);
        const overrides = !directFrame && matches.length > 1 ? indexedMatchOverrides(picked, matches, effectiveSize, realTree, isFill) : {};
        return this.locateElement(picked, overrides, canCheck, purpose, isFill, sig, screen.source, directFrame || matches.length === 1);
      }
      if (matches.length === 1) {
        const picked = matches[0]!;
        const effectiveSize = screen.size.width > 0 && screen.size.height > 0 ? screen.size : this.knownSize();
        if (canCheck && !hasValidFrame(picked.frame, effectiveSize)) {
          const words = visibleWords(picked).trim();
          const defaultRealTree = this.readMode() !== "screen";
          const realTree = isRealTreeElement(picked, screen.source, defaultRealTree);
          const kind = resolveElementKind(picked, kindOf(picked.cls), realTree, isFill);
          if (!words) {
            return {
              ok: false,
              error: `selector ${sel.kind}=${JSON.stringify(sel.value)} matched an element with no valid on-screen frame and no visible words for visual fallback; nothing was tapped`,
              element: picked,
              ...(picked.ref ? { ref: picked.ref } : {}),
            };
          }
          if (hasFallbackWordCollision(screen.els, picked, words, kind, screen.source, defaultRealTree, isFill)) {
            return {
              ok: false,
              error: `selector ${sel.kind}=${JSON.stringify(sel.value)} matched an element with no valid on-screen frame and its fallback words ${JSON.stringify(words)} are not unique on this screen; nothing was tapped`,
              element: picked,
              ...(picked.ref ? { ref: picked.ref } : {}),
            };
          }
        }
        return this.locateElement(picked, {}, canCheck, purpose, isFill, sig, screen.source);
      }
      if (matches.length > 1) {
        if (strict || !canCheck || sel.kind === "res" || (isFill && matches.some((m) => isSliderElement(m)))) {
          return { ok: false, error: `selector ${sel.kind}=${JSON.stringify(sel.value)} matched ${matches.length} elements` };
        }
        const fallbackKind = isFill ? "text field" : "element";
        return this.locateByChecker(`"${sel.value}"`, null, fallbackKind, undefined, `${purpose}: ${sel.value}`, undefined, sig);
      }
      if (canCheck && sel.kind !== "res") {
        const fallbackKind = isFill ? "text field" : "element";
        return this.locateByChecker(`"${sel.value}"`, null, fallbackKind, undefined, `${purpose}: ${sel.value}`, undefined, sig);
      }
      return { ok: false, error: `selector ${sel.kind}=${JSON.stringify(sel.value)} was not found on the screen` };
    }

    const words = target.words.trim();
    if (!canCheck) {
      if (target.frame) {
        const point = frameCenter(target.frame);
        return {
          ok: true,
          point,
          located: {
            verdict: "found",
            by: "tree",
            x: point.x,
            y: point.y,
            w: target.frame[2],
            h: target.frame[3],
            confidence: null,
            noul: null,
          },
        };
      }
      if (words) {
        const { screen } = await this.read({ fresh: false, raw: false, checkInterruptions: false, discloseRefs: false, signal: sig });
        const matches = matchElements(screen.els, { kind: "text", value: words });
        if (matches.length === 1) return this.locateElement(matches[0]!, {}, false, purpose, isFill, sig);
        const byDesc = matches.length === 0 ? matchElements(screen.els, { kind: "desc", value: words }) : matches;
        if (byDesc.length === 1) return this.locateElement(byDesc[0]!, {}, false, purpose, isFill, sig);
        return { ok: false, error: `target ${JSON.stringify(words)} matched ${byDesc.length} elements` };
      }
      return { ok: false, error: "target has neither coordinates nor visible words" };
    }
    return this.locateByChecker(words, target.frame ?? null, target.kind, target.questions, `${purpose}: ${words || target.kind || "element"}`, undefined, sig);
  }

  /** Run the single interruption step (`interruption.ts`) against the current or supplied screen. */
  async checkInterruptions(
    options: { screen?: InteractScreen<E>; haltOnInterruption?: boolean; raw?: boolean; signal?: AbortSignal } = {},
    signal?: AbortSignal,
  ): Promise<{ screen: InteractScreen<E>; notes: string[] }> {
    const sig = mergeSignals(options.signal, signal);
    throwIfAborted(sig, "read");
    const base = options.screen ?? (await this.read({ fresh: false, raw: true, signal: sig })).screen;
    if (options.raw === true) return { screen: base, notes: [] };
    return this.clearReadInterruptions(base, this.haltPolicy(options.haltOnInterruption), sig);
  }

  async tap(input: InteractTapInput<E>, signal?: AbortSignal): Promise<InteractActionResult<E>> {
    const sig = mergeSignals(input.signal, signal);
    throwIfAborted(sig, "tap");
    const extracted = extractTarget(input);
    if (extracted.kind === "none") return { ok: false, verb: "tap", error: "tap requires coordinates, a ref, an element, a selector, or words" };
    if (extracted.kind === "error") return { ok: false, verb: "tap", error: extracted.error };
    if (input.count !== undefined && (!Number.isInteger(input.count) || input.count < 1)) {
      return { ok: false, verb: "tap", error: "tap count must be a positive integer" };
    }
    const raw = input.raw === true;
    const resolved = await this.locate(extracted.target, { raw, purpose: input.purpose ?? "tap", verb: "tap", signal: sig });
    if (!resolved.ok) return this.failedLocateResult("tap", resolved);
    const point = { x: Math.round(resolved.point.x), y: Math.round(resolved.point.y) };
    this.pageInterruptions.closed = 0;
    const params: Record<string, unknown> = {
      x: point.x,
      y: point.y,
      ...(input.count !== undefined && input.count > 1 ? { count: input.count } : {}),
      ...(input.stealth !== undefined ? { stealth: input.stealth } : {}),
      ...(input.irreversible === true ? { irreversible: true } : {}),
    };
    const refGuard = refGuardFor(extracted.target, resolved);
    return this.executeAction("tap", "tap", params, input, sig, {
      point,
      element: resolved.element,
      ref: resolved.ref,
      ...(refGuard ? { refGuard } : {}),
      semanticLabel: resolved.semanticLabel,
      located: resolved.located,
    });
  }

  async longTap(input: InteractLongTapInput<E>, signal?: AbortSignal): Promise<InteractActionResult<E>> {
    const sig = mergeSignals(input.signal, signal);
    throwIfAborted(sig, "longTap");
    const extracted = extractTarget(input);
    if (extracted.kind === "none") return { ok: false, verb: "longTap", error: "longTap requires coordinates, a ref, an element, a selector, or words" };
    if (extracted.kind === "error") return { ok: false, verb: "longTap", error: extracted.error };
    const durationMs = input.durationMs ?? DEFAULT_LONG_TAP_MS;
    if (!Number.isFinite(durationMs) || durationMs <= 0) {
      return { ok: false, verb: "longTap", error: "longTap durationMs must be a positive number" };
    }
    const raw = input.raw === true;
    const resolved = await this.locate(extracted.target, { raw, purpose: input.purpose ?? "longTap", verb: "longTap", signal: sig });
    if (!resolved.ok) return this.failedLocateResult("longTap", resolved);
    const point = { x: Math.round(resolved.point.x), y: Math.round(resolved.point.y) };
    this.pageInterruptions.closed = 0;
    const params: Record<string, unknown> = {
      x: point.x,
      y: point.y,
      hold_ms: Math.round(durationMs),
      ...(input.stealth !== undefined ? { stealth: input.stealth } : {}),
    };
    const refGuard = refGuardFor(extracted.target, resolved);
    return this.executeAction("longTap", "tap", params, input, sig, {
      point,
      element: resolved.element,
      ref: resolved.ref,
      ...(refGuard ? { refGuard } : {}),
      semanticLabel: resolved.semanticLabel,
      located: resolved.located,
    });
  }

  async fill(input: InteractFillInput<E>, signal?: AbortSignal): Promise<InteractActionResult<E>> {
    const sig = mergeSignals(input.signal, signal);
    throwIfAborted(sig, "fill");

    const extracted = extractTarget(input);
    if (extracted.kind === "error") return { ok: false, verb: "fill", error: extracted.error };
    const target = extracted.kind === "target" ? extracted.target : null;
    const focused = target
      ? await this.focusTarget("fill", target, input, sig)
      : { ok: true as const, point: undefined, element: undefined, ref: undefined, semanticLabel: undefined, located: undefined, wheel: undefined };
    if (!focused.ok) return focused.result;

    if (focused.wheel) {
      return this.executeAction("fill", "set_value", { ...focused.point, value: input.text }, input, sig, {
        point: focused.point,
        element: focused.element,
        ref: focused.ref,
        ...(focused.refGuard ? { refGuard: focused.refGuard } : {}),
        semanticLabel: focused.semanticLabel,
        located: focused.located,
      });
    }

    const clear = input.clear ?? Boolean(target);
    const params: Record<string, unknown> = {
      text: input.text,
      clear,
      ...(input.stealth !== undefined ? { stealth: input.stealth } : {}),
    };
    return this.executeAction("fill", "type", params, input, sig, {
      point: focused.point,
      element: focused.element,
      ref: focused.ref,
      semanticLabel: focused.semanticLabel,
      located: focused.located,
    });
  }

  async swipe(input: InteractSwipeInput, signal?: AbortSignal): Promise<InteractActionResult<E>> {
    const sig = mergeSignals(input.signal, signal);
    throwIfAborted(sig, "swipe");
    const params: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input)) {
      if (!SWIPE_CONTROL_KEYS.has(key) && value !== undefined) params[key] = value;
    }
    if (input.extraParams) {
      for (const [key, value] of Object.entries(input.extraParams)) {
        if (value !== undefined) params[key] = value;
      }
    }
    if (![params.startX, params.startY, params.endX, params.endY].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0)) {
      return { ok: false, verb: "swipe", error: "swipe requires startX, startY, endX and endY as finite numbers of 0 or more" };
    }
    if (input.holdMs !== undefined && params.hold_ms === undefined) {
      params.hold_ms = Math.round(input.holdMs);
    }
    if (params.durationMs === undefined && params.duration_ms === undefined) {
      params.durationMs = DEFAULT_SWIPE_MS;
    }
    const checkDuration = params.durationMs ?? params.duration_ms;
    if (typeof checkDuration !== "number" || !Number.isFinite(checkDuration) || checkDuration <= 0) {
      return { ok: false, verb: "swipe", error: "swipe durationMs must be a positive number" };
    }
    this.pageInterruptions.closed = 0;
    const plannedScroll = input.raw === true || PLANNED_SWIPE_KEYS.some((k) => params[k] !== undefined);
    return this.executeAction("swipe", "swipe", params, input, sig, {
      ...(plannedScroll ? { plannedScroll: true } : {}),
    });
  }

  async scroll(input: InteractScrollInput, signal?: AbortSignal): Promise<InteractActionResult<E>> {
    const sig = mergeSignals(input.signal, signal);
    throwIfAborted(sig, "scroll");
    const { profile, scroll, size, slowDrag } = await this.planScroll(input.direction, input, sig);
    this.pageInterruptions.closed = 0;
    let params: Record<string, unknown> = { ...scroll.params };
    if (profile.platform === "android" && this.transport.keyboardGuard) {
      const guard = this.transport.keyboardGuard(this.currentRead);
      params = swipeOffKeyboard(params as SwipeLine & Record<string, unknown>, size, guard);
    }
    if (input.stealth !== undefined && params.stealth === undefined) {
      params = { ...params, stealth: input.stealth };
    }
    const startY = finiteNumber(params.startY) ?? undefined;
    return this.executeAction("scroll", "swipe", params, input, sig, {
      plannedScroll: true,
      scroll: { ...scroll, params },
      startY,
      slowDrag,
    });
  }

  async press(input: InteractPressInput<E>, signal?: AbortSignal): Promise<InteractActionResult<E>> {
    const sig = mergeSignals(input.signal, signal);
    throwIfAborted(sig, "press");
    const { key, keyCode: code } = input;
    let wireVerb: string;
    let wireParams: Record<string, unknown>;
    const irreversible = input.irreversible === true ? { irreversible: true } : {};
    if (code !== undefined && key === undefined) {
      if (!Number.isInteger(code) || code < 0) {
        return { ok: false, verb: "press", error: "press keyCode must be a non-negative integer" };
      }
      if (this.platform === "ios") {
        return { ok: false, verb: "press", unsupported: true, error: "unsupported_platform: keyCode is not available on iPhone; use key: Enter or Search" };
      }
      if (this.transport.a11yEngine && !INTERACT_A11Y_KEY_CODES.has(code)) {
        return { ok: false, verb: "press", unsupported: true, error: `press: keyCode ${code} is not available on this phone` };
      }
      wireVerb = "key";
      wireParams = { keyCode: code, ...irreversible };
    } else if (key !== undefined && code === undefined) {
      if (!PRESS_KEYS.includes(key)) {
        return { ok: false, verb: "press", error: `press key must be one of ${PRESS_KEYS.join(", ")}` };
      }
      if (this.transport.a11yEngine && !INTERACT_A11Y_PRESS_KEYS.includes(key)) {
        return { ok: false, verb: "press", unsupported: true, error: `press: this phone has no ${key} key; only ${INTERACT_A11Y_PRESS_KEYS.join(", ")} work on it` };
      }
      if (this.platform === "android") {
        wireVerb = "key";
        wireParams = { keyCode: INTERACT_PRESS_KEY_CODES[key], ...irreversible };
      } else if (key === "Enter" || key === "Search") {
        wireVerb = "type";
        wireParams = { text: "\n", clear: false, ...irreversible };
      } else {
        const hidKey = INTERACT_IOS_HID_KEYS[key];
        if (hidKey && (await this.transport.iosHidKeys?.(sig))) {
          wireVerb = "key";
          wireParams = { key: hidKey, ...irreversible };
        } else {
          return { ok: false, verb: "press", unsupported: true, error: `unsupported_platform: the ${key} key is not available on iPhone; only Enter and Search work there` };
        }
      }
    } else {
      return { ok: false, verb: "press", error: "press requires exactly one of key or keyCode" };
    }

    const extracted = extractTarget(input);
    if (extracted.kind === "error") return { ok: false, verb: "press", error: extracted.error };
    const target = extracted.kind === "target" ? extracted.target : null;
    const focused = target
      ? await this.focusTarget("press", target, input, sig)
      : { ok: true as const, point: undefined, element: undefined, ref: undefined, semanticLabel: undefined, located: undefined };
    if (!focused.ok) return focused.result;

    this.pageInterruptions.closed = 0;
    return this.executeAction("press", wireVerb, wireParams, input, sig, {
      point: focused.point,
      element: focused.element,
      ref: focused.ref,
      semanticLabel: focused.semanticLabel,
      located: focused.located,
    });
  }

  async back(options: InteractActionOptions = {}, signal?: AbortSignal): Promise<InteractActionResult<E>> {
    const sig = mergeSignals(options.signal, signal);
    throwIfAborted(sig, "back");
    this.pageInterruptions.closed = 0;
    if (this.platform === "android") {
      return this.executeAction("back", "back", {}, options, sig);
    }
    const button = this.transport.backButton?.(this.currentRead);
    if (button) {
      const point = { x: Math.round(button.x), y: Math.round(button.y) };
      return this.executeAction("back", "tap", { x: point.x, y: point.y }, options, sig, { point });
    }
    const size = this.knownSize() ?? DEFAULT_IOS_EDGE_SIZE;
    return this.executeAction("back", "swipe", iosEdgeBack(size), options, sig);
  }

  async home(options: InteractActionOptions = {}, signal?: AbortSignal): Promise<InteractActionResult<E>> {
    const sig = mergeSignals(options.signal, signal);
    throwIfAborted(sig, "home");
    this.pageInterruptions.closed = 0;
    return this.platform === "ios"
      ? this.executeAction("home", "key", { key: "home" }, options, sig)
      : this.executeAction("home", "home", {}, options, sig);
  }

  async open(
    input: string | InteractOpenInput,
    optionsOrSignal?: Omit<InteractOpenInput, "app"> | AbortSignal,
    signal?: AbortSignal,
  ): Promise<InteractActionResult<E>> {
    const extraOpts = optionsOrSignal instanceof AbortSignal ? undefined : optionsOrSignal;
    const trailingSignal = optionsOrSignal instanceof AbortSignal ? optionsOrSignal : signal;
    const opts: InteractOpenInput = typeof input === "string" ? { ...(extraOpts ?? {}), app: input } : input;
    const sig = mergeSignals(opts.signal, trailingSignal);
    throwIfAborted(sig, "open");
    if (!opts.app || !opts.app.trim()) {
      return { ok: false, verb: "open", error: "open requires an app package or bundle identifier" };
    }
    if (this.platform === "ios" && opts.activity !== undefined) {
      return { ok: false, verb: "open", unsupported: true, error: "unsupported_platform: activity is not available on iPhone; pass only the app's bundle id" };
    }
    if (opts.freshLaunch) {
      await this.stop({ app: opts.app, raw: true, capture: false, signal: sig }).catch((err) => {
        if (err instanceof InteractStoppedError) throw err;
      });
    }
    this.pageInterruptions.closed = 0;
    const wireVerb = this.platform === "ios" ? "open_app" : "start_app";
    const wireParams: Record<string, unknown> = this.platform === "ios"
      ? { bundle_identifier: opts.app }
      : { package: opts.app, ...(opts.activity !== undefined ? { activity: opts.activity } : {}) };
    return this.executeAction("open", wireVerb, wireParams, opts, sig, {
      wrapDispatch: this.transport.onOpen ? (run) => this.transport.onOpen!(opts.app, run, sig) : undefined,
    });
  }

  async stop(
    input: string | InteractStopInput,
    optionsOrSignal?: Omit<InteractStopInput, "app"> | AbortSignal,
    signal?: AbortSignal,
  ): Promise<InteractActionResult<E>> {
    const extraOpts = optionsOrSignal instanceof AbortSignal ? undefined : optionsOrSignal;
    const trailingSignal = optionsOrSignal instanceof AbortSignal ? optionsOrSignal : signal;
    const opts: InteractStopInput = typeof input === "string" ? { ...(extraOpts ?? {}), app: input } : input;
    const sig = mergeSignals(opts.signal, trailingSignal);
    throwIfAborted(sig, "stop");
    if (!opts.app || !opts.app.trim()) {
      return { ok: false, verb: "stop", error: "stop requires an app package or bundle identifier" };
    }
    if (this.platform === "android" && this.transport.canStopApp === false) {
      return { ok: false, verb: "stop", unsupported: true, error: "stopApp is not available on this Android phone: closing apps needs privileged access" };
    }
    this.pageInterruptions.closed = 0;
    const wireVerb = this.platform === "ios" ? "kill" : "stop_app";
    const wireParams: Record<string, unknown> = this.platform === "ios"
      ? { bundle_identifier: opts.app }
      : { package: opts.app };
    return this.executeAction("stop", wireVerb, wireParams, opts, sig);
  }

  async read(options: InteractReadOptions = {}, signal?: AbortSignal): Promise<InteractReadResult<E>> {
    const sig = mergeSignals(options.signal, signal);
    throwIfAborted(sig, "read");
    const raw = options.raw === true;
    const observational = options.observational === true;
    const discloseRefs = options.discloseRefs !== false;
    const fresh: InteractReadFresh = options.fresh ?? false;
    const bypassCache = fresh !== false;
    const wantInterruptions = !raw && !observational && this.wantsReadInterruptions(options.checkInterruptions);

    for (let attempt = 0; attempt < 2; attempt++) {
      throwIfAborted(sig, "read");
      const cached = !bypassCache && (raw || !this.cachedReadRaw) ? this.currentRead : null;
      if (cached) {
        if (discloseRefs && !raw && !this.cachedReadRaw && this.activeRefSeq !== cached.seq) {
          this.discloseCurrentRead();
        }
        const cachedMutationSeq = this.cachedReadMutationSeq ?? this.mutationSeq;
        if (!wantInterruptions) return { screen: cached, reused: true, mutationSeq: cachedMutationSeq };
        const cleared = await this.clearReadInterruptions(cached, this.haltPolicy(options.haltOnInterruption), sig, discloseRefs);
        const clearedMutationSeq = this.screenMutationSeq.get(cleared.screen);
        if (clearedMutationSeq !== this.mutationSeq) {
          if (attempt === 0) continue;
          throw new Error("another action superseded the screen read");
        }
        return {
          screen: cleared.screen,
          reused: cleared.notes.length === 0,
          mutationSeq: clearedMutationSeq,
          ...(cleared.notes.length > 0 ? { interruptionNotes: cleared.notes } : {}),
        };
      }

      const seqBefore = this.mutationSeq;
      const readInput = await raceAbort(
        this.transport.readScreen(
          { fresh: bypassCache ? fresh : true, raw, ...(observational ? { observational: true } : {}) },
          sig,
        ),
        sig,
        "read",
      );
      throwIfAborted(sig, "read");
      if (this.mutationSeq !== seqBefore) {
        if (attempt === 0) continue;
        throw new Error("another action superseded the screen read");
      }
      const { screen, refMap } = this.stampScreen(readInput, seqBefore);
      if (!raw || screen.els.length > 0) {
        this.storeScreen(screen, Boolean(screen.settled), refMap, seqBefore, discloseRefs, raw);
      } else {
        this.invalidate();
      }

      if (!wantInterruptions) return { screen, reused: false, mutationSeq: seqBefore };
      const cleared = await this.clearReadInterruptions(screen, this.haltPolicy(options.haltOnInterruption), sig, discloseRefs);
      const clearedMutationSeq = this.screenMutationSeq.get(cleared.screen);
      if (clearedMutationSeq !== this.mutationSeq) {
        if (attempt === 0) continue;
        throw new Error("another action superseded the screen read");
      }
      return {
        screen: cleared.screen,
        reused: false,
        mutationSeq: clearedMutationSeq,
        ...(cleared.notes.length > 0 ? { interruptionNotes: cleared.notes } : {}),
      };
    }
    throw new Error("another action superseded the screen read");
  }

  async screenshot(options: InteractScreenshotOptions = {}, signal?: AbortSignal): Promise<InteractScreenshotResult> {
    const sig = mergeSignals(options.signal, signal);
    throwIfAborted(sig, "screenshot");
    if (this.screenshotReadMode() === "tree") throw new Error(`screenshot: ${TREE_READS_NO_PICTURE}`);
    if (!this.mayContinue()) throw new Error(`screenshot: ${SECURE_ENTRY_MESSAGE}`);
    if (this.transport.takeScreenshot) {
      return raceAbort(this.transport.takeScreenshot(sig), sig, "screenshot");
    }
    if (!this.transport.shot) throw new Error("screenshot: no screenshot capture is configured");
    const shot = await raceAbort(
      this.transport.shot({ fresh: options.fresh ?? false, settle: options.settle ?? true }, sig),
      sig,
      "screenshot",
    );
    if ("error" in shot) throw new Error(`screenshot: ${shot.error}`);
    return {
      data: shot.data,
      mimeType: shot.mimeType,
      ...(shot.px ? { width: shot.px.width, height: shot.px.height } : {}),
    };
  }

  async clear(options: InteractActionOptions = {}, signal?: AbortSignal): Promise<InteractActionResult<E>> {
    const sig = mergeSignals(options.signal, signal);
    throwIfAborted(sig, "clear");
    if (this.platform === "ios") {
      return { ok: false, verb: "clear", unsupported: true, error: "unsupported_platform: clear is not available on iPhone; use fill with clear: true" };
    }
    return this.executeAction("clear", "clear", {}, options, sig);
  }

  async recent(options: InteractActionOptions = {}, signal?: AbortSignal): Promise<InteractActionResult<E>> {
    const sig = mergeSignals(options.signal, signal);
    throwIfAborted(sig, "recent");
    this.pageInterruptions.closed = 0;
    return this.executeAction("recent", "recent", {}, options, sig);
  }

  private syncMutationGeneration(): boolean {
    const current = this.mutationSeq;
    if (current !== this.lastObservedMutationSeq) {
      this.lastObservedMutationSeq = current;
      this.cachedRead = null;
      this.cachedReadMutationSeq = null;
      this.cachedReadRaw = false;
      this.cachedSettled = null;
      this.cachedSettledMutationSeq = null;
      this.cachedRefMap = new Map();
      this.activeRefMap = new Map();
      this.activeRefSeq = -1;
      return true;
    }
    return false;
  }

  private stampScreen(
    input: InteractScreenInput<E>,
    mutationSeq: number,
    settledOverride?: boolean,
  ): { screen: InteractScreen<E>; refMap: Map<string, InteractSnapshotRef<E>> } {
    this.syncMutationGeneration();
    const seq = ++this.generation;
    const { els, refs, refMap } = stampSnapshotRefs(input.els, seq);
    const { mutationSeq: _inputMutationSeq, seq: _inputSeq, ...rest } = input;
    const text = syncSerializedScreenText(rest.text, rest.source, seq, els);
    const tree = rest.tree === rest.text ? text : rest.tree;
    const screen: InteractScreen<E> = {
      ...rest,
      text,
      ...(tree !== undefined ? { tree } : {}),
      els,
      seq,
      refs,
      ...(settledOverride !== undefined ? { settled: settledOverride } : {}),
    };
    this.screenMutationSeq.set(screen, mutationSeq);
    return { screen, refMap };
  }

  private commitScreen(input: InteractScreenInput<E>, mutationSeq: number, settled: boolean): InteractScreen<E> {
    const { screen, refMap } = this.stampScreen(input, mutationSeq, settled ? true : input.settled);
    this.storeScreen(screen, settled, refMap, mutationSeq);
    return screen;
  }

  private storeScreen(
    screen: InteractScreen<E>,
    settled: boolean,
    refMap: Map<string, InteractSnapshotRef<E>>,
    mutationSeq: number,
    discloseRefs = true,
    raw = false,
  ): void {
    this.cachedRead = screen;
    this.cachedReadMutationSeq = mutationSeq;
    this.cachedReadRaw = raw;
    this.cachedSettled = settled ? { screen: screen.text, seq: screen.seq, read: screen } : null;
    this.cachedSettledMutationSeq = settled ? mutationSeq : null;
    this.cachedRefMap = refMap;
    const canDisclose = discloseRefs && !raw;
    if (canDisclose) {
      this.activeRefMap = refMap;
      this.activeRefSeq = screen.seq;
    } else {
      this.activeRefMap = new Map();
      this.activeRefSeq = -1;
    }
    if (screen.shot) this.frames.prime(screen.shot);
  }

  private async buildStaleRef(
    ref: string,
    expectedSeq: number | null,
    activeScreen: InteractScreen<E> | null,
    signal: AbortSignal | undefined,
    verb: string,
    validatedSeq?: number,
  ): Promise<StaleRefError<E>> {
    let freshScreen: InteractScreen<E> | null = activeScreen;
    if (!freshScreen) {
      try {
        freshScreen = (await this.read({ fresh: false, raw: false, checkInterruptions: false, observational: true, discloseRefs: true, signal })).screen;
      } catch (err) {
        if (err instanceof InteractStoppedError || (err instanceof Error && err.name === "AbortError")) throw err;
        throwIfAborted(signal, verb);
        freshScreen = null;
      }
    }
    const currentSeq = freshScreen ? freshScreen.seq : this.snapshotSeq;
    const reason = activeScreen === null
      ? `snapshot ref "${ref}" is stale because the cached snapshot was invalidated before this action (current snapshot seq is ${currentSeq})`
      : expectedSeq !== null && expectedSeq !== activeScreen.seq
        ? `snapshot ref "${ref}" belongs to snapshot seq ${expectedSeq}, but current snapshot seq is ${currentSeq}`
        : validatedSeq !== undefined && validatedSeq !== activeScreen.seq
          ? `snapshot ref "${ref}" belonged to snapshot seq ${validatedSeq}, but snapshot seq ${currentSeq} replaced it before dispatch`
          : `snapshot ref "${ref}" was not found on snapshot seq ${currentSeq} (snapshot lists ${activeScreen.els.length} element${activeScreen.els.length === 1 ? "" : "s"})`;
    return new StaleRefError<E>({
      ref,
      expectedSeq,
      currentSeq,
      screen: freshScreen,
      reason,
    });
  }

  private failedLocateResult(verb: string, resolved: Extract<InteractLocateResult<E>, { ok: false }>): InteractActionResult<E> {
    return {
      ok: false,
      verb,
      error: resolved.error,
      ...(resolved.element ? { element: resolved.element } : {}),
      ...(resolved.ref ? { ref: resolved.ref } : {}),
      ...(resolved.semanticLabel ? { semanticLabel: resolved.semanticLabel } : {}),
      ...(resolved.located ? { located: resolved.located } : {}),
      ...(resolved.staleRef ? { staleRef: resolved.staleRef } : {}),
      ...(resolved.screen ? { screen: resolved.screen } : {}),
    };
  }

  private async locateSnapshotRef(
    rawRef: string,
    explicitSeq: number | undefined,
    canCheck: boolean,
    purpose: string,
    isFill: boolean,
    signal: AbortSignal | undefined,
  ): Promise<InteractLocateResult<E>> {
    const parsed = parseSnapshotRef(rawRef, explicitSeq);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    const activeScreen = this.disclosedRead;
    const entry = activeScreen !== null
      && this.activeRefSeq === activeScreen.seq
      && (parsed.expectedSeq === null || parsed.expectedSeq === activeScreen.seq)
      ? this.activeRefMap.get(parsed.ref)
      : undefined;

    if (!activeScreen || !entry) {
      const stale = await this.buildStaleRef(parsed.ref, parsed.expectedSeq, activeScreen, signal, "locate");
      return {
        ok: false,
        error: stale.message,
        ref: parsed.ref,
        staleRef: stale,
        ...(stale.screen ? { screen: stale.screen } : {}),
      };
    }

    const effectiveSize = activeScreen.size.width > 0 && activeScreen.size.height > 0 ? activeScreen.size : this.knownSize();
    const validBox = hasValidFrame(entry.box, effectiveSize);
    const slider = isSliderElement(entry.element);
    const semanticLabel = entry.semanticLabel || undefined;

    if (validBox && !slider) {
      const point = frameCenter(entry.box);
      return {
        ok: true,
        point,
        element: entry.element,
        ref: entry.ref,
        refSeq: entry.seq,
        ...(semanticLabel ? { semanticLabel } : {}),
        located: {
          verdict: "found",
          by: "ref",
          x: point.x,
          y: point.y,
          w: entry.box[2],
          h: entry.box[3],
          confidence: null,
          noul: null,
        },
      };
    }

    if (canCheck) {
      const words = visibleWords(entry.element).trim();
      const defaultRealTree = this.readMode() !== "screen";
      const realTree = isRealTreeElement(entry.element, activeScreen.source, defaultRealTree);
      const kind = resolveElementKind(entry.element, kindOf(entry.element.cls), realTree, isFill);

      if (!validBox) {
        if (!words) {
          return {
            ok: false,
            error: `snapshot ref "${entry.ref}" has no valid on-screen frame and no visible words for visual fallback; nothing was tapped`,
            element: entry.element,
            ref: entry.ref,
            ...(semanticLabel ? { semanticLabel } : {}),
          };
        }
        if (hasFallbackWordCollision(activeScreen.els, entry.element, words, kind, activeScreen.source, defaultRealTree, isFill)) {
          return {
            ok: false,
            error: `snapshot ref "${entry.ref}" has no valid on-screen frame and its fallback words ${JSON.stringify(words)} are not unique on this screen; nothing was tapped`,
            element: entry.element,
            ref: entry.ref,
            ...(semanticLabel ? { semanticLabel } : {}),
          };
        }
      }

      const overrides = validBox && slider && words
        ? (() => {
            const sameWordMatches = collidingFallbackElements(
              activeScreen.els,
              words,
              kind,
              activeScreen.source,
              defaultRealTree,
              isFill,
            ).filter((m) => m === entry.element || hasValidFrame(m.frame, effectiveSize));
            return sameWordMatches.length > 1
              ? indexedMatchOverrides(entry.element, sameWordMatches, effectiveSize, realTree, isFill)
              : {};
          })()
        : {};

      const res = await this.locateElement(entry.element, overrides, true, purpose, isFill, signal, activeScreen.source, false);
      if (!res.ok) {
        return {
          ...res,
          ref: entry.ref,
          ...(semanticLabel ? { semanticLabel } : {}),
        };
      }
      return {
        ...res,
        ref: entry.ref,
        refSeq: entry.seq,
        ...(semanticLabel ? { semanticLabel } : {}),
      };
    }

    const reason = slider
      ? `snapshot ref "${entry.ref}" points to a slider and requires a screen checker`
      : `snapshot ref "${entry.ref}" has no valid on-screen frame and no screen checker is available`;
    return {
      ok: false,
      error: `${reason}; nothing was tapped`,
      element: entry.element,
      ref: entry.ref,
      ...(semanticLabel ? { semanticLabel } : {}),
    };
  }

  private async focusTarget(
    verb: string,
    target: InteractTarget<E>,
    input: InteractActionOptions & { purpose?: string },
    signal: AbortSignal | undefined,
  ): Promise<
    | {
        ok: true;
        point: InteractPoint;
        element?: E;
        ref?: string;
        semanticLabel?: string;
        located?: InteractLocateRecord;
        /** The target is a picker wheel a fill sets: nothing was tapped, and `refGuard` is still to be checked. */
        wheel?: true;
        refGuard?: RefDispatchGuard;
      }
    | { ok: false; result: InteractActionResult<E> }
  > {
    const resolved = await this.locate(target, { raw: input.raw === true, purpose: input.purpose ?? verb, verb, signal });
    if (!resolved.ok) {
      return { ok: false, result: this.failedLocateResult(verb, resolved) };
    }
    const point = { x: Math.round(resolved.point.x), y: Math.round(resolved.point.y) };
    const focusParams: Record<string, unknown> = {
      x: point.x,
      y: point.y,
      ...(input.stealth !== undefined ? { stealth: input.stealth } : {}),
    };
    const refGuard = refGuardFor(target, resolved);
    // A tap on a wheel moves it to the row under the finger, so a fill must not tap one.
    if (verb === "fill" && this.platform === "ios" && isPickerWheel(resolved.element)) {
      return {
        ok: true,
        point,
        element: resolved.element,
        ref: resolved.ref,
        semanticLabel: resolved.semanticLabel,
        located: resolved.located,
        wheel: true,
        ...(refGuard ? { refGuard } : {}),
      };
    }
    const focused = await this.executeAction(verb, "tap", focusParams, { ...input, capture: false, checkInterruptions: false }, signal, {
      point,
      element: resolved.element,
      ref: resolved.ref,
      ...(refGuard ? { refGuard } : {}),
      semanticLabel: resolved.semanticLabel,
      located: resolved.located,
    });
    if (!focused.ok) return { ok: false, result: focused };
    return {
      ok: true,
      point,
      element: resolved.element,
      ref: resolved.ref,
      semanticLabel: resolved.semanticLabel,
      located: resolved.located,
    };
  }

  private mayContinue(): boolean {
    return this.transport.mayContinue ? this.transport.mayContinue() : true;
  }

  private haltPolicy(override?: boolean): boolean {
    if (override !== undefined) return override;
    if (this.defaultHaltOnInterruption !== undefined) return this.defaultHaltOnInterruption;
    const h = this.transport.haltOnInterruption;
    return typeof h === "function" ? h() : (h ?? false);
  }

  private wantsReadInterruptions(override?: boolean | InteractInterruptionMode): boolean {
    if (override === false || override === "off") return false;
    if (override === true || override === "all") return true;
    return this.interruptionMode === "all";
  }

  private knownSize(): InteractSize | null {
    const fromRead = this.currentRead?.size;
    if (fromRead && fromRead.width > 0 && fromRead.height > 0) return fromRead;
    const fromTransport = this.transport.size?.();
    if (fromTransport && fromTransport.width > 0 && fromTransport.height > 0) return fromTransport;
    return null;
  }

  private async resolveSize(explicit: InteractSize | undefined, raw: boolean, signal: AbortSignal | undefined): Promise<{ size: InteractSize; tree?: string }> {
    if (explicit && explicit.width > 0 && explicit.height > 0) return { size: explicit };
    const known = this.knownSize();
    if (known) return { size: known };
    if (this.readMode() === "tree" || raw || !this.transport.shot) {
      const { screen } = await this.read({ fresh: false, raw: true, discloseRefs: false, signal });
      if (screen.size.width > 0 && screen.size.height > 0) return { size: screen.size, tree: screen.tree ?? screen.text };
      throw new Error("the screen's size is unknown (the screen read returned no dimensions)");
    }
    const shot = await this.getShot(false, signal);
    if ("error" in shot) {
      const { screen } = await this.read({ fresh: false, raw: true, discloseRefs: false, signal });
      if (screen.size.width > 0 && screen.size.height > 0) return { size: screen.size, tree: screen.tree ?? screen.text };
      throw new Error(`the screen's size is unknown (${shot.error})`);
    }
    if (shot.px && shot.px.width > 0 && shot.px.height > 0) return { size: shot.px };
    const afterShot = this.knownSize();
    if (afterShot) return { size: afterShot };
    throw new Error("the screen's size is unknown");
  }

  private async gestureSchemas(signal?: AbortSignal): Promise<GestureSchemas> {
    const empty: GestureSchemas = { swipeCatch: null, heldDrag: null, slowDrag: null };
    if (!this.schemaProbe) return empty;
    return (await raceAbort(this.schemaProbe(), signal, "profile")) ?? empty;
  }

  private async getShot(fresh: boolean, signal: AbortSignal | undefined): Promise<Shot> {
    throwIfAborted(signal, "shot");
    if (this.readMode() === "tree") return { error: TREE_READS_NO_PICTURE };
    if (!this.mayContinue()) return { error: SECURE_ENTRY_MESSAGE };
    if (fresh) {
      this.frames.clear();
      if (!this.transport.shot) return { error: "no screenshot capture is configured" };
      const taken = await raceAbort(this.transport.shot({ fresh: true, settle: false }, signal), signal, "shot");
      if (!("error" in taken)) this.frames.prime(taken);
      return taken;
    }
    return raceAbort(this.frames.get(), signal, "shot");
  }

  private async locateElement(
    el: E,
    overrides: { words?: string; kind?: string; questions?: { row: string; vis: string } },
    canCheck: boolean,
    purpose: string,
    isFill: boolean,
    signal: AbortSignal | undefined,
    screenSource?: InteractReadSource,
    allowDirectTree = true,
  ): Promise<InteractLocateResult<E>> {
    const words = (overrides.words ?? visibleWords(el)).trim();
    const rawKind = overrides.kind ?? kindOf(el.cls);
    const realTree = (el.src ?? screenSource ?? this.currentRead?.source ?? (this.readMode() === "screen" ? "screen" : "tree")) !== "screen";
    const kind = overrides.kind ?? resolveElementKind(el, rawKind, realTree, isFill);
    const semanticLabel = semanticLabelOf(el) || undefined;
    const validFrame = hasValidFrame(el.frame, this.knownSize());
    if (!canCheck && !validFrame) {
      return {
        ok: false,
        error: `element ${semanticLabel ? JSON.stringify(semanticLabel) : "target"} has no usable bounds on this screen`,
        element: el,
        ...(el.ref ? { ref: el.ref } : {}),
      };
    }
    if (!canCheck || (allowDirectTree && !isSliderElement(el, kind) && !overrides.questions && validFrame)) {
      const point = frameCenter(el.frame);
      return {
        ok: true,
        point,
        element: el,
        ...(el.ref ? { ref: el.ref } : {}),
        ...(semanticLabel ? { semanticLabel } : {}),
        located: {
          verdict: "found",
          by: "tree",
          x: point.x,
          y: point.y,
          w: el.frame[2],
          h: el.frame[3],
          confidence: null,
          noul: null,
        },
      };
    }
    const askedWords = words ? `"${words}"` : "";
    const checkerFrame = validFrame ? el.frame : null;
    return this.locateByChecker(askedWords, checkerFrame, kind, overrides.questions, `${purpose}: ${words || kind}`, el, signal);
  }

  private async locateByChecker(
    words: string,
    frame: InteractFrame | null,
    kind: string | undefined,
    questions: { row: string; vis: string } | undefined,
    purpose: string,
    element: E | undefined,
    signal: AbortSignal | undefined,
  ): Promise<InteractLocateResult<E>> {
    const ask = this.transport.ask;
    if (!ask) return { ok: false, error: "no screen checker is configured", element };
    const io: LocateIo = {
      readMode: this.readMode(),
      ask: (p, images, qs) => raceAbort(ask(p, images, qs), signal, "locate"),
      shot: () => this.getShot(false, signal),
      size: () => this.knownSize() ?? { width: 0, height: 0 },
      unlabeled: this.unlabeledLocate,
      mayContinue: () => this.mayContinue() && !signal?.aborted,
    };
    let result: Located | { error: string };
    try {
      result = await locate(io, { words, frame, kind, ...(questions ? { questions } : {}) }, purpose);
    } catch (err) {
      if (err instanceof InteractStoppedError) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, error: `the screen checker did not answer (${msg})`, element };
    }
    if ("error" in result) return { ok: false, error: result.error, element };
    const record = toLocateRecord(result);
    if (result.verdict !== "found" || !Number.isFinite(result.x) || !Number.isFinite(result.y)) {
      const name = words || `the ${kind ?? "element"}`;
      const reason = result.verdict === "hidden"
        ? `the screen checker says ${name} is not visible on the screen now`
        : `the screen checker could not find ${name} on the screen`;
      return { ok: false, error: reason, element, located: record };
    }
    const semanticLabel = element ? semanticLabelOf(element) || undefined : undefined;
    return {
      ok: true,
      point: { x: Math.round(result.x), y: Math.round(result.y) },
      element,
      ...(element?.ref ? { ref: element.ref } : {}),
      ...(semanticLabel ? { semanticLabel } : {}),
      located: record,
    };
  }

  private createInterruptionJudge(signal: AbortSignal | undefined): InterruptionJudge<InteractScreen<E>> | null {
    const custom = this.transport.interruptionJudge;
    if (custom) {
      return typeof custom === "function" ? { look: (screen) => custom(screen, signal) } : custom;
    }
    const mode = this.readMode();
    if (mode === "tree") return null;
    const ask = this.transport.ask;
    if (!ask) return null;
    const look = interruptionLook(
      { ask: (p, images, qs) => raceAbort(ask(p, images, qs), signal, "interruption") },
      this.interruptionAnswers,
    );
    return {
      look: async (screen) => {
        const shot = screen.shot ?? (await this.getShot(false, signal));
        if ("error" in shot) {
          return { name: "a popup over the app", unsure: `may cover the app (${shot.error})` };
        }
        const size = tapSize(shot, () => screen.size);
        const frame: InterruptionFrame = { shot: { data: shot.data, mimeType: shot.mimeType }, size };
        return look(frame);
      },
    };
  }

  private async clearReadInterruptions(
    initial: InteractScreen<E>,
    haltOnInterruption: boolean,
    signal: AbortSignal | undefined,
    discloseRefs = true,
  ): Promise<{ screen: InteractScreen<E>; notes: string[] }> {
    const judge = this.createInterruptionJudge(signal);
    if (!judge) return { screen: initial, notes: [] };
    const notes: string[] = [];
    const sleepFn = (ms: number) => (this.transport.sleep ? this.transport.sleep(ms, signal) : defaultSleep(ms, signal));
    const backKey = this.platform === "android";
    const screen = await pastInterruptions<InteractScreen<E>>(initial, {
      haltOnInterruption,
      notes,
      page: this.pageInterruptions,
      judge,
      read: async () => (await this.read({ fresh: true, raw: false, checkInterruptions: false, discloseRefs, signal })).screen,
      tap: async (press: InterruptionPress, _kind: InterruptionKind | undefined) => {
        const res = await this.executeAction("tap", "tap", { x: press.x, y: press.y }, { raw: true, capture: false, signal }, signal);
        return res.ok ? null : (res.error ?? "the tap failed");
      },
      ...(backKey
        ? {
            back: async () => {
              const res = await this.executeAction("back", "back", {}, { raw: true, capture: false, signal }, signal);
              return res.ok ? null : (res.error ?? "back failed");
            },
          }
        : {}),
      sleep: sleepFn,
    });
    return { screen, notes };
  }

  private async executeAction(
    publicVerb: string,
    wireVerb: string,
    params: Record<string, unknown>,
    options: InteractActionOptions,
    signal: AbortSignal | undefined,
    extra: {
      point?: InteractPoint;
      element?: E;
      ref?: string;
      refGuard?: RefDispatchGuard;
      semanticLabel?: string;
      located?: InteractLocateRecord;
      plannedScroll?: boolean;
      scroll?: PageScroll;
      startY?: number;
      slowDrag?: boolean;
      wrapDispatch?: (run: () => Promise<InteractDispatchOutcome<E>>) => Promise<InteractDispatchOutcome<E>>;
    } = {},
  ): Promise<InteractActionResult<E>> {
    throwIfAborted(signal, publicVerb);
    if (extra.refGuard) {
      const activeScreen = this.disclosedRead;
      const stillValid = activeScreen !== null
        && activeScreen.seq === extra.refGuard.seq
        && this.activeRefSeq === activeScreen.seq
        && this.activeRefMap.has(extra.refGuard.ref);
      if (!stillValid) {
        const stale = await this.buildStaleRef(
          extra.refGuard.ref,
          extra.refGuard.expectedSeq,
          activeScreen,
          signal,
          publicVerb,
          extra.refGuard.seq,
        );
        return {
          ok: false,
          verb: publicVerb,
          error: stale.message,
          ref: extra.refGuard.ref,
          staleRef: stale,
          ...(stale.screen ? { screen: stale.screen } : {}),
        };
      }
    }
    const wantCapture = options.capture !== false;
    const raw = options.raw === true;
    const actionSeq = this.noteMutation();

    const runDispatch = () =>
      this.transport.dispatch(
        {
          verb: wireVerb,
          params,
          capture: wantCapture,
          ...(extra.plannedScroll ? { plannedScroll: true } : {}),
          ...(extra.element ? { element: extra.element } : {}),
          ...(extra.ref ? { ref: extra.ref } : {}),
          ...(extra.semanticLabel ? { semanticLabel: extra.semanticLabel } : {}),
          ...(extra.located ? { located: extra.located } : {}),
          ...(raw ? { raw: true } : {}),
          ...(options.reply ? { reply: true } : {}),
          ...(options.sendGateSkip ? { sendGateSkip: options.sendGateSkip } : {}),
        },
        signal,
      );

    const outcome = await raceAbort(
      extra.wrapDispatch ? extra.wrapDispatch(runDispatch) : runDispatch(),
      signal,
      publicVerb,
    );

    const meta = {
      ...(outcome.unsupported ? { unsupported: true as const } : {}),
      ...(outcome.reply !== undefined ? { reply: outcome.reply } : {}),
      ...(extra.point ? { point: extra.point } : {}),
      ...(extra.element ? { element: extra.element } : {}),
      ...(extra.ref ? { ref: extra.ref } : {}),
      ...(extra.semanticLabel ? { semanticLabel: extra.semanticLabel } : {}),
      ...(extra.located ? { located: extra.located } : {}),
      ...(extra.scroll ? { scroll: extra.scroll } : {}),
      ...(extra.startY !== undefined ? { startY: extra.startY } : {}),
      ...(extra.slowDrag !== undefined ? { slowDrag: extra.slowDrag } : {}),
      ...(outcome.details ? { details: outcome.details } : {}),
    };

    if (!outcome.ok) {
      return { ok: false, verb: publicVerb, error: outcome.error ?? `${publicVerb} failed`, ...meta };
    }

    if (!wantCapture) {
      return { ok: true, verb: publicVerb, ...meta };
    }

    const inline = outcome.settledCapture;
    const inlineMutationSeq = inline?.mutationSeq ?? inline?.seq;
    const inlineUsable = inline !== undefined && this.mutationSeq === actionSeq && (inlineMutationSeq === undefined || inlineMutationSeq === actionSeq);
    let screen: InteractScreen<E>;
    let reusedCapture: boolean;

    if (inlineUsable) {
      screen = this.commitScreen({ ...inline, settled: true }, actionSeq, true);
      reusedCapture = true;
    } else {
      throwIfAborted(signal, publicVerb);
      try {
        if (this.transport.settle) {
          await raceAbort(this.transport.settle(wireVerb, signal), signal, publicVerb);
        }
        throwIfAborted(signal, publicVerb);
        const readInput = await raceAbort(this.transport.readScreen({ fresh: true, afterAction: true, raw }, signal), signal, publicVerb);
        throwIfAborted(signal, publicVerb);
        if (this.mutationSeq !== actionSeq) {
          return { ok: true, verb: publicVerb, captureError: "another action superseded the screen capture", ...meta };
        }
        screen = this.commitScreen({ ...readInput, settled: readInput.settled ?? true }, actionSeq, true);
        reusedCapture = false;
      } catch (err) {
        if (err instanceof InteractStoppedError || (err instanceof Error && err.name === "AbortError")) throw err;
        throwIfAborted(signal, publicVerb);
        return { ok: true, verb: publicVerb, captureError: err instanceof Error ? err.message : String(err), ...meta };
      }
    }

    let interruptionNotes: string[] | undefined;
    if (!raw && this.wantsReadInterruptions(options.checkInterruptions)) {
      const cleared = await this.clearReadInterruptions(screen, this.haltPolicy(options.haltOnInterruption), signal);
      screen = cleared.screen;
      if (cleared.notes.length > 0) interruptionNotes = cleared.notes;
    }

    const settledCapture: InteractSettledCapture<E> = { screen: screen.text, seq: screen.seq, read: screen };
    return {
      ok: true,
      verb: publicVerb,
      screen,
      settledCapture,
      reusedCapture,
      ...(interruptionNotes ? { interruptionNotes } : {}),
      ...meta,
    };
  }
}

export function createInteractEngine<E extends InteractElement = InteractElement>(
  transport: InteractTransport<E>,
  options?: InteractEngineOptions,
): InteractEngine<E> {
  return new InteractEngine(transport, options);
}
