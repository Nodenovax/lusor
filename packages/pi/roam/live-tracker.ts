export const MAX_LIVE_FRAME_BYTES = 4 * 1024 * 1024;
export const LUSOR_LIVE_VIEW_ORIGIN = "https://app.lusor.ai";
export const LUSOR_DEVICES_DASHBOARD_URL = `${LUSOR_LIVE_VIEW_ORIGIN}/devices`;

export const LIVE_VIEW_CSP: Readonly<Record<string, readonly string[]>> = {
  "img-src": ["blob:"],
};

export type SessionLiveTaskKind = "agent" | "interact" | "scrape" | "crawl" | "search";

export interface SessionLiveTask {
  readonly deviceId: string | null;
  readonly taskId: string;
  readonly kind: SessionLiveTaskKind;
  readonly status: string;
  readonly liveViewUrl: string | null;
  readonly liveViewApiUrl: string | null;
  readonly finished: boolean;
  readonly updatedAt: number;
}

export function isLiveTaskActive(task: Pick<SessionLiveTask, "finished" | "status"> | null): boolean {
  return task !== null && (!task.finished || task.status === "waiting_for_input" || task.status === "awaiting_human");
}

export function canUseCloudScreenshotFallback(args: {
  readonly canControl: boolean;
  readonly hasCloudApiKey: boolean;
}): boolean {
  return args.canControl && args.hasCloudApiKey;
}

export type CloudDisplayRotation = 0 | 1 | 2 | 3;

export interface CloudDisplayGeometry {
  readonly displayWidth: number;
  readonly displayHeight: number;
  readonly rotation: CloudDisplayRotation;
}

export interface CloudGeometryRecord {
  readonly epoch: number;
  readonly geometrySeq: number;
  readonly geometry: CloudDisplayGeometry;
  readonly pairedFromFrameSeq?: number | null;
}

export interface CloudWorkspaceRecord {
  readonly epoch: number;
  readonly workspaceId: string;
}

export interface PaintedLiveFrame extends LiveFrameTarget {
  readonly geometrySeq: number | null;
}

export function sameCloudDisplayGeometry(
  a: CloudDisplayGeometry | null | undefined,
  b: CloudDisplayGeometry | null | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.displayWidth === b.displayWidth &&
    a.displayHeight === b.displayHeight &&
    a.rotation === b.rotation
  );
}

export function applyCloudGeometryUpdate(args: {
  readonly existing: CloudGeometryRecord | undefined;
  readonly epoch: number;
  readonly nextGeometry: CloudDisplayGeometry | null;
  readonly nextSeq: () => number;
}): CloudGeometryRecord | null {
  if (args.nextGeometry === null) {
    return null;
  }
  if (
    args.existing !== undefined &&
    args.existing.epoch === args.epoch &&
    sameCloudDisplayGeometry(args.existing.geometry, args.nextGeometry)
  ) {
    return args.existing;
  }
  return {
    epoch: args.epoch,
    geometrySeq: args.nextSeq(),
    geometry: args.nextGeometry,
    pairedFromFrameSeq: null,
  };
}

export function recordCloudFramePairing(args: {
  readonly existing: CloudGeometryRecord | undefined;
  readonly epoch: number;
  readonly frameSeq: number;
  readonly pairedGeometrySeq: number | null;
}): CloudGeometryRecord | undefined {
  const { existing, epoch, frameSeq, pairedGeometrySeq } = args;
  if (existing === undefined || existing.epoch !== epoch) {
    return existing;
  }
  if (pairedGeometrySeq === null || pairedGeometrySeq !== existing.geometrySeq) {
    return existing.pairedFromFrameSeq === null ? existing : { ...existing, pairedFromFrameSeq: null };
  }
  if (typeof existing.pairedFromFrameSeq === "number" && existing.pairedFromFrameSeq > 0) {
    return existing;
  }
  return {
    ...existing,
    pairedFromFrameSeq: frameSeq,
  };
}

