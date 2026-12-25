import { validateCloudBaseUrl } from "./config.ts";
import { formatApiErrorBody, isRecord, sanitizeSecret } from "./format.ts";
import { MAX_LIVE_FRAME_BYTES } from "./live-tracker.ts";
import type { DirectAction } from "./types.ts";

export const DEFAULT_API_URL = "https://api.lusor.ai";
const DEFAULT_TIMEOUT_MS = 60_000;
const GET_MAX_RETRIES = 2;
const DEFAULT_RETRY_DELAY_MS = 300;
const MAX_RETRY_AFTER_MS = 5_000;
const SNAPSHOT_REF_RE = /^@?(?:s(0|[1-9][0-9]*):)?(e(?:0|[1-9][0-9]*))$/;

export class LusorApiError extends Error {
  readonly statusCode: number;
  readonly code?: string;
  readonly body: unknown;

  constructor(statusCode: number, body: unknown, secret?: string) {
    super(formatApiErrorBody(statusCode, body, secret));
    this.name = "LusorApiError";
    this.statusCode = statusCode;
    this.body = body;
    this.code = isRecord(body) && typeof body.error === "string" ? body.error : undefined;
  }
}

export interface CloudClientOptions {
  apiKey?: string;
  baseUrl?: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  retryDelayMs?: number;
}

export interface RequestOptions {
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface RawJsonResponse<T> {
  data: T;
  headers: Headers;
}

export interface CloudMe {
  workspaceId?: string | null;
  userId?: string | null;
}

export interface CloudWorkspace {
  workspaceId: string;
  name: string;
}

export interface CloudBillingPlan {
  plan: string;
  creditsRemaining: number;
}

export interface CloudDevice {
  id: string;
  name?: string | null;
  tier?: string | null;
  connected: boolean;
  platform?: string;
  androidVersion?: string | null;
  appVersion?: string | null;
  pairedAt: string;
}

export interface CloudScreenshotResult {
  readonly mime: "image/png" | "image/jpeg";
  readonly bytes: Uint8Array;
}

export interface CloudWatchStreamTicket {
  readonly ticket: string;
  readonly wsUrl: string;
  readonly workspaceId: string;
  readonly watchOnly: true;
  readonly expiresAt?: number;
  readonly expiresIn?: number;
}

export function formatCloudControlError(
  error: unknown,
  secretsToRedact: readonly (string | null | undefined)[] = [],
): string {
  const redact = (text: string): string => {
    let clean = text;
    for (const secret of secretsToRedact) {
      if (secret) clean = sanitizeSecret(clean, secret);
    }
    clean = clean.replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]");
    clean = clean.replace(/lus_[A-Za-z0-9_-]+/g, "[REDACTED]");
    return clean.trim();
  };

  if (error instanceof LusorApiError) {
    if (error.code === "credits_exhausted") {
      return "Out of Lusor Cloud phone credits. Add credits, turn on overages, or upgrade your plan at https://app.lusor.ai.";
    }
    if (error.statusCode === 402) {
      return "Lusor Cloud phone credits are required for this action. Check your credits and plan at https://app.lusor.ai.";
    }
    if (error.statusCode === 409) {
      if (error.code === "device_paused") {
        return "This Cloud phone is paused. Resume it in Lusor Dashboard before opening live view.";
      }
      if (error.code === "device_deleting") {
        return "This Cloud phone is being deleted and is unavailable.";
      }
      if (error.code === "reset_in_progress") {
        return "This Cloud phone is being wiped. Wait for the reset to finish.";
      }
      if (error.code === "device_busy") {
        return "This Cloud phone is busy with another task.";
      }
      const rawMessage =
        isRecord(error.body) && typeof error.body.message === "string" ? redact(error.body.message) : "";
      return rawMessage.length > 0
        ? rawMessage
        : "This Cloud phone is currently paused or unavailable. Check its status in Lusor Dashboard.";
    }
    if (error.statusCode === 401) {
      return "The Lusor API key was refused. Check your API key in Settings -> Lusor.";
    }
    if (error.statusCode === 403) {
      if (error.code === "live_view_not_available_for_api_keys") {
        return "Live view is not available for this API key on this phone.";
      }
    }
    if (error.statusCode === 503 && error.code === "stream_ticket_unavailable") {
      return "Cloud live streaming is temporarily unavailable on the server. Try Refresh screen instead.";
    }
    const clean = redact(error.message);
    return clean.length > 0 ? clean : `Lusor API request failed with HTTP ${error.statusCode}.`;
  }

