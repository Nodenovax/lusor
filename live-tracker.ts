export const MAX_LIVE_FRAME_BYTES = 4 * 1024 * 1024;
export const LUSOR_LIVE_VIEW_ORIGIN = "https://app.lusor.ai";
export const LUSOR_DEVICES_DASHBOARD_URL = `${LUSOR_LIVE_VIEW_ORIGIN}/devices`;

export const LIVE_VIEW_CSP: Readonly<Record<string, readonly string[]>> = {
  "frame-src": [LUSOR_LIVE_VIEW_ORIGIN],
  "img-src": ["blob:"],
};

export type SessionLiveTaskKind = "agent" | "interact" | "scrape" | "crawl" | "search";

export interface SessionLiveTask {
  readonly deviceId: string | null;
  readonly taskId: string;
  readonly kind: SessionLiveTaskKind;
  readonly status: string;
  readonly liveViewUrl: string | null;
  readonly finished: boolean;
  readonly updatedAt: number;
}

export function isLiveTaskActive(task: SessionLiveTask | null): boolean {
  return task !== null && (!task.finished || task.status === "waiting_for_input" || task.status === "awaiting_human");
}

export class LiveViewValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LiveViewValidationError";
  }
}

export interface LiveFrameTarget {
  readonly seq: number;
  readonly epoch: number;
  readonly deviceId: string;
}

export interface LiveFrameRecord extends LiveFrameTarget {
  readonly mime: "image/png" | "image/jpeg";
  readonly width: number;
  readonly height: number;
  readonly bytes: Uint8Array;
  readonly byteLength: number;
  readonly updatedAt: number;
}

export interface LiveFrameReadResult extends LiveFrameTarget {
  readonly mime: "image/png" | "image/jpeg";
  readonly width: number;
  readonly height: number;
  readonly bytes: Uint8Array;
}

export interface LiveSelectionSnapshot {
  readonly selectedDeviceId: string | null;
  readonly streamEpoch: number;
}

export function sameLiveFrameTarget(a: LiveFrameTarget | null, b: LiveFrameTarget | null): boolean {
  return a !== null && b !== null && a.seq === b.seq && a.epoch === b.epoch && a.deviceId === b.deviceId;
}

export function hasFetchedLiveFrame(fetched: LiveFrameTarget | null, wanted: LiveFrameTarget | null): boolean {
  return (
    fetched !== null &&
    wanted !== null &&
    fetched.epoch === wanted.epoch &&
    fetched.deviceId === wanted.deviceId &&
    fetched.seq >= wanted.seq
  );
}

export function selectBoundLiveFrame(
  latestFrame: LiveFrameRecord | null,
  current: LiveSelectionSnapshot,
  request: { readonly seq: number; readonly epoch: number },
  maxBytes: number = MAX_LIVE_FRAME_BYTES,
): LiveFrameReadResult | null {
  if (
    latestFrame === null ||
    latestFrame.byteLength > maxBytes ||
    current.selectedDeviceId === null ||
    latestFrame.deviceId !== current.selectedDeviceId ||
    latestFrame.epoch !== current.streamEpoch ||
    latestFrame.epoch !== request.epoch ||
    latestFrame.seq < request.seq
  ) {
    return null;
  }
  return {
    seq: latestFrame.seq,
    epoch: latestFrame.epoch,
    deviceId: latestFrame.deviceId,
    mime: latestFrame.mime,
    width: latestFrame.width,
    height: latestFrame.height,
    bytes: latestFrame.bytes,
  };
}

export function assertBoundSelection(
  current: LiveSelectionSnapshot,
  requested: { readonly deviceId: string; readonly epoch: number },
  action: "tap" | "key",
): void {
  if (
    current.selectedDeviceId === null ||
    current.selectedDeviceId !== requested.deviceId ||
    current.streamEpoch !== requested.epoch
  ) {
    throw new LiveViewValidationError(`Phone selection changed before ${action} was sent.`);
  }
}

export function shouldPaintLiveFrame(args: {
  readonly wanted: LiveFrameTarget | null;
  readonly requested: LiveFrameTarget;
  readonly received: LiveFrameTarget | null;
  readonly painted?: LiveFrameTarget | null;
}): boolean {
  const { wanted, requested, received, painted = null } = args;
  if (wanted === null || received === null) return false;
  if (received.epoch !== wanted.epoch || received.deviceId !== wanted.deviceId) return false;
  if (received.epoch !== requested.epoch || received.deviceId !== requested.deviceId) return false;
  if (received.seq < requested.seq) return false;
  if (
    painted !== null &&
    painted.epoch === received.epoch &&
    painted.deviceId === received.deviceId &&
    received.seq <= painted.seq
  ) {
    return false;
  }
  return true;
}

export async function stopTrackedLiveTask(args: {
  readonly tracker: SessionLiveTracker;
  readonly session: string;
  readonly thing: string;
  readonly taskId: string;
  readonly stopRemote: (task: SessionLiveTask) => Promise<{ readonly status?: string | null }>;
}): Promise<{ readonly ok: true; readonly status: string }> {
  const tracked = args.tracker.get(args.session, args.thing);
  if (!tracked || tracked.taskId !== args.taskId) {
    throw new LiveViewValidationError("No matching cloud task is tracked for this session.");
  }
  if (!isLiveTaskActive(tracked)) {
    throw new LiveViewValidationError(`Cloud task "${args.taskId}" is already ${tracked.status}.`);
  }
  const stopped = await args.stopRemote(tracked);
  const rawStatus = typeof stopped.status === "string" ? stopped.status.trim() : "";
  const status =
    rawStatus.length > 0 &&
    rawStatus !== "processing" &&
    rawStatus !== "awaiting_human" &&
    rawStatus !== "waiting_for_input"
      ? rawStatus
      : "stopped";
  const current = args.tracker.get(args.session, args.thing);
  if (current !== null && current.taskId === args.taskId) {
    args.tracker.update(args.session, args.thing, {
      taskId: args.taskId,
      kind: tracked.kind,
      deviceId: tracked.deviceId,
      status,
      liveViewUrl: tracked.liveViewUrl,
      finished: true,
    });
  }
  return { ok: true, status };
}