export function isPaintedCloudFrameTapReady(args: {
  readonly canControl: boolean;
  readonly cloudTapReady: boolean;
  readonly selectedDeviceId: string | null;
  readonly streamEpoch: number;
  readonly serverFrame: PaintedLiveFrame | null;
  readonly paintedFrame: PaintedLiveFrame | null;
}): boolean {
  if (!args.canControl || !args.cloudTapReady || args.selectedDeviceId === null) {
    return false;
  }
  if (args.serverFrame === null || args.paintedFrame === null) {
    return false;
  }
  if (
    args.serverFrame.deviceId !== args.selectedDeviceId ||
    args.serverFrame.epoch !== args.streamEpoch ||
    args.paintedFrame.deviceId !== args.selectedDeviceId ||
    args.paintedFrame.epoch !== args.streamEpoch
  ) {
    return false;
  }
  return (
    args.serverFrame.geometrySeq !== null &&
    args.serverFrame.geometrySeq > 0 &&
    args.paintedFrame.geometrySeq === args.serverFrame.geometrySeq &&
    args.paintedFrame.seq <= args.serverFrame.seq
  );
}

export function pairCloudFrameGeometry(args: {
  readonly geometryRecord: CloudGeometryRecord | undefined;
  readonly epoch: number;
  readonly frameGeometry: CloudDisplayGeometry | null | undefined;
}): { readonly geometry: CloudDisplayGeometry | null; readonly geometrySeq: number | null } {
  if (
    args.geometryRecord !== undefined &&
    args.geometryRecord.epoch === args.epoch &&
    args.frameGeometry !== null &&
    args.frameGeometry !== undefined &&
    sameCloudDisplayGeometry(args.geometryRecord.geometry, args.frameGeometry)
  ) {
    return {
      geometry: args.frameGeometry,
      geometrySeq: args.geometryRecord.geometrySeq,
    };
  }
  return { geometry: null, geometrySeq: null };
}

export function isCloudTapReady(args: {
  readonly canControl: boolean;
  readonly selectedRoute: string | null;
  readonly selectedDeviceId: string | null;
  readonly selectedDeviceConnected: boolean;
  readonly hasCloudApiKey: boolean;
  readonly workspaceId: string | null | undefined;
  readonly geometryEpoch: number | null | undefined;
  readonly geometrySeq: number | null | undefined;
  readonly geometry: CloudDisplayGeometry | null | undefined;
  readonly streamEpoch: number;
  readonly frame: Pick<LiveFrameRecord, "epoch" | "deviceId" | "geometrySeq" | "geometry"> | null;
}): boolean {
  return (
    args.canControl &&
    args.selectedRoute === "cloud" &&
    args.selectedDeviceId !== null &&
    args.selectedDeviceConnected &&
    args.hasCloudApiKey &&
    typeof args.workspaceId === "string" &&
    args.workspaceId.trim().length > 0 &&
    args.geometryEpoch === args.streamEpoch &&
    typeof args.geometrySeq === "number" &&
    args.geometrySeq > 0 &&
    args.geometry !== null &&
    args.geometry !== undefined &&
    args.frame !== null &&
    args.frame.epoch === args.streamEpoch &&
    args.frame.deviceId === args.selectedDeviceId &&
    args.frame.geometrySeq === args.geometrySeq &&
    sameCloudDisplayGeometry(args.frame.geometry, args.geometry)
  );
}

export type CloudIdleWatchDecision =
  | { readonly kind: "skip" }
  | { readonly kind: "offline"; readonly deviceName: string }
  | { readonly kind: "watch"; readonly deviceId: string; readonly apiUrl: string };