  const detail = redact(error instanceof Error ? error.message : String(error));
  return detail.length > 0 ? detail : "Lusor Cloud action failed unexpectedly.";
}

export interface CloudDeviceOccupancy {
  active: {
    sessionId: string;
    startedAt?: string | null;
    agentName?: string | null;
    source?: { label?: string | null; kind?: string | null };
  } | null;
  queue: {
    sessionId: string;
    agentName: string;
    queuedAt: string;
  }[];
}

export interface CloudCatalogApp {
  package: string;
  display_name: string;
  developer?: string | null;
  category?: string | null;
  versionName?: string | null;
}

export interface CloudAppInstall {
  package: string;
  status: string;
  error_class?: string | null;
  updated_at: string;
}

export interface CloudStartedTask {
  id: string;
  liveViewUrl?: string;
  deviceId?: string;
  device_id?: string;
}

export interface CloudSessionEvent {
  type?: string;
  data?: Record<string, unknown>;
}

export interface CloudStopSessionResult {
  status: string;
  reason?: string;
}

export interface CloudAnswerHitlResult {
  idempotent: boolean;
}

export interface CloudInteractStatus {
  status: string;
  output: string | null;
  data?: {
    markdown?: string;
    screenshot?: string;
    screenshots?: string[];
    json?: unknown;
  };
  deviceId?: string;
  device_id?: string;
  recordingUrl?: string;
  liveViewUrl?: string;
  error: string | null;
  creditsUsed?: number;
}

export interface CloudInteractStopped {
  id: string;
  status: string;
  sessionDurationMs: number;
  creditsBilled?: number;
}

export interface CloudAgentStatus {
  status: string;
  data?: unknown;
  error: string | null;
  stopReason?: string;
  creditsUsed?: number;
  liveViewUrl?: string;
  recordingUrl?: string;
}

export interface CloudScrapeStatus {
  status: string;
  markdown?: string;
  json?: unknown;
  screenshot?: string;
  screenshots?: string[];
  deviceId?: string;
  device_id?: string;
  liveViewUrl?: string;
  error: string | null;
  metadata?: {
    scrapeId?: string;
    deviceId?: string;
    device_id?: string;
    url?: string;
    title?: string;
    screensRead?: number;
    reachedEnd?: boolean;
    unverified?: string[];
    creditsUsed?: number;
  };
}

export interface CloudCrawlStatus {
  id?: string;
  status: string;
  completed: number;
  total: number;
  creditsUsed: number;
  liveViewUrl?: string;
  error: string | null;
  stoppedAt?: { url: string; handle?: string };
  data: {
    markdown?: string;
    warning?: string;
    metadata: {
      url: string;
      title?: string;
      depth: number;
      screensRead: number;
      reachedEnd: boolean;
      handle?: string;
    };
  }[];
}

export interface CloudMapResult {
  links: { url: string; title?: string }[];
  coverage: { recorded: number; base: number };
  message?: string;
}

export interface CloudSearchStatus {
  status: string;
  error?: string | null;
  warning?: string;
  recordingUrl?: string;
  liveViewUrl?: string;
  videos?: {
    handle?: string | null;
    caption?: string | null;
    likes?: string | null;
    comments?: string | null;
    scenes?: string[];
    answer?: string | null;
  }[];
  metadata?: { creditsUsed?: number };
}

function normalizeBaseUrl(raw: string): string {
  return validateCloudBaseUrl(raw);
}

function parseJsonBody(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 408 || status >= 500;
}

function retryAfterMs(headers: Headers, fallbackMs: number): number {
  const raw = headers.get("retry-after");
  if (!raw) return fallbackMs;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
  }
  const dateMs = Date.parse(raw) - Date.now();
  if (Number.isFinite(dateMs) && dateMs >= 0) {
    return Math.min(dateMs, MAX_RETRY_AFTER_MS);
  }
  return fallbackMs;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason ?? new Error("Request aborted."));
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve();
    };
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error("Request aborted."));
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function unwrapData<T>(payload: unknown, label: string): T {
  if (isRecord(payload) && "data" in payload) {
    return payload.data as T;
  }
  throw new Error(`${label} returned an unexpected response shape.`);
}