export interface SessionLiveTaskPatch {
  readonly deviceId?: string | null;
  readonly taskId: string;
  readonly kind: SessionLiveTaskKind;
  readonly status: string;
  readonly liveViewUrl?: string | null;
  readonly finished: boolean;
}

export interface LiveViewPrincipalLike {
  readonly kind: string;
}

export interface LiveViewAccessAnswerLike {
  readonly kind: string;
  readonly ticks: readonly string[];
  readonly depth: number;
}

export type LiveViewAdmissionDecision =
  | { readonly kind: "allow"; readonly thing: string; readonly canControl: boolean }
  | { readonly kind: "deny"; readonly reason: string };

const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;
const WHITESPACE_RE = /\s/;
const DEFAULT_MAX_SESSIONS = 500;

export function validateLiveViewUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 4096) return null;
  if (CONTROL_CHAR_RE.test(trimmed) || WHITESPACE_RE.test(trimmed)) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.hostname.toLowerCase() !== "app.lusor.ai") return null;
  if (parsed.port !== "") return null;
  if (parsed.username !== "" || parsed.password !== "") return null;
  if (!parsed.pathname.startsWith("/")) return null;
  return parsed.toString();
}

export function evaluateLiveViewAdmission(
  principal: LiveViewPrincipalLike,
  answers: Readonly<Record<string, LiveViewAccessAnswerLike>>,
  toolsKindName: string,
): LiveViewAdmissionDecision {
  if (principal.kind !== "person") {
    return { kind: "deny", reason: "lusor: live view is available to signed-in people only" };
  }
  const candidates: { readonly thing: string; readonly answer: LiveViewAccessAnswerLike }[] = [];
  for (const key of Object.keys(answers)) {
    if (!Object.hasOwn(answers, key)) continue;
    const answer = answers[key];
    if (answer === undefined) continue;
    if (answer.kind !== toolsKindName) continue;
    if (!answer.ticks.includes("read")) continue;
    candidates.push({ thing: key, answer });
  }
  if (candidates.length === 0) {
    return { kind: "deny", reason: "lusor: live view is not available in this session" };
  }
  candidates.sort((a, b) => a.answer.depth - b.answer.depth || a.thing.localeCompare(b.thing));
  const nearest = candidates[0]!;
  const canControl = nearest.answer.ticks.includes("edit") || nearest.answer.ticks.includes("use");
  return { kind: "allow", thing: nearest.thing, canControl };
}

export interface SessionLiveTracker {
  get(session: string, thing: string): SessionLiveTask | null;
  update(session: string, thing: string, patch: SessionLiveTaskPatch): SessionLiveTask;
  clear(session: string, thing: string): void;
  subscribe(session: string, thing: string, listener: () => void): () => void;
  size(): number;
}

export interface SessionLiveTrackerOptions {
  readonly now?: () => number;
  readonly maxSessions?: number;
}

function trackerKey(session: string, thing: string): string {
  return JSON.stringify([session, thing]);
}

export function createSessionLiveTracker(options: SessionLiveTrackerOptions = {}): SessionLiveTracker {
  const now = options.now ?? (() => Date.now());
  const maxSessions = Math.max(1, options.maxSessions ?? DEFAULT_MAX_SESSIONS);
  const tasks = new Map<string, SessionLiveTask>();
  const listeners = new Map<string, Set<() => void>>();

  function notify(key: string): void {
    const subs = listeners.get(key);
    if (!subs) return;
    for (const listener of [...subs]) listener();
  }

  return {
    get(session, thing) {
      return tasks.get(trackerKey(session, thing)) ?? null;
    },

    update(session, thing, patch) {
      const key = trackerKey(session, thing);
      const existing = tasks.get(key);
      const sameTask = existing !== undefined && existing.taskId === patch.taskId;
      const incomingUrl = patch.liveViewUrl === undefined ? undefined : validateLiveViewUrl(patch.liveViewUrl);
      const liveViewUrl =
        incomingUrl !== undefined && incomingUrl !== null
          ? incomingUrl
          : patch.liveViewUrl === null
            ? null
            : sameTask
              ? existing.liveViewUrl
              : null;
      const deviceId =
        patch.deviceId !== undefined
          ? patch.deviceId
          : sameTask
            ? existing.deviceId
            : null;
      const record: SessionLiveTask = {
        deviceId,
        taskId: patch.taskId,
        kind: patch.kind,
        status: patch.status,
        liveViewUrl,
        finished: patch.finished,
        updatedAt: now(),
      };
      if (tasks.has(key)) tasks.delete(key);
      tasks.set(key, record);
      while (tasks.size > maxSessions) {
        const oldest = tasks.keys().next().value;
        if (oldest === undefined) break;
        tasks.delete(oldest);
      }
      notify(key);
      return record;
    },

    clear(session, thing) {
      const key = trackerKey(session, thing);
      if (tasks.delete(key)) {
        notify(key);
      }
    },

    subscribe(session, thing, listener) {
      const key = trackerKey(session, thing);
      let subs = listeners.get(key);
      if (!subs) {
        subs = new Set();
        listeners.set(key, subs);
      }
      subs.add(listener);
      return () => {
        const current = listeners.get(key);
        if (!current) return;
        current.delete(listener);
        if (current.size === 0) listeners.delete(key);
      };
    },

    size() {
      return tasks.size;
    },
  };
}