export function resolveCloudIdleWatchDecision(args: {
  readonly canControl: boolean;
  readonly hasCloudApiKey: boolean;
  readonly apiBaseUrl: string | null | undefined;
  readonly selectedRoute: string | null;
  readonly selectedDeviceId: string | null;
  readonly selectedDevice: { readonly id: string; readonly name: string; readonly route: string; readonly connected: boolean } | null;
  readonly userStoppedDeviceId: string | null;
  readonly streamEpoch: number;
  readonly watchSettledKey: string | null;
}): CloudIdleWatchDecision {
  if (args.selectedRoute !== "cloud" || args.selectedDeviceId === null) {
    return { kind: "skip" };
  }
  if (!args.canControl || !args.hasCloudApiKey) {
    return { kind: "skip" };
  }
  if (args.userStoppedDeviceId !== null && args.userStoppedDeviceId === args.selectedDeviceId) {
    return { kind: "skip" };
  }
  const apiUrl = normalizeLiveViewApiUrl(args.apiBaseUrl);
  if (apiUrl === null) {
    return { kind: "skip" };
  }
  if (args.selectedDevice === null || args.selectedDevice.route !== "cloud" || args.selectedDevice.id !== args.selectedDeviceId) {
    return { kind: "skip" };
  }
  if (!args.selectedDevice.connected) {
    return { kind: "offline", deviceName: args.selectedDevice.name };
  }
  const watchKey = `${args.streamEpoch}:${args.selectedDeviceId}:${apiUrl}`;
  if (args.watchSettledKey === watchKey) {
    return { kind: "skip" };
  }
  return { kind: "watch", deviceId: args.selectedDeviceId, apiUrl };
}

export type CloudLiveViewBootstrapDecision =
  | { readonly kind: "refuse" }
  | { readonly kind: "start"; readonly apiUrl: string; readonly allowScreenshotFallback: boolean };

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export function validateCloudBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("API URL must be a valid https:// URL or a loopback http:// URL.");
  }
  if (parsed.username !== "" || parsed.password !== "") {
    throw new Error("API URL must not include embedded credentials.");
  }
  if (parsed.search !== "" || trimmed.includes("?") || parsed.hash !== "" || trimmed.includes("#")) {
    throw new Error("API URL must not include a query string or fragment.");
  }
  const hostname = parsed.hostname.toLowerCase();
  const allowedProtocol =
    parsed.protocol === "https:" || (parsed.protocol === "http:" && LOOPBACK_HOSTS.has(hostname));
  if (!allowedProtocol) {
    throw new Error("API URL must use https:// (or http:// for localhost / 127.0.0.1 / [::1]).");
  }
  return parsed.toString().replace(/\/+$/, "");
}

function normalizeLiveViewApiUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 2048) return null;
  if (CONTROL_CHAR_RE.test(trimmed) || WHITESPACE_RE.test(trimmed)) return null;
  try {
    return validateCloudBaseUrl(trimmed);
  } catch {
    return null;
  }
}

export function resolveCloudLiveViewBootstrap(args: {
  readonly liveViewApiUrl: string | null | undefined;
  readonly currentApiBaseUrl: string | null | undefined;
  readonly canControl: boolean;
  readonly hasCloudApiKey: boolean;
}): CloudLiveViewBootstrapDecision {
  const apiUrl = normalizeLiveViewApiUrl(args.liveViewApiUrl);
  if (apiUrl === null) {
    return { kind: "refuse" };
  }
  const currentApiUrl = normalizeLiveViewApiUrl(args.currentApiBaseUrl);
  return {
    kind: "start",
    apiUrl,
    allowScreenshotFallback:
      canUseCloudScreenshotFallback({
        canControl: args.canControl,
        hasCloudApiKey: args.hasCloudApiKey,
      }) &&
      currentApiUrl !== null &&
      currentApiUrl === apiUrl,
  };
}

export class LiveViewValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LiveViewValidationError";
  }
}

export class LiveViewPermissionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LiveViewPermissionError";
  }
}

export interface TrackedLiveScreenshotInput {
  readonly deviceId?: string | null;
  readonly taskId?: string | null;
  readonly mime: "image/png" | "image/jpeg";
  readonly width: number;
  readonly height: number;
  readonly bytes: Uint8Array;
}

export interface TrackedLiveScreenshot {
  readonly seq: number;
  readonly deviceId: string;
  readonly taskId: string | null;
  readonly mime: "image/png" | "image/jpeg";
  readonly width: number;
  readonly height: number;
  readonly bytes: Uint8Array;
  readonly byteLength: number;
  readonly updatedAt: number;
}