async function readBoundedBytes(response: Response, maxBytes: number): Promise<Uint8Array> {
  if (!response.body) {
    const buf = new Uint8Array(await response.arrayBuffer());
    if (buf.byteLength > maxBytes) {
      throw new Error("Screenshot exceeded the maximum frame size.");
    }
    return buf;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error("Screenshot exceeded the maximum frame size.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export function validateDirectActions(actions: readonly unknown[]): DirectAction[] {
  if (actions.length === 0) {
    throw new Error("direct requires at least one action.");
  }
  if (actions.length > 100) {
    throw new Error("direct accepts at most 100 actions per turn.");
  }
  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    if (!isRecord(action) || typeof action.type !== "string") {
      throw new Error(`direct[${i}] must be an object with a string type.`);
    }
    if (action.type === "tap") {
      validateTapAction(action, i);
    } else if (action.type === "fill") {
      validateFillAction(action, i);
    }
  }
  return actions as DirectAction[];
}

function validateRef(rawRef: unknown, seq: unknown, label: string): void {
  if (typeof rawRef !== "string" || !SNAPSHOT_REF_RE.test(rawRef.trim())) {
    throw new Error(`${label}: ref must look like "e0", "@e0", or "s1:e0".`);
  }
  const match = SNAPSHOT_REF_RE.exec(rawRef.trim());
  const inlineSeq = match?.[1] !== undefined ? Number(match[1]) : undefined;
  if (seq !== undefined) {
    if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 0) {
      throw new Error(`${label}: seq must be a non-negative integer.`);
    }
    if (inlineSeq !== undefined && inlineSeq !== seq) {
      throw new Error(`${label}: ref seq (${inlineSeq}) conflicts with seq (${seq}).`);
    }
  }
}

function validateZeroBasedIndex(value: unknown, label: string): void {
  if (value !== undefined && (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)) {
    throw new Error(`${label}: index must be a 0-based non-negative integer.`);
  }
}

function validateTapAction(action: Record<string, unknown>, i: number): void {
  const label = `direct[${i}] (tap)`;
  const hasRef = action.ref !== undefined;
  const hasSeq = action.seq !== undefined;
  const hasX = action.x !== undefined;
  const hasY = action.y !== undefined;
  const hasCoords = hasX || hasY;
  const hasDescribe = action.describe !== undefined;
  const hasIndex = action.index !== undefined;
  const selectorKeys = (["text", "desc", "res"] as const).filter((key) => action[key] !== undefined);
  const hasSelector = selectorKeys.length > 0;

  if (hasIndex && !hasSelector) {
    throw new Error(
      `${label}: bare index targeting is not supported. Use a generational ref ({ ref: "e0", seq }), a 0-based declarative selector ({ text|desc|res, index? }), { describe }, or { x, y }.`,
    );
  }
  if (hasSeq && !hasRef) {
    throw new Error(`${label}: seq requires ref.`);
  }
  const modeCount = [hasRef, hasSelector, hasDescribe, hasCoords].filter(Boolean).length;
  if (modeCount !== 1) {
    throw new Error(
      `${label}: pass exactly one targeting mode: { ref, seq? }, { text|desc|res, index? }, { describe }, or { x, y }.`,
    );
  }
  if (hasRef) {
    validateRef(action.ref, action.seq, label);
    return;
  }
  if (hasSelector) {
    if (selectorKeys.length !== 1) {
      throw new Error(`${label}: pass only one of text, desc, or res.`);
    }
    const key = selectorKeys[0]!;
    if (typeof action[key] !== "string" || action[key].trim().length === 0) {
      throw new Error(`${label}: ${key} must be a non-empty string.`);
    }
    validateZeroBasedIndex(action.index, label);
    return;
  }
  if (hasDescribe) {
    if (typeof action.describe !== "string" || action.describe.trim().length === 0) {
      throw new Error(`${label}: describe must be a non-empty string.`);
    }
    return;
  }
  if (typeof action.x !== "number" || !Number.isFinite(action.x) || action.x < 0 || typeof action.y !== "number" || !Number.isFinite(action.y) || action.y < 0) {
    throw new Error(`${label}: x and y must both be non-negative finite numbers.`);
  }
}