export type CloudFrameBindingDecision =
  | { readonly kind: "accept"; readonly deviceId: string; readonly bindSelection: boolean }
  | { readonly kind: "drop"; readonly reason: "missing_device" | "route_mismatch" | "device_mismatch" };

export function resolveCloudFrameDeviceBinding(args: {
  readonly selectedDeviceId: string | null;
  readonly selectedRoute: string | null;
  readonly confirmedDeviceId: string | null | undefined;
}): CloudFrameBindingDecision {
  const confirmed = typeof args.confirmedDeviceId === "string" ? args.confirmedDeviceId.trim() : "";
  if (confirmed.length === 0) {
    return { kind: "drop", reason: "missing_device" };
  }
  if (args.selectedRoute !== null && args.selectedRoute !== "cloud") {
    return { kind: "drop", reason: "route_mismatch" };
  }
  if (args.selectedDeviceId === null) {
    return { kind: "accept", deviceId: confirmed, bindSelection: true };
  }
  if (args.selectedDeviceId !== confirmed) {
    return { kind: "drop", reason: "device_mismatch" };
  }
  return { kind: "accept", deviceId: confirmed, bindSelection: false };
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
  readonly geometry?: CloudDisplayGeometry | null;
  readonly geometrySeq?: number | null;
}

export interface LiveFrameReadResult extends LiveFrameTarget {
  readonly mime: "image/png" | "image/jpeg";
  readonly width: number;
  readonly height: number;
  readonly bytes: Uint8Array;
  readonly geometrySeq: number | null;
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
    geometrySeq:
      typeof latestFrame.geometrySeq === "number" && latestFrame.geometrySeq > 0 ? latestFrame.geometrySeq : null,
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

export interface CloudControlStateSnapshot {
  readonly aborted: boolean;
  readonly selectedDeviceId: string | null;
  readonly selectedRoute: string | null;
  readonly streamEpoch: number;
  readonly selectedDeviceConnected: boolean;
  readonly selectedDeviceName: string | null;
  readonly hasCloudApiKey: boolean;
  readonly apiBaseUrl: string | null;
  readonly configKey: string;
  readonly workspace: CloudWorkspaceRecord | undefined;
  readonly geometry: CloudGeometryRecord | undefined;
  readonly latestFrame: LiveFrameRecord | null;
}

export interface VerifiedCloudControlContext {
  readonly workspaceId: string;
  readonly geometry: CloudDisplayGeometry;
  readonly geometrySeq: number;
  readonly frame: LiveFrameRecord;
}

export function assertCloudControlReady(args: {
  readonly state: CloudControlStateSnapshot;
  readonly requested: {
    readonly deviceId: string;
    readonly epoch: number;
    readonly frameSeq?: number;
    readonly geometrySeq?: number;
  };
  readonly action: "tap" | "key";
  readonly expectedConfigKey: string;
  readonly expectedApiBaseUrl: string;
  readonly expectedGeometrySeq?: number;
  readonly signal?: AbortSignal;
}): VerifiedCloudControlContext {
  const { state, requested, action } = args;
  assertBoundSelection(
    { selectedDeviceId: state.selectedDeviceId, streamEpoch: state.streamEpoch },
    requested,
    action,
  );
  if (state.selectedRoute !== "cloud") {
    throw new LiveViewValidationError(`Phone selection changed before ${action} was sent.`);
  }
  if (!state.hasCloudApiKey || state.apiBaseUrl === null) {
    throw new LiveViewValidationError(
      action === "tap"
        ? "Configure a Lusor API key in Settings -> Lusor to tap a Cloud phone."
        : "Configure a Lusor API key in Settings -> Lusor to control a Cloud phone.",
    );
  }
  if (state.configKey !== args.expectedConfigKey || state.apiBaseUrl !== args.expectedApiBaseUrl) {
    throw new LiveViewValidationError(`Lusor Cloud settings changed before ${action} was sent.`);
  }
  if (state.aborted || args.signal?.aborted) {
    throw new LiveViewValidationError(`Live View closed or selection changed before ${action} was sent.`);
  }
  if (!state.selectedDeviceConnected) {
    throw new LiveViewValidationError(
      `${state.selectedDeviceName ?? requested.deviceId} is offline. Reconnect or resume it in Lusor Dashboard.`,
    );
  }
  const workspaceId =
    state.workspace !== undefined && state.workspace.epoch === requested.epoch
      ? state.workspace.workspaceId.trim()
      : "";
  if (workspaceId.length === 0) {
    throw new LiveViewValidationError("Cloud workspace is not ready for this stream yet.");
  }
  const geoEntry = state.geometry;
  if (!geoEntry || geoEntry.epoch !== requested.epoch) {
    throw new LiveViewValidationError("Cloud phone display geometry is not ready yet.");
  }
  if (args.expectedGeometrySeq !== undefined && geoEntry.geometrySeq !== args.expectedGeometrySeq) {
    throw new LiveViewValidationError(`Cloud phone screen geometry changed before ${action} was sent.`);
  }
  const boundFrame =
    state.latestFrame !== null &&
    state.latestFrame.epoch === requested.epoch &&
    state.latestFrame.deviceId === requested.deviceId
      ? state.latestFrame
      : null;
  if (!boundFrame) {
    throw new LiveViewValidationError("Cloud phone screen frame is not ready yet.");
  }
  if (
    boundFrame.geometrySeq !== geoEntry.geometrySeq ||
    !boundFrame.geometry ||
    !sameCloudDisplayGeometry(boundFrame.geometry, geoEntry.geometry)
  ) {
    throw new LiveViewValidationError("Cloud phone screen geometry updated; wait for the next frame.");
  }
  if (action === "tap") {
    if (
      typeof requested.geometrySeq !== "number" ||
      !Number.isInteger(requested.geometrySeq) ||
      requested.geometrySeq < 1
    ) {
      throw new LiveViewValidationError("Cloud phone tap requires paired screen geometry; wait for the next frame.");
    }
    if (requested.geometrySeq !== geoEntry.geometrySeq) {
      throw new LiveViewValidationError("Cloud phone screen geometry updated; wait for the next frame.");
    }
    if (
      typeof requested.frameSeq !== "number" ||
      !Number.isInteger(requested.frameSeq) ||
      requested.frameSeq < 1
    ) {
      throw new LiveViewValidationError("Cloud phone tap requires a painted screen frame; wait for the next frame.");
    }
    if (geoEntry.pairedFromFrameSeq === null) {
      throw new LiveViewValidationError("Cloud phone screen geometry updated; wait for the next frame.");
    }
    const minPairedFrameSeq =
      typeof geoEntry.pairedFromFrameSeq === "number" && geoEntry.pairedFromFrameSeq > 0
        ? geoEntry.pairedFromFrameSeq
        : boundFrame.seq;
    if (requested.frameSeq < minPairedFrameSeq || requested.frameSeq > boundFrame.seq) {
      throw new LiveViewValidationError("Cloud phone screen updated before tap was sent; wait for the next frame.");
    }
  }
  return {
    workspaceId,
    geometry: boundFrame.geometry,
    geometrySeq: geoEntry.geometrySeq,
    frame: boundFrame,
  };
}

export async function runBoundCloudControl<TClient>(args: {
  readonly action: "tap" | "key";
  readonly requested: {
    readonly deviceId: string;
    readonly epoch: number;
    readonly frameSeq?: number;
    readonly geometrySeq?: number;
  };
  readonly signal: AbortSignal;
  readonly readState: () => CloudControlStateSnapshot;
  readonly withCloudClient: <T>(fn: (client: TClient) => Promise<T>) => Promise<T>;
  readonly validateBeforeClient?: (ready: VerifiedCloudControlContext) => void;
  readonly dispatch: (client: TClient, ready: VerifiedCloudControlContext, signal: AbortSignal) => Promise<void>;
}): Promise<{ readonly ok: true }> {
  const initialState = args.readState();
  const expectedConfigKey = initialState.configKey;
  const expectedApiBaseUrl = initialState.apiBaseUrl ?? "";
  const initialReady = assertCloudControlReady({
    state: initialState,
    requested: args.requested,
    action: args.action,
    expectedConfigKey,
    expectedApiBaseUrl,
    signal: args.signal,
  });
  args.validateBeforeClient?.(initialReady);

  await args.withCloudClient(async (client) => {
    const liveReady = assertCloudControlReady({
      state: args.readState(),
      requested: args.requested,
      action: args.action,
      expectedConfigKey,
      expectedApiBaseUrl,
      expectedGeometrySeq: args.action === "tap" ? initialReady.geometrySeq : undefined,
      signal: args.signal,
    });
    await args.dispatch(client, liveReady, args.signal);
  });

  const afterState = args.readState();
  assertBoundSelection(
    { selectedDeviceId: afterState.selectedDeviceId, streamEpoch: afterState.streamEpoch },
    args.requested,
    args.action,
  );
  if (afterState.aborted || args.signal.aborted || afterState.selectedRoute !== "cloud") {
    throw new LiveViewValidationError(`Phone selection changed before ${args.action} completed.`);
  }
  return { ok: true };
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
      liveViewApiUrl: tracked.liveViewApiUrl,
      finished: true,
    });
  }
  return { ok: true, status };
}