function validateFillAction(action: Record<string, unknown>, i: number): void {
  const label = `direct[${i}] (fill)`;
  if (typeof action.text !== "string" || action.text.length === 0) {
    throw new Error(`${label}: text must be a non-empty string.`);
  }
  const hasRef = action.ref !== undefined;
  const hasSeq = action.seq !== undefined;
  const hasSelector = action.selector !== undefined;
  if (hasSeq && !hasRef) {
    throw new Error(`${label}: seq requires ref.`);
  }
  if (hasRef === hasSelector) {
    throw new Error(`${label}: pass either ref or selector, not both.`);
  }
  if (hasRef) {
    validateRef(action.ref, action.seq, label);
    return;
  }
  if (!isRecord(action.selector)) {
    throw new Error(`${label}: selector must be an object with text, desc, res, or describe.`);
  }
  const selectorKeys = (["text", "desc", "res", "describe"] as const).filter((key) => action.selector !== undefined && isRecord(action.selector) && action.selector[key] !== undefined);
  if (selectorKeys.length !== 1) {
    throw new Error(`${label}: selector takes exactly one of text, desc, res, or describe.`);
  }
  const key = selectorKeys[0]!;
  const value = action.selector[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${label}: selector.${key} must be a non-empty string.`);
  }
  if (key === "describe" && action.selector.index !== undefined) {
    throw new Error(`${label}: selector.index cannot be combined with describe.`);
  }
  validateZeroBasedIndex(action.selector.index, `${label} selector`);
}

function assertCloudControlVerbResult(raw: unknown, actionLabel: string, apiKey: string): void {
  const redact = (text: string): string =>
    sanitizeSecret(text, apiKey)
      .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]")
      .replace(/lus_[A-Za-z0-9_-]+/g, "[REDACTED]")
      .trim();

  const body = isRecord(raw) && isRecord(raw.data) ? raw.data : raw;
  if (!isRecord(body)) {
    throw new LusorApiError(
      200,
      {
        error: "device_action_failed",
        message: `Cloud phone ${actionLabel} returned an unexpected response.`,
      },
      apiKey,
    );
  }
  const explicitError = typeof body.error === "string" && body.error.trim().length > 0 ? body.error.trim() : null;
  if (body.ok === true && explicitError === null) {
    return;
  }
  const rawMessage =
    typeof body.message === "string" && body.message.trim().length > 0
      ? body.message.trim()
      : typeof body.status === "string" && body.status.trim().length > 0 && body.status.trim().toLowerCase() !== "ok"
        ? `Cloud phone ${actionLabel} failed (${body.status.trim()}).`
        : typeof body.exit_code === "number" && Number.isFinite(body.exit_code) && body.exit_code !== 0
          ? `Cloud phone ${actionLabel} failed (exit code ${body.exit_code}).`
          : `Cloud phone ${actionLabel} failed.`;
  const cleanCode = explicitError !== null ? redact(explicitError) || "device_action_failed" : "device_action_failed";
  const cleanMessage = redact(rawMessage) || `Cloud phone ${actionLabel} failed.`;
  throw new LusorApiError(
    200,
    {
      error: cleanCode,
      message: cleanMessage,
    },
    apiKey,
  );
}

export class LusorCloudClient {
  readonly #apiKey: string;
  readonly #baseUrl: string;
  readonly #fetchFn: typeof fetch;
  readonly #timeoutMs: number;
  readonly #retryDelayMs: number;

  constructor(options: CloudClientOptions = {}) {
    const key = (options.apiKey ?? process.env.LUSOR_API_KEY)?.trim();
    if (!key) {
      throw new Error(
        'LUSOR_API_KEY is not set. Add your API key in Pi Roam Settings -> Lusor Phone Use (create one at https://app.lusor.ai under workspace API keys), or export LUSOR_API_KEY="your_api_key" in your login shell.',
      );
    }
    if (/[\r\n\0]/.test(key)) {
      throw new Error("LUSOR_API_KEY must not contain line breaks or control characters.");
    }
    this.#apiKey = key;
    this.#baseUrl = normalizeBaseUrl(options.baseUrl?.trim() || process.env.LUSOR_API_URL?.trim() || DEFAULT_API_URL);
    this.#fetchFn = options.fetchFn ?? fetch;
    this.#timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.#retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  }

  toJSON(): { baseUrl: string } {
    return { baseUrl: this.#baseUrl };
  }

  sanitize(text: string): string {
    return sanitizeSecret(text, this.#apiKey);
  }

  async requestRaw<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, options: RequestOptions = {}): Promise<RawJsonResponse<T>> {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    const url = `${this.#baseUrl}${normalizedPath}`;
    // INVARIANT: Retry GET reads only; never retry POST, PUT, PATCH, or DELETE writes.
    const maxAttempts = method === "GET" ? 1 + GET_MAX_RETRIES : 1;
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const timeoutSignal = AbortSignal.timeout(options.timeoutMs ?? this.#timeoutMs);
      const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;
      const headers: Record<string, string> = {
        "X-Api-Key": this.#apiKey,
        ...(options.body === undefined ? {} : { "content-type": "application/json" }),
        ...options.headers,
      };
      try {
        const response = await this.#fetchFn(url, {
          method,
          headers,
          ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
          redirect: "manual",
          signal,
        });
        if (response.redirected || response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
          await response.body?.cancel().catch(() => {});
          throw new LusorApiError(
            response.status || 302,
            {
              error: "redirect_not_allowed",
              message: "Refused HTTP redirect to protect API credentials. Check LUSOR_API_URL.",
            },
            this.#apiKey,
          );
        }
        const text = await response.text();
        const parsed = parseJsonBody(text);
        if (response.ok) {
          return { data: parsed as T, headers: response.headers };
        }
        if (attempt < maxAttempts && isRetryableStatus(response.status)) {
          const delay = retryAfterMs(response.headers, this.#retryDelayMs * attempt);
          await sleep(delay, options.signal);
          continue;
        }
        throw new LusorApiError(response.status, parsed, this.#apiKey);
      } catch (error) {
        if (error instanceof LusorApiError) throw error;
        if (options.signal?.aborted) {
          throw new Error("The Lusor request was aborted.");
        }
        lastError = error;
        if (attempt < maxAttempts) {
          await sleep(this.#retryDelayMs * attempt, options.signal);
          continue;
        }
      }
    }

    const detail = lastError instanceof Error ? lastError.message : String(lastError);
    throw new Error(this.sanitize(`Lusor API request failed (${method} ${normalizedPath}): ${detail}`));
  }

  async request<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, options: RequestOptions = {}): Promise<T> {
    return (await this.requestRaw<T>(method, path, options)).data;
  }

  async getMe(signal?: AbortSignal): Promise<CloudMe> {
    return unwrapData<CloudMe>(await this.request("GET", "/v1/me", { signal }), "GET /v1/me");
  }

  async getWorkspace(workspaceId: string, signal?: AbortSignal): Promise<CloudWorkspace> {
    return unwrapData<CloudWorkspace>(
      await this.request("GET", `/v1/workspaces/${encodeURIComponent(workspaceId)}`, { signal }),
      "GET /v1/workspaces/{id}",
    );
  }

  async getBillingPlan(signal?: AbortSignal): Promise<CloudBillingPlan> {
    return unwrapData<CloudBillingPlan>(await this.request("GET", "/v1/billing/plan", { signal }), "GET /v1/billing/plan");
  }

  async listDevices(signal?: AbortSignal): Promise<CloudDevice[]> {
    return unwrapData<CloudDevice[]>(await this.request("GET", "/v1/devices", { signal }), "GET /v1/devices");
  }

  async getDeviceScreenshot(
    deviceId: string,
    workspaceId?: string | null,
    signal?: AbortSignal,
    maxBytes: number = MAX_LIVE_FRAME_BYTES,
    maxRetries: number = GET_MAX_RETRIES,
  ): Promise<CloudScreenshotResult> {
    const cap = Math.min(MAX_LIVE_FRAME_BYTES, Math.max(1, maxBytes));
    const trimmedWs = workspaceId?.trim();
    const normalizedPath =
      trimmedWs && trimmedWs.length > 0
        ? `/v1/workspaces/${encodeURIComponent(trimmedWs)}/devices/${encodeURIComponent(deviceId)}/screenshot`
        : `/v1/devices/${encodeURIComponent(deviceId)}/screenshot`;
    const url = `${this.#baseUrl}${normalizedPath}`;
    const safeRetries = Number.isFinite(maxRetries) ? Math.max(0, Math.floor(maxRetries)) : 0;
    const maxAttempts = 1 + safeRetries;
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (signal?.aborted) {
        throw new Error("The Lusor request was aborted.");
      }
      const timeoutSignal = AbortSignal.timeout(this.#timeoutMs);
      const combined = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
      try {
        const response = await this.#fetchFn(url, {
          method: "GET",
          headers: { "X-Api-Key": this.#apiKey, accept: "image/png, image/jpeg" },
          redirect: "manual",
          signal: combined,
        });
        if (response.redirected || response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
          await response.body?.cancel().catch(() => {});
          throw new LusorApiError(
            response.status || 302,
            {
              error: "redirect_not_allowed",
              message: "Refused HTTP redirect to protect API credentials. Check LUSOR_API_URL.",
            },
            this.#apiKey,
          );
        }
        if (!response.ok) {
          const text = await response.text();
          const parsed = parseJsonBody(text);
          if (attempt < maxAttempts && isRetryableStatus(response.status)) {
            const delay = retryAfterMs(response.headers, this.#retryDelayMs * attempt);
            await sleep(delay, signal);
            continue;
          }
          throw new LusorApiError(response.status, parsed, this.#apiKey);
        }
        const rawContentType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
        if (rawContentType !== "image/png" && rawContentType !== "image/jpeg") {
          await response.body?.cancel().catch(() => {});
          throw new Error(`Screenshot returned unsupported content-type "${rawContentType || "unknown"}".`);
        }
        const contentLength = Number(response.headers.get("content-length") ?? 0);
        if (Number.isFinite(contentLength) && contentLength > cap) {
          await response.body?.cancel().catch(() => {});
          throw new Error("Screenshot exceeded the maximum frame size.");
        }
        const bytes = await readBoundedBytes(response, cap);
        if (bytes.byteLength === 0) {
          throw new Error("Screenshot returned an empty image.");
        }
        const isPng =
          bytes.byteLength >= 8 &&
          bytes[0] === 0x89 &&
          bytes[1] === 0x50 &&
          bytes[2] === 0x4e &&
          bytes[3] === 0x47 &&
          bytes[4] === 0x0d &&
          bytes[5] === 0x0a &&
          bytes[6] === 0x1a &&
          bytes[7] === 0x0a;
        const isJpeg = bytes.byteLength >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8;
        if (!isPng && !isJpeg) {
          throw new Error("Screenshot response did not contain valid PNG or JPEG image bytes.");
        }
        return { mime: isPng ? "image/png" : "image/jpeg", bytes };
      } catch (error) {
        if (error instanceof LusorApiError) throw error;
        if (signal?.aborted) {
          throw new Error("The Lusor request was aborted.");
        }
        if (
          error instanceof Error &&
          (error.message.includes("unsupported content-type") ||
            error.message.includes("maximum frame size") ||
            error.message.includes("empty image") ||
            error.message.includes("valid PNG or JPEG"))
        ) {
          throw error;
        }
        lastError = error;
        if (attempt < maxAttempts) {
          await sleep(this.#retryDelayMs * attempt, signal);
          continue;
        }
      }
    }

    const detail = lastError instanceof Error ? lastError.message : String(lastError);
    throw new Error(this.sanitize(`Lusor API request failed (GET ${normalizedPath}): ${detail}`));
  }

  async mintCloudWatchStreamTicket(
    deviceId: string,
    viewerId: string,
    signal?: AbortSignal,
  ): Promise<CloudWatchStreamTicket> {
    const trimmedDeviceId = deviceId.trim();
    const trimmedViewerId = viewerId.trim();
    if (trimmedDeviceId.length === 0) {
      throw new Error("Cloud phone id is required to mint a stream ticket.");
    }
    if (trimmedViewerId.length === 0) {
      throw new Error("Viewer id is required to mint a stream ticket.");
    }
    const raw = await this.request<unknown>(
      "POST",
      `/v1/devices/${encodeURIComponent(trimmedDeviceId)}/stream/ticket`,
      {
        body: { viewer_id: trimmedViewerId },
        signal,
      },
    );
    const data = unwrapData<unknown>(raw, "POST /v1/devices/{id}/stream/ticket");
    if (!isRecord(data)) {
      throw new Error("Lusor Cloud stream ticket returned an unexpected payload.");
    }
    if (data.watchOnly !== true) {
      throw new Error("Watch-only live streaming is not available for this phone.");
    }
    const ticket = typeof data.ticket === "string" ? data.ticket.trim() : "";
    const wsUrl = typeof data.wsUrl === "string" ? data.wsUrl.trim() : "";
    const workspaceId = typeof data.workspaceId === "string" ? data.workspaceId.trim() : "";
    if (!ticket || !wsUrl || !workspaceId) {
      throw new Error("Lusor Cloud stream ticket returned an incomplete payload.");
    }
    const expiresAt =
      typeof data.expiresAt === "number" && Number.isFinite(data.expiresAt) ? data.expiresAt : undefined;
    const expiresIn =
      typeof data.expiresIn === "number" && Number.isFinite(data.expiresIn) ? data.expiresIn : undefined;
    return {
      ticket,
      wsUrl,
      workspaceId,
      watchOnly: true,
      ...(expiresAt !== undefined ? { expiresAt } : {}),
      ...(expiresIn !== undefined ? { expiresIn } : {}),
    };
  }

  async tapCloudDevice(
    workspaceId: string,
    deviceId: string,
    x: number,
    y: number,
    signal?: AbortSignal,
  ): Promise<void> {
    const trimmedWorkspaceId = workspaceId.trim();
    const trimmedDeviceId = deviceId.trim();
    if (trimmedWorkspaceId.length === 0 || trimmedDeviceId.length === 0) {
      throw new Error("Workspace id and Cloud phone id are required to send a tap.");
    }
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0) {
      throw new Error("Tap coordinates must be non-negative finite numbers.");
    }
    const raw = await this.request<unknown>(
      "POST",
      `/v1/workspaces/${encodeURIComponent(trimmedWorkspaceId)}/devices/${encodeURIComponent(trimmedDeviceId)}/tap`,
      {
        body: { x: Math.round(x) + 0, y: Math.round(y) + 0 },
        signal,
      },
    );
    assertCloudControlVerbResult(raw, "tap", this.#apiKey);
  }

  async pressCloudDeviceKey(
    workspaceId: string,
    deviceId: string,
    key: "back" | "home",
    signal?: AbortSignal,
  ): Promise<void> {
    const trimmedWorkspaceId = workspaceId.trim();
    const trimmedDeviceId = deviceId.trim();
    if (trimmedWorkspaceId.length === 0 || trimmedDeviceId.length === 0) {
      throw new Error("Workspace id and Cloud phone id are required to send a navigation key.");
    }
    const routeSegment = key === "back" ? "back" : key === "home" ? "home" : null;
    if (routeSegment === null) {
      throw new Error("Unsupported Cloud phone navigation key.");
    }
    const raw = await this.request<unknown>(
      "POST",
      `/v1/workspaces/${encodeURIComponent(trimmedWorkspaceId)}/devices/${encodeURIComponent(trimmedDeviceId)}/${routeSegment}`,
      {
        body: {},
        signal,
      },
    );
    assertCloudControlVerbResult(raw, key === "back" ? "Back" : "Home", this.#apiKey);
  }

  async getDeviceOccupancy(workspaceId: string, deviceId: string, signal?: AbortSignal): Promise<CloudDeviceOccupancy> {
    return unwrapData<CloudDeviceOccupancy>(
      await this.request(
        "GET",
        `/v1/workspaces/${encodeURIComponent(workspaceId)}/devices/${encodeURIComponent(deviceId)}/occupancy`,
        { signal },
      ),
      "GET /v1/workspaces/{id}/devices/{id}/occupancy",
    );
  }

  async listCatalogApps(signal?: AbortSignal): Promise<CloudCatalogApp[]> {
    return unwrapData<CloudCatalogApp[]>(await this.request("GET", "/v1/catalog/apps", { signal }), "GET /v1/catalog/apps");
  }

  async listDeviceInstalls(workspaceId: string, deviceId: string, signal?: AbortSignal): Promise<CloudAppInstall[]> {
    return unwrapData<CloudAppInstall[]>(
      await this.request(
        "GET",
        `/v1/workspaces/${encodeURIComponent(workspaceId)}/devices/${encodeURIComponent(deviceId)}/installs`,
        { signal },
      ),
      "GET /v1/workspaces/{id}/devices/{id}/installs",
    );
  }

  async installCatalogApp(
    workspaceId: string,
    deviceId: string,
    pkg: string,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<CloudAppInstall> {
    return unwrapData<CloudAppInstall>(
      await this.request(
        "POST",
        `/v1/workspaces/${encodeURIComponent(workspaceId)}/devices/${encodeURIComponent(deviceId)}/installs`,
        {
          headers: { "Idempotency-Key": idempotencyKey },
          body: { package: pkg },
          signal,
        },
      ),
      "POST /v1/workspaces/{id}/devices/{id}/installs",
    );
  }

  mapApp(body: Record<string, unknown>, signal?: AbortSignal): Promise<CloudMapResult> {
    return this.request<CloudMapResult>("POST", "/v1/map", { body, signal });
  }

  startScrape(body: Record<string, unknown>, signal?: AbortSignal): Promise<CloudStartedTask> {
    return this.request<CloudStartedTask>("POST", "/v1/scrape", { body, signal });
  }

  getScrapeStatus(id: string, signal?: AbortSignal): Promise<CloudScrapeStatus> {
    return this.request<CloudScrapeStatus>("GET", `/v1/scrape/${encodeURIComponent(id)}`, { signal });
  }

  startCrawl(body: Record<string, unknown>, signal?: AbortSignal): Promise<CloudStartedTask> {
    return this.request<CloudStartedTask>("POST", "/v1/crawl", { body, signal });
  }

  getCrawlStatus(id: string, signal?: AbortSignal): Promise<CloudCrawlStatus> {
    return this.request<CloudCrawlStatus>("GET", `/v1/crawl/${encodeURIComponent(id)}`, { signal });
  }

  startSearch(body: Record<string, unknown>, signal?: AbortSignal): Promise<CloudStartedTask> {
    return this.request<CloudStartedTask>("POST", "/v1/search", { body, signal });
  }

  getSearchStatus(id: string, signal?: AbortSignal): Promise<CloudSearchStatus> {
    return this.request<CloudSearchStatus>("GET", `/v1/search/${encodeURIComponent(id)}`, { signal });
  }

  startAgent(body: Record<string, unknown>, signal?: AbortSignal): Promise<CloudStartedTask> {
    return this.request<CloudStartedTask>("POST", "/v1/agent", { body, signal });
  }

  getAgentStatus(id: string, signal?: AbortSignal): Promise<CloudAgentStatus> {
    return this.request<CloudAgentStatus>("GET", `/v1/agent/${encodeURIComponent(id)}`, { signal });
  }

  async getSessionEvents(id: string, signal?: AbortSignal): Promise<CloudSessionEvent[]> {
    return unwrapData<CloudSessionEvent[]>(
      await this.request("GET", `/v1/sessions/${encodeURIComponent(id)}/events`, { signal }),
      "GET /v1/sessions/{id}/events",
    );
  }

  stopSession(id: string, signal?: AbortSignal): Promise<CloudStopSessionResult> {
    return this.request<CloudStopSessionResult>("POST", `/v1/sessions/${encodeURIComponent(id)}/stop`, {
      body: {},
      signal,
    });
  }

  async answerSessionHitl(
    id: string,
    correlationId: string,
    response: string,
    signal?: AbortSignal,
  ): Promise<CloudAnswerHitlResult> {
    return unwrapData<CloudAnswerHitlResult>(
      await this.request("POST", `/v1/sessions/${encodeURIComponent(id)}/hitl`, {
        body: { correlation_id: correlationId, response },
        signal,
      }),
      "POST /v1/sessions/{id}/hitl",
    );
  }

  startInteract(body: Record<string, unknown>, signal?: AbortSignal): Promise<CloudStartedTask> {
    return this.request<CloudStartedTask>("POST", "/v1/interact", { body, signal });
  }

  continueInteract(id: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<CloudStartedTask> {
    return this.request<CloudStartedTask>("POST", `/v1/interact/${encodeURIComponent(id)}`, { body, signal });
  }

  async getInteractStatus(id: string, signal?: AbortSignal): Promise<{ body: CloudInteractStatus; directOutput: boolean }> {
    const { data, headers } = await this.requestRaw<CloudInteractStatus>("GET", `/v1/interact/${encodeURIComponent(id)}`, {
      signal,
    });
    const outputKind = headers.get("x-lusor-interact-output-kind")?.trim().toLowerCase();
    return { body: data, directOutput: outputKind === "direct" };
  }

  stopInteract(id: string, signal?: AbortSignal): Promise<CloudInteractStopped> {
    return this.request<CloudInteractStopped>("POST", `/v1/interact/${encodeURIComponent(id)}/stop`, { signal });
  }
}