export async function captureBoundCloudScreenshot(args: {
  readonly canControl: boolean;
  readonly deviceId: string;
  readonly epoch: number;
  readonly nextSeq: () => number;
  readonly fetchScreenshot: () => Promise<{
    readonly mime: "image/png" | "image/jpeg";
    readonly width: number;
    readonly height: number;
    readonly bytes: Uint8Array;
  }>;
  readonly maxBytes?: number;
  readonly now?: () => number;
}): Promise<LiveFrameRecord> {
  if (!args.canControl) {
    throw new LiveViewPermissionError("lusor: edit or use permission is required to control phones.");
  }
  const cap = Math.min(MAX_LIVE_FRAME_BYTES, Math.max(1, args.maxBytes ?? MAX_LIVE_FRAME_BYTES));
  const shot = await args.fetchScreenshot();
  if (shot.bytes.byteLength === 0 || shot.bytes.byteLength > cap) {
    throw new LiveViewValidationError("Cloud phone screenshot exceeded the live frame size limit.");
  }
  if (!Number.isInteger(shot.width) || shot.width < 1 || !Number.isInteger(shot.height) || shot.height < 1) {
    throw new LiveViewValidationError("Cloud phone screenshot returned invalid image dimensions.");
  }
  const copy = new Uint8Array(shot.bytes.byteLength);
  copy.set(shot.bytes);
  return {
    seq: args.nextSeq(),
    epoch: args.epoch,
    deviceId: args.deviceId,
    mime: shot.mime,
    width: shot.width,
    height: shot.height,
    bytes: copy,
    byteLength: copy.byteLength,
    updatedAt: (args.now ?? Date.now)(),
  };
}

export interface SessionLiveTaskPatch {
  readonly deviceId?: string | null;
  readonly taskId: string;
  readonly kind: SessionLiveTaskKind;
  readonly status: string;
  readonly liveViewUrl?: string | null;
  readonly liveViewApiUrl?: string | null;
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
const LIVE_VIEW_TOKEN_PATH_RE = /^\/live\/([A-Za-z0-9._-]{8,2048})\/?$/;
const DEFAULT_MAX_SESSIONS = 500;
const MAX_SCREENSHOTS_PER_SESSION = 8;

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

export function extractLiveViewToken(raw: unknown): string | null {
  const safeUrl = validateLiveViewUrl(raw);
  if (safeUrl === null) return null;
  const parsed = new URL(safeUrl);
  const match = LIVE_VIEW_TOKEN_PATH_RE.exec(parsed.pathname);
  if (!match) return null;
  const token = match[1]!;
  if (token.includes("..")) return null;
  return token;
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
  recordScreenshot(session: string, thing: string, shot: TrackedLiveScreenshotInput): TrackedLiveScreenshot | null;
  getScreenshot(session: string, thing: string, deviceId?: string | null): TrackedLiveScreenshot | null;
  clearScreenshots(session: string, thing: string): void;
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
  const screenshots = new Map<string, Map<string, TrackedLiveScreenshot>>();
  const listeners = new Map<string, Set<() => void>>();
  let screenshotSeq = 0;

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
      const incomingApiUrl = patch.liveViewApiUrl === undefined ? undefined : normalizeLiveViewApiUrl(patch.liveViewApiUrl);
      const liveViewApiUrl =
        incomingUrl !== undefined && incomingUrl !== null
          ? incomingApiUrl !== undefined
            ? incomingApiUrl
            : sameTask && existing.liveViewUrl === incomingUrl
              ? existing.liveViewApiUrl
              : null
          : patch.liveViewUrl === null
            ? null
            : sameTask && liveViewUrl !== null
              ? existing.liveViewApiUrl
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
        liveViewApiUrl,
        finished: patch.finished,
        updatedAt: now(),
      };
      if (tasks.has(key)) tasks.delete(key);
      tasks.set(key, record);
      while (tasks.size > maxSessions) {
        const oldest = tasks.keys().next().value;
        if (oldest === undefined) break;
        tasks.delete(oldest);
        screenshots.delete(oldest);
      }
      notify(key);
      return record;
    },

    recordScreenshot(session, thing, shot) {
      const deviceKey = typeof shot.deviceId === "string" ? shot.deviceId.trim() : "";
      if (
        deviceKey.length === 0 ||
        shot.bytes.byteLength === 0 ||
        shot.bytes.byteLength > MAX_LIVE_FRAME_BYTES ||
        !Number.isInteger(shot.width) ||
        shot.width < 1 ||
        !Number.isInteger(shot.height) ||
        shot.height < 1
      ) {
        return null;
      }
      const key = trackerKey(session, thing);
      let byDevice = screenshots.get(key);
      if (byDevice) {
        screenshots.delete(key);
      } else {
        byDevice = new Map();
      }
      screenshots.set(key, byDevice);
      const copy = new Uint8Array(shot.bytes.byteLength);
      copy.set(shot.bytes);
      screenshotSeq += 1;
      const record: TrackedLiveScreenshot = {
        seq: screenshotSeq,
        deviceId: deviceKey,
        taskId: shot.taskId ?? null,
        mime: shot.mime,
        width: shot.width,
        height: shot.height,
        bytes: copy,
        byteLength: copy.byteLength,
        updatedAt: now(),
      };
      if (byDevice.has(deviceKey)) byDevice.delete(deviceKey);
      byDevice.set(deviceKey, record);
      while (byDevice.size > MAX_SCREENSHOTS_PER_SESSION) {
        const oldestDevice = byDevice.keys().next().value;
        if (oldestDevice === undefined) break;
        byDevice.delete(oldestDevice);
      }
      while (screenshots.size > maxSessions) {
        const oldestSession = screenshots.keys().next().value;
        if (oldestSession === undefined) break;
        screenshots.delete(oldestSession);
      }
      notify(key);
      return record;
    },

    getScreenshot(session, thing, deviceId) {
      const byDevice = screenshots.get(trackerKey(session, thing));
      if (!byDevice || byDevice.size === 0) return null;
      if (typeof deviceId === "string") {
        const trimmed = deviceId.trim();
        if (trimmed.length === 0) return null;
        return byDevice.get(trimmed) ?? null;
      }
      let latest: TrackedLiveScreenshot | null = null;
      for (const entry of byDevice.values()) {
        if (latest === null || entry.seq > latest.seq) latest = entry;
      }
      return latest;
    },

    clearScreenshots(session, thing) {
      const key = trackerKey(session, thing);
      if (screenshots.delete(key)) {
        notify(key);
      }
    },

    clear(session, thing) {
      const key = trackerKey(session, thing);
      const deletedTask = tasks.delete(key);
      const deletedShots = screenshots.delete(key);
      if (deletedTask || deletedShots) {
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
