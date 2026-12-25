import { randomUUID } from "node:crypto";
import {
  LIMITS,
  clip,
  creditsLine,
  filterPictureLinks,
  findStaleRef,
  formatInteractOutput,
  formatJson,
  isPicture,
  isRecord,
  joinLines,
  stripInlinePictures,
  toJsonValue,
} from "./format.ts";
import { cloudOnly, formatLocalRefusal, isLocal, runLusor, targetArgs, type LocalRunner } from "./local.ts";
import { decodeInlineScreenshot } from "./live-stream.ts";
import {
  MAX_LIVE_FRAME_BYTES,
  type SessionLiveTask,
  type SessionLiveTaskKind,
  type SessionLiveTaskPatch,
  type TrackedLiveScreenshotInput,
} from "./live-tracker.ts";
import {
  LusorCloudClient,
  validateDirectActions,
  type CloudAgentStatus,
  type CloudAppInstall,
  type CloudCrawlStatus,
  type CloudDevice,
  type CloudDeviceOccupancy,
  type CloudInteractStatus,
  type CloudScrapeStatus,
  type CloudSearchStatus,
  type CloudStartedTask,
} from "./lusor-client.ts";
import type {
  AccountAction,
  AccountAnswer,
  AccountInput,
  AgentAnswer,
  AgentInput,
  CrawlAnswer,
  CrawlInput,
  DevicesAnswer,
  DevicesInput,
  InteractAnswer,
  InteractInput,
  MapAnswer,
  MapInput,
  Mode,
  PhoneInfo,
  ScrapeAnswer,
  ScrapeInput,
  SearchAnswer,
  SearchInput,
} from "./types.ts";

const APP_URL = "https://app.lusor.ai/?utm_source=pi-roam&utm_medium=plugin&utm_campaign=pi-roam";
const PHONES_DASHBOARD_URL = "https://app.lusor.ai/devices";
const DEFAULT_WAIT_SECONDS = 60;
const MAX_WAIT_SECONDS = 600;
const DEFAULT_INTERACT_POLL_MS = [250, 500, 1_000, 2_000] as const;
const DEFAULT_TASK_POLL_MS = [500, 1_000, 2_000, 3_000] as const;
const DEFAULT_CRAWL_POLL_MS = 5_000;
const LOCAL_CRAWLS_KEPT = 5;
const SECRET_QUESTIONS = new Set(["credential", "2fa"]);

const ANDROID_RECOVERY_STEPS = {
  unauthorized:
    "Unlock the Android phone and accept the debugging authorization prompt on screen, then run devices again.",
  offline:
    "Reconnect the Android phone over Wi-Fi (Wireless Debugging / adb connect) or USB, or restart the emulator, then run devices again.",
} as const;

const CONNECT_STEPS = {
  android: {
    link: "https://lusor.ai/android",
    guide: "https://docs.lusor.ai/help/connect-your-android",
    needs: [
      "An Android phone on Android 12 or later",
      "A computer signed in to the Lusor app to approve the phone's code",
      "A free phone slot on the plan",
    ],
    steps: [
      `On the computer, open the Lusor app (${APP_URL}), go to Phones, choose Add phone, then Personal Android, and keep that window open.`,
      "On the phone, open lusor.ai/android in the browser, install the download (allow installing from this source), and open the Lusor app.",
      "Tap Sign in on the phone. Enter the eight-character code on the computer under Add phone and choose Confirm.",
      "On the phone, pick the workspace and tap Add phone.",
      "Follow the phone prompts: turn on Lusor agent in Accessibility, let Lusor run in the background, and allow it over other apps.",
    ],
  },
  iphone: {
    link: "https://docs.lusor.ai/help/install-the-mac-app",
    guide: "https://docs.lusor.ai/help/connect-your-iphone",
    needs: [
      "A Mac with Apple silicon and full Xcode from the Mac App Store signed in with an Apple ID",
      "An iPhone on iOS 16 or later and a data-capable USB cable for initial pairing",
      "A free phone slot on the plan",
    ],
    steps: [
      "Install and open the Lusor Mac app, sign in, pick the workspace, and choose Pair my iPhone.",
      "Plug in the unlocked iPhone and tap Trust on it.",
      "Turn on Developer Mode on the iPhone (Settings, Privacy & Security, Developer Mode), restart, and confirm.",
      "Back on the Mac, choose the signing method and Build and Install, and keep the iPhone unlocked until it shows online.",
    ],
  },
} as const;

interface LocalPhoneEntry {
  serial: string;
  state: string;
  platform?: string;
  model?: string;
  iosVersion?: string;
  udid?: string;
  wdaUrl?: string;
}

type SourceOutcome<T> =
  | { readonly kind: "skipped" }
  | { readonly kind: "ok"; readonly items: T[] }
  | { readonly kind: "error"; readonly error: string };

export interface ResolvedRuntimeEnv {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly hasCloudApiKey: boolean;
  readonly withCloudClient?: <T>(fn: (client: LusorCloudClient) => Promise<T>) => Promise<T>;
}

export interface LusorCallOptions {
  readonly signal?: AbortSignal;
  readonly runtime?: ResolvedRuntimeEnv;
  readonly onTaskUpdate?: (patch: SessionLiveTaskPatch) => void;
  readonly onScreenshot?: (shot: TrackedLiveScreenshotInput) => void;
  readonly getTrackedTask?: () => SessionLiveTask | null;
}

export type LusorCallInput = AbortSignal | LusorCallOptions;

export interface LusorServiceOptions {
  env?: Readonly<Record<string, string | undefined>>;
  resolveEnv?: () => Readonly<Record<string, string | undefined>>;
  createClient?: (env?: Readonly<Record<string, string | undefined>>) => LusorCloudClient;
  runLocal?: LocalRunner;
  pollIntervalMs?: number;
  crawlPollIntervalMs?: number;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export interface LusorServiceHandlers {
  devices(input: DevicesInput, call?: LusorCallInput): Promise<DevicesAnswer>;
  interact(input: InteractInput, call?: LusorCallInput): Promise<InteractAnswer>;
  agent(input: AgentInput, call?: LusorCallInput): Promise<AgentAnswer>;
  scrape(input: ScrapeInput, call?: LusorCallInput): Promise<ScrapeAnswer>;
  crawl(input: CrawlInput, call?: LusorCallInput): Promise<CrawlAnswer>;
  map(input: MapInput, call?: LusorCallInput): Promise<MapAnswer>;
  search(input: SearchInput, call?: LusorCallInput): Promise<SearchAnswer>;
  account(input: AccountInput, call?: LusorCallInput): Promise<AccountAnswer>;
}

function defined<T extends Record<string, unknown>>(fields: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) (out as Record<string, unknown>)[key] = value;
  }
  return out;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function optionalBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function optionalStrings(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value.filter((item): item is string => typeof item === "string");
  return items.length === value.length ? items : undefined;
}

export function parseLocalPhones(body: unknown): LocalPhoneEntry[] {
  if (!Array.isArray(body)) {
    const actual = body === null ? "null" : typeof body;
    throw new Error(`lusor devices returned an invalid response format: expected a JSON array, got ${actual}.`);
  }
  const parsed: LocalPhoneEntry[] = [];
  for (const entry of body) {
    if (!isRecord(entry) || typeof entry.serial !== "string" || entry.serial.trim().length === 0 || typeof entry.state !== "string" || entry.state.trim().length === 0) {
      throw new Error("lusor devices returned an invalid device list: each entry must have non-empty string serial and state fields.");
    }
    parsed.push({
      serial: entry.serial,
      state: entry.state,
      platform: optionalString(entry.platform),
      model: optionalString(entry.model),
      iosVersion: optionalString(entry.iosVersion),
      udid: optionalString(entry.udid),
      wdaUrl: optionalString(entry.wdaUrl),
    });
  }
  return parsed;
}

function localPhoneState(phone: LocalPhoneEntry): string {
  const normalized = phone.state.trim().toLowerCase();
  return normalized === "device" ? "ready" : normalized;
}

function localPhoneNextStep(phone: LocalPhoneEntry): string | undefined {
  if ((phone.platform ?? "android") !== "android") return undefined;
  const state = localPhoneState(phone);
  if (state === "unauthorized") return ANDROID_RECOVERY_STEPS.unauthorized;
  if (state === "offline") return ANDROID_RECOVERY_STEPS.offline;
  return undefined;
}

function localPhoneData(phone: LocalPhoneEntry): PhoneInfo {
  const state = localPhoneState(phone);
  const nextStep = localPhoneNextStep(phone);
  return {
    id: phone.serial,
    mode: "local",
    connected: state === "ready",
    state,
    ...(nextStep ? { nextStep } : {}),
    platform: phone.platform ?? "android",
    ...(phone.model ? { model: phone.model } : {}),
    ...(phone.iosVersion ? { osVersion: phone.iosVersion } : {}),
    ...(phone.udid ? { udid: phone.udid } : {}),
    ...(phone.wdaUrl ? { wdaUrl: phone.wdaUrl } : {}),
  };
}

function localPhoneLine(phone: LocalPhoneEntry): string {
  const ios = phone.platform === "ios";
  const system = ios ? `iOS${phone.iosVersion ? ` ${phone.iosVersion}` : ""}` : "android";
  const state = localPhoneState(phone);
  return `${phone.model ?? (ios ? "iPhone" : "Android phone")} | id ${phone.serial} | ${system} | ${state} | on this computer`;
}

function cloudPhoneData(phone: CloudDevice): PhoneInfo {
  return {
    id: phone.id,
    mode: "cloud",
    connected: phone.connected,
    state: phone.connected ? "connected" : "offline",
    ...(phone.name ? { name: phone.name } : {}),
    ...(phone.platform ? { platform: phone.platform } : {}),
    ...(phone.tier ? { tier: phone.tier } : {}),
    ...(phone.androidVersion ? { osVersion: phone.androidVersion } : {}),
    ...(phone.appVersion ? { appVersion: phone.appVersion } : {}),
    pairedAt: phone.pairedAt,
  };
}

function cloudPhoneLine(phone: CloudDevice): string {
  const kind = phone.tier === "cloud_managed" ? "Lusor Phone" : phone.tier === "byod" ? "own phone" : undefined;
  const facts = [phone.platform, kind, phone.connected ? "connected" : "offline"].filter(Boolean);
  return `${phone.name ?? "(unnamed)"} | id ${phone.id} | ${facts.join(" | ")}`;
}

function localPhoneCountSummary(phones: readonly LocalPhoneEntry[]): string {
  const base = `${phones.length} on this computer`;
  if (phones.length === 0) return base;
  let ready = 0;
  let unauthorized = 0;
  let offline = 0;
  let other = 0;
  for (const phone of phones) {
    const state = localPhoneState(phone);
    if (state === "ready") ready++;
    else if (state === "unauthorized") unauthorized++;
    else if (state === "offline") offline++;
    else other++;
  }
  if (ready === phones.length) return base;
  const parts = [
    ready > 0 && `${ready} ready`,
    unauthorized > 0 && `${unauthorized} unauthorized`,
    offline > 0 && `${offline} offline`,
    other > 0 && `${other} other`,
  ].filter((part): part is string => typeof part === "string");
  return `${base} (${parts.join(", ")})`;
}

function formatUnavailableSource(label: string, error: string): string[] {
  const [first, ...rest] = error
    .trim()
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return [`${label}: unavailable.${first ? ` ${first}` : ""}`, ...rest.map((line) => `  ${line}`)];
}

function clampWaitSeconds(raw: number | undefined): number {
  if (raw === undefined) return DEFAULT_WAIT_SECONDS;
  if (!Number.isFinite(raw) || raw < 0 || raw > MAX_WAIT_SECONDS) {
    throw new Error(`wait_seconds must be between 0 and ${MAX_WAIT_SECONDS}.`);
  }
  return raw;
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", done, { once: true });
  });
}

function pollDelayMs(intervalMs: number | readonly number[], attempt: number): number {
  if (typeof intervalMs === "number") return intervalMs;
  const index = Math.min(attempt, intervalMs.length - 1);
  return intervalMs[index] ?? DEFAULT_TASK_POLL_MS[DEFAULT_TASK_POLL_MS.length - 1];
}

function nonEmptyDeviceId(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function extractResponseDeviceId(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  const direct = nonEmptyDeviceId(value.device_id) ?? nonEmptyDeviceId(value.deviceId);
  if (direct !== undefined) return direct;
  if (isRecord(value.metadata)) {
    return nonEmptyDeviceId(value.metadata.device_id) ?? nonEmptyDeviceId(value.metadata.deviceId);
  }
  return undefined;
}

function resolveConfirmedTaskDeviceId(args: {
  readonly isById: boolean;
  readonly taskId: string;
  readonly responseDeviceId?: string;
  readonly startedDeviceId?: string;
  readonly trackedTask?: SessionLiveTask | null;
  readonly sentDeviceId?: string;
}): string | undefined {
  const fromResponse = nonEmptyDeviceId(args.responseDeviceId) ?? nonEmptyDeviceId(args.startedDeviceId);
  if (fromResponse !== undefined) return fromResponse;
  if (args.isById) {
    if (args.trackedTask && args.trackedTask.taskId === args.taskId) {
      return nonEmptyDeviceId(args.trackedTask.deviceId);
    }
    return undefined;
  }
  return nonEmptyDeviceId(args.sentDeviceId);
}

async function pollTask<S>(options: {
  id: string | undefined;
  tool: string;
  label: string;
  taskKind?: SessionLiveTaskKind;
  deviceId?: string;
  onTaskUpdate?: (patch: SessionLiveTaskPatch) => void;
  extractLive?: (status: S) => { readonly status: string; readonly liveViewUrl?: string; readonly deviceId?: string };
  waitSeconds: number | undefined;
  intervalMs: number | readonly number[];
  signal?: AbortSignal;
  now: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  start: () => Promise<CloudStartedTask>;
  read: (taskId: string, signal: AbortSignal) => Promise<S>;
  running: (status: S) => boolean;
}): Promise<{ id: string; status: S | undefined; finished: boolean; liveViewUrl?: string; startedDeviceId?: string }> {
  let id = options.id;
  let initialLiveViewUrl: string | undefined;
  let startedDeviceId: string | undefined;
  const startedHere = id === undefined;

  if (id === undefined) {
    const started = await options.start();
    if (!started.id) throw new Error(`The ${options.label.toLowerCase()} started but no id came back. Do not start it again.`);
    id = started.id;
    initialLiveViewUrl = started.liveViewUrl;
    startedDeviceId = extractResponseDeviceId(started);
    if (options.taskKind) {
      options.onTaskUpdate?.({
        taskId: id,
        kind: options.taskKind,
        deviceId: startedDeviceId ?? options.deviceId,
        status: "processing",
        liveViewUrl: initialLiveViewUrl,
        finished: false,
      });
    }
  }

  const waitMs = clampWaitSeconds(options.waitSeconds) * 1000;
  const deadline = options.now() + waitMs;
  const sleep = options.sleep ?? pause;
  let last: S | undefined;
  let finished = false;
  let attempt = 0;

  try {
    for (;;) {
      const budget = deadline - options.now();
      if (budget <= 0) break;
      const budgetController = new AbortController();
      const timer = setTimeout(() => budgetController.abort(), Math.max(budget, 0));
      const readSignal = options.signal ? AbortSignal.any([options.signal, budgetController.signal]) : budgetController.signal;
      let current: S | undefined;
      try {
        current = await options.read(id, readSignal);
      } catch (error) {
        if (budgetController.signal.aborted && !options.signal?.aborted) {
          current = undefined;
        } else {
          throw error;
        }
      } finally {
        clearTimeout(timer);
      }
      if (current === undefined) break;
      last = current;
      const isRunning = options.running(current);
      if (options.taskKind && options.extractLive) {
        const extracted = options.extractLive(current);
        options.onTaskUpdate?.({
          taskId: id,
          kind: options.taskKind,
          deviceId: extracted.deviceId ?? startedDeviceId ?? options.deviceId,
          status: extracted.status,
          liveViewUrl: extracted.liveViewUrl ?? initialLiveViewUrl,
          finished: !isRunning,
        });
      }
      if (!isRunning) {
        finished = true;
        break;
      }
      const left = deadline - options.now();
      if (left <= 0 || options.signal?.aborted) break;
      const stepMs = pollDelayMs(options.intervalMs, attempt);
      attempt += 1;
      await sleep(Math.min(stepMs, left), options.signal);
      if (options.signal?.aborted) break;
    }
  } catch (error) {
    if (startedHere) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new Error(`${msg}\nThis call already reached task ${id}. Do not send it again: check it with ${options.tool} and id "${id}".`);
    }
    throw error;
  }

  return { id, status: last, finished, liveViewUrl: initialLiveViewUrl, startedDeviceId };
}

function capitalize(word: string): string {
  return word.length > 0 ? `${word[0]!.toUpperCase()}${word.slice(1)}` : word;
}

function need<T>(value: T | undefined, name: string, action: AccountAction): T {
  if (value === undefined || value === "") throw new Error(`Pass ${name} for ${action}.`);
  return value;
}

function installData(install: CloudAppInstall) {
  return {
    package: install.package,
    status: install.status,
    ...(install.error_class ? { error: install.error_class } : {}),
    updatedAt: install.updated_at,
  };
}

function installLine(install: CloudAppInstall): string {
  return `- ${install.package} | ${install.status}${install.error_class ? ` | error: ${install.error_class}` : ""} | updated ${install.updated_at}`;
}

function dashboardPhonesHandoff(action: "add_phone" | "remove_phone" | "wipe_phone"): AccountAnswer {
  return {
    summary: `Purchasing, removing, or wiping phones happens in the Lusor web app (${PHONES_DASHBOARD_URL}). Nothing was purchased, removed, or wiped.`,
    action,
    link: PHONES_DASHBOARD_URL,
    applied: false,
  };
}

function scrapeFormats(
  names: readonly ("markdown" | "json" | "screenshot")[] | undefined,
  schema: Record<string, unknown> | undefined,
): (string | { type: "json"; schema: Record<string, unknown> })[] {
  const wanted = new Set<string>(names?.length ? names : [schema ? "json" : "markdown"]);
  if (schema) wanted.add("json");
  if (wanted.has("json") && !schema) {
    throw new Error("The json format needs a schema: pass schema with the fields to read.");
  }
  const formats: (string | { type: "json"; schema: Record<string, unknown> })[] = [];
  if (wanted.has("markdown")) formats.push("markdown");
  if (wanted.has("screenshot")) formats.push("screenshot");
  if (schema) formats.push({ type: "json", schema });
  return formats;
}

function presentInteract(id: string, status: CloudInteractStatus, finished: boolean): InteractAnswer {
  const output = typeof status.output === "string" ? stripInlinePictures(status.output) : undefined;
  const staleRef = status.status === "failed" ? findStaleRef(output?.data) : undefined;
  const doc = status.data;
  const screenshotLink = doc?.screenshot && !isPicture(doc.screenshot) ? doc.screenshot : undefined;
  const screenshotLine = doc?.screenshot
    ? screenshotLink
      ? `screenshot: ${screenshotLink}`
      : "screenshot: captured (inline image omitted)"
    : undefined;
  const head = !finished
    ? `Interact ${id} is still ${status.status}`
    : staleRef
      ? `Interact ${id} failed (stale_ref${staleRef.currentSeq !== undefined ? `, current seq ${staleRef.currentSeq}` : ""})`
      : `Interact ${id} ${status.status}`;
  const outputLimit = staleRef?.hasFreshScreen ? LIMITS.markdown : LIMITS.output;
  const formattedOutput = output ? formatInteractOutput(output, staleRef, outputLimit) : undefined;
  const freshRefsVisible = Boolean(staleRef && formattedOutput?.freshRefsVisible);
  const staleRefLead = staleRef?.priorActionsRan
    ? "stale_ref: the stale action did not tap or type (earlier actions in this direct list already ran)."
    : "stale_ref: nothing was tapped or typed.";
  const staleRefHint = staleRef
    ? freshRefsVisible
      ? `${staleRefLead} Retry with a ref${staleRef.currentSeq !== undefined ? ` and seq ${staleRef.currentSeq}` : ""} from the fresh screen in output.`
      : `${staleRefLead} Read the screen again with {type:"state"} and retry.`
    : undefined;
  const next = `Next turn: interact with id "${id}" and a prompt, code, or direct. End with id "${id}" and stop: true.`;

  const summary = joinLines(head, [
    staleRefHint,
    formattedOutput && `output:\n${formattedOutput.text}`,
    status.error && `error: ${status.error}`,
    creditsLine(status.creditsUsed),
    screenshotLine,
    doc?.json !== undefined && `json:\n${formatJson(doc.json)}`,
    doc?.markdown && `markdown:\n${clip(doc.markdown, LIMITS.markdown)}`,
    finished ? next : `Call interact with id "${id}" to keep waiting. Do not send the turn again.`,
  ]);

  return {
    summary,
    id,
    status: status.status,
    finished,
    ...(output ? { output: output.data } : {}),
    ...(status.error ? { error: status.error } : {}),
    ...(status.creditsUsed !== undefined ? { creditsUsed: status.creditsUsed } : {}),
    ...(status.liveViewUrl ? { liveViewUrl: status.liveViewUrl } : {}),
    ...(doc?.markdown ? { markdown: doc.markdown } : {}),
    ...(doc?.json !== undefined ? { json: toJsonValue(doc.json) } : {}),
    ...(screenshotLink ? { screenshot: screenshotLink } : {}),
    ...(filterPictureLinks(doc?.screenshots) ? { screenshots: filterPictureLinks(doc?.screenshots) } : {}),
    ...(status.recordingUrl ? { recordingUrl: status.recordingUrl } : {}),
  };
}

function presentScrape(id: string, status: CloudScrapeStatus, finished: boolean): ScrapeAnswer {
  if (!finished) {
    return {
      summary: joinLines(`Scrape ${id} is still ${status.status}`, [
        `Call scrape with id "${id}" to keep waiting. Do not start it again.`,
        status.liveViewUrl && `live view: ${status.liveViewUrl}`,
      ]),
      id,
      status: status.status,
      finished: false,
      ...(status.liveViewUrl ? { liveViewUrl: status.liveViewUrl } : {}),
    };
  }
  if (status.status !== "completed") {
    return {
      summary: joinLines(`Scrape ${id} ${status.status}`, [status.error ?? undefined]),
      id,
      status: status.status,
      finished: true,
      ...(status.error ? { error: status.error } : {}),
      ...(status.liveViewUrl ? { liveViewUrl: status.liveViewUrl } : {}),
    };
  }
  const meta = status.metadata;
  const screenshotLink = status.screenshot && !isPicture(status.screenshot) ? status.screenshot : undefined;
  const screenshotLine = status.screenshot
    ? screenshotLink
      ? `screenshot: ${screenshotLink}`
      : "screenshot: captured (inline image omitted)"
    : undefined;

  return {
    summary: joinLines(`Scrape ${id} completed${meta?.title ? `: ${meta.title}` : ""}`, [
      meta?.url && `url: ${meta.url}`,
      meta?.screensRead !== undefined &&
        `screens read: ${meta.screensRead}${meta.reachedEnd === false ? " (not to the end of the page)" : ""}`,
      meta?.unverified?.length && `not shown on screen: ${meta.unverified.join(", ")}`,
      creditsLine(meta?.creditsUsed),
      screenshotLine,
      status.screenshots?.length && `screenshots: ${status.screenshots.length} screens`,
      status.json !== undefined && `json:\n${formatJson(status.json)}`,
      status.markdown && `markdown:\n${clip(status.markdown, LIMITS.markdown)}`,
    ]),
    id,
    status: status.status,
    finished: true,
    ...(status.liveViewUrl ? { liveViewUrl: status.liveViewUrl } : {}),
    ...(meta?.url ? { url: meta.url } : {}),
    ...(meta?.title ? { title: meta.title } : {}),
    ...(status.markdown ? { markdown: status.markdown } : {}),
    ...(status.json !== undefined ? { json: toJsonValue(status.json) } : {}),
    ...(screenshotLink ? { screenshot: screenshotLink } : {}),
    ...(filterPictureLinks(status.screenshots) ? { screenshots: filterPictureLinks(status.screenshots) } : {}),
    ...(meta?.screensRead !== undefined ? { screensRead: meta.screensRead } : {}),
    ...(meta?.reachedEnd !== undefined ? { reachedEnd: meta.reachedEnd } : {}),
    ...(meta?.unverified ? { unverified: meta.unverified } : {}),
    ...(meta?.creditsUsed !== undefined ? { creditsUsed: meta.creditsUsed } : {}),
  };
}

function presentCrawl(id: string, status: CloudCrawlStatus, finished: boolean, offset: number): CrawlAnswer {
  const pages = status.data;
  const lines: string[] = [];
  let used = 0;
  let next = offset;
  for (; next < pages.length; next++) {
    const page = pages[next]!;
    const meta = page.metadata;
    const block = [
      `## ${next + 1}. ${meta.title ?? meta.url}`,
      `${meta.url} | depth ${meta.depth} | ${meta.screensRead} screens${meta.reachedEnd ? "" : " | not read to the end"}`,
      page.warning && `warning: ${page.warning}`,
      page.markdown && clip(page.markdown, LIMITS.crawlPage),
    ]
      .filter(Boolean)
      .join("\n");
    if (lines.length > 0 && used + block.length > LIMITS.crawlTotal) break;
    lines.push(block);
    used += block.length;
  }
  const state = finished ? status.status : `still ${status.status}`;
  return {
    summary: joinLines(`Crawl ${id} ${state}: ${status.completed} pages, ${status.creditsUsed} credits`, [
      status.error && `error: ${status.error}`,
      status.stoppedAt && `stopped at ${status.stoppedAt.url}`,
      !finished && `Call crawl with id "${id}" to keep waiting. Do not start it again.`,
      !finished && status.liveViewUrl && `live view: ${status.liveViewUrl}`,
      pages.length > 0 && offset >= pages.length && `No pages from offset ${offset}; the crawl has ${pages.length}.`,
      ...lines,
      next < pages.length && `Showing pages ${offset + 1} to ${next} of ${pages.length}. Next: crawl with id "${id}" and offset ${next}.`,
    ]),
    id,
    status: status.status,
    finished,
    completed: status.completed,
    total: status.total,
    creditsUsed: status.creditsUsed,
    ...(status.error ? { error: status.error } : {}),
    ...(status.liveViewUrl ? { liveViewUrl: status.liveViewUrl } : {}),
    ...(status.stoppedAt ? { stoppedAt: status.stoppedAt } : {}),
    pages: pages.slice(offset, next).map(({ markdown, warning, metadata }) => ({
      url: metadata.url,
      ...(metadata.title ? { title: metadata.title } : {}),
      depth: metadata.depth,
      screensRead: metadata.screensRead,
      reachedEnd: metadata.reachedEnd,
      ...(metadata.handle ? { handle: metadata.handle } : {}),
      ...(markdown ? { markdown } : {}),
      ...(warning ? { warning } : {}),
    })),
    offset,
    ...(next < pages.length ? { nextOffset: next } : {}),
    totalPages: pages.length,
  };
}

function presentSearch(id: string, status: CloudSearchStatus, finished: boolean): SearchAnswer {
  if (!finished) {
    return {
      summary: joinLines(`Search ${id} is still ${status.status}`, [
        `Call search with id "${id}" to keep waiting. Do not start it again.`,
        status.liveViewUrl && `live view: ${status.liveViewUrl}`,
      ]),
      id,
      status: status.status,
      finished: false,
      ...(status.liveViewUrl ? { liveViewUrl: status.liveViewUrl } : {}),
    };
  }
  if (status.status !== "completed") {
    return {
      summary: joinLines(`Search ${id} ${status.status}`, [status.error ?? undefined]),
      id,
      status: status.status,
      finished: true,
      ...(status.error ? { error: status.error } : {}),
      ...(status.liveViewUrl ? { liveViewUrl: status.liveViewUrl } : {}),
    };
  }
  const videos = status.videos ?? [];
  const lines = videos.map((video, index) =>
    [
      `${index + 1}. ${video.handle ?? "unknown account"}${[video.likes && `${video.likes} likes`, video.comments && `${video.comments} comments`]
        .filter(Boolean)
        .map((s) => ` | ${s}`)
        .join("")}`,
      video.caption && `   ${clip(video.caption.replace(/\s+/g, " "), 400)}`,
      video.scenes?.length && `   scenes: ${clip(video.scenes.join("; "), 400)}`,
      video.answer && `   answer: ${clip(video.answer, 400)}`,
    ]
      .filter(Boolean)
      .join("\n"),
  );
  return {
    summary: joinLines(`Search ${id} completed: ${videos.length} videos`, [
      status.warning && `warning: ${status.warning}`,
      creditsLine(status.metadata?.creditsUsed),
      status.recordingUrl && `recording: ${status.recordingUrl}`,
      clip(lines.join("\n"), LIMITS.markdown),
    ]),
    id,
    status: status.status,
    finished: true,
    ...(status.liveViewUrl ? { liveViewUrl: status.liveViewUrl } : {}),
    videos: videos.map((video) => ({
      ...(video.handle ? { handle: video.handle } : {}),
      ...(video.caption ? { caption: video.caption } : {}),
      ...(video.likes ? { likes: video.likes } : {}),
      ...(video.comments ? { comments: video.comments } : {}),
      ...(video.scenes ? { scenes: video.scenes } : {}),
      ...(video.answer ? { answer: video.answer } : {}),
    })),
    ...(status.warning ? { warning: status.warning } : {}),
    ...(status.metadata?.creditsUsed !== undefined ? { creditsUsed: status.metadata.creditsUsed } : {}),
    ...(status.recordingUrl ? { recordingUrl: status.recordingUrl } : {}),
  };
}

function parseLocalScrape(body: unknown): CloudScrapeStatus {
  if (!isRecord(body) || typeof body.status !== "string") {
    throw new Error("lusor scrape returned an unexpected result.");
  }
  const meta = isRecord(body.metadata) ? body.metadata : undefined;
  return {
    status: body.status,
    error: typeof body.error === "string" ? body.error : null,
    markdown: optionalString(body.markdown),
    screenshot: optionalString(body.screenshot),
    screenshots: optionalStrings(body.screenshots),
    json: body.json,
    liveViewUrl: optionalString(body.liveViewUrl),
    metadata: meta
      ? {
          scrapeId: optionalString(meta.scrapeId),
          url: optionalString(meta.url),
          title: optionalString(meta.title),
          screensRead: optionalNumber(meta.screensRead),
          reachedEnd: optionalBoolean(meta.reachedEnd),
          unverified: optionalStrings(meta.unverified),
          creditsUsed: optionalNumber(meta.creditsUsed),
        }
      : undefined,
  };
}

function parseLocalCrawl(body: unknown): CloudCrawlStatus {
  if (
    !isRecord(body) ||
    typeof body.status !== "string" ||
    typeof body.completed !== "number" ||
    typeof body.total !== "number" ||
    typeof body.creditsUsed !== "number" ||
    !Array.isArray(body.data)
  ) {
    throw new Error("lusor crawl returned an unexpected result.");
  }
  const pages: CloudCrawlStatus["data"] = [];
  for (const item of body.data) {
    if (!isRecord(item) || !isRecord(item.metadata) || typeof item.metadata.url !== "string" || typeof item.metadata.depth !== "number" || typeof item.metadata.screensRead !== "number" || typeof item.metadata.reachedEnd !== "boolean") {
      throw new Error("lusor crawl returned an invalid page entry.");
    }
    pages.push({
      markdown: optionalString(item.markdown),
      warning: optionalString(item.warning),
      metadata: {
        url: item.metadata.url,
        title: optionalString(item.metadata.title),
        depth: item.metadata.depth,
        screensRead: item.metadata.screensRead,
        reachedEnd: item.metadata.reachedEnd,
        handle: optionalString(item.metadata.handle),
      },
    });
  }
  const stoppedAt = isRecord(body.stoppedAt) && typeof body.stoppedAt.url === "string"
    ? { url: body.stoppedAt.url, handle: optionalString(body.stoppedAt.handle) }
    : undefined;
  return {
    id: optionalString(body.id),
    status: body.status,
    completed: body.completed,
    total: body.total,
    creditsUsed: body.creditsUsed,
    liveViewUrl: optionalString(body.liveViewUrl),
    error: typeof body.error === "string" ? body.error : null,
    stoppedAt,
    data: pages,
  };
}

function parseLocalTurn(body: unknown): CloudInteractStatus & { id: string } {
  if (!isRecord(body) || typeof body.id !== "string" || typeof body.status !== "string") {
    throw new Error("lusor interact returned an unexpected result.");
  }
  const data = isRecord(body.data)
    ? {
        markdown: optionalString(body.data.markdown),
        screenshot: optionalString(body.data.screenshot),
        screenshots: optionalStrings(body.data.screenshots),
        json: body.data.json,
      }
    : undefined;
  return {
    id: body.id,
    status: body.status,
    output: typeof body.output === "string" ? body.output : null,
    error: typeof body.error === "string" ? body.error : null,
    creditsUsed: optionalNumber(body.creditsUsed),
    recordingUrl: optionalString(body.recordingUrl),
    data,
  };
}

function extractInteractScreenshotCandidates(status: CloudInteractStatus): string[] {
  const candidates: string[] = [];
  if (typeof status.data?.screenshot === "string" && status.data.screenshot.trim().length > 0) {
    candidates.push(status.data.screenshot);
  }
  if (Array.isArray(status.data?.screenshots) && status.data.screenshots.length > 0) {
    for (let i = status.data.screenshots.length - 1; i >= 0; i--) {
      const entry = status.data.screenshots[i];
      if (typeof entry === "string" && entry.trim().length > 0) {
        candidates.push(entry);
        break;
      }
    }
  }
  return candidates;
}

function extractScrapeScreenshotCandidates(status: CloudScrapeStatus): string[] {
  const candidates: string[] = [];
  if (typeof status.screenshot === "string" && status.screenshot.trim().length > 0) {
    candidates.push(status.screenshot);
  }
  if (Array.isArray(status.screenshots) && status.screenshots.length > 0) {
    for (let i = status.screenshots.length - 1; i >= 0; i--) {
      const entry = status.screenshots[i];
      if (typeof entry === "string" && entry.trim().length > 0) {
        candidates.push(entry);
        break;
      }
    }
  }
  return candidates;
}

function publishCloudScreenshot(
  candidates: readonly string[],
  meta: {
    readonly deviceId?: string;
    readonly taskId: string;
  },
  onScreenshot: ((shot: TrackedLiveScreenshotInput) => void) | undefined,
): void {
  const confirmedDeviceId = meta.deviceId?.trim() ?? "";
  if (!onScreenshot || candidates.length === 0 || confirmedDeviceId.length === 0) return;
  for (const candidate of candidates) {
    const inline = decodeInlineScreenshot(candidate, MAX_LIVE_FRAME_BYTES);
    if (inline) {
      onScreenshot({
        deviceId: confirmedDeviceId,
        taskId: meta.taskId,
        mime: inline.mime,
        width: inline.width,
        height: inline.height,
        bytes: inline.bytes,
      });
      return;
    }
  }
}

export function createLusorService(options: LusorServiceOptions = {}): LusorServiceHandlers {
  const interactPollIntervalMs: number | readonly number[] = options.pollIntervalMs ?? DEFAULT_INTERACT_POLL_MS;
  const taskPollIntervalMs: number | readonly number[] = options.pollIntervalMs ?? DEFAULT_TASK_POLL_MS;
  const crawlPollIntervalMs = options.crawlPollIntervalMs ?? DEFAULT_CRAWL_POLL_MS;
  const now = options.now ?? (() => Date.now());
  const sleep = options.sleep ?? pause;
  const localCrawls = new Map<string, CloudCrawlStatus>();

  function resolveCall(call?: LusorCallInput): {
    readonly signal: AbortSignal | undefined;
    readonly env: Readonly<Record<string, string | undefined>>;
    readonly hasCloudApiKey: boolean;
    readonly withCloudClient: <T>(fn: (client: LusorCloudClient) => Promise<T>) => Promise<T>;
    readonly runLocal: LocalRunner;
    readonly onTaskUpdate: ((patch: SessionLiveTaskPatch) => void) | undefined;
    readonly onScreenshot: ((shot: TrackedLiveScreenshotInput) => void) | undefined;
    readonly getTrackedTask: (() => SessionLiveTask | null) | undefined;
  } {
    const isSignal = call instanceof AbortSignal;
    const signal = isSignal ? call : call?.signal;
    const runtime = isSignal ? undefined : call?.runtime;
    const onTaskUpdate = isSignal ? undefined : call?.onTaskUpdate;
    const onScreenshot = isSignal ? undefined : call?.onScreenshot;
    const getTrackedTask = isSignal ? undefined : call?.getTrackedTask;
    const env = runtime?.env ?? options.resolveEnv?.() ?? options.env ?? process.env;
    const hasCloudApiKey = runtime?.hasCloudApiKey ?? Boolean(env.LUSOR_API_KEY?.trim());
    const withCloudClient =
      runtime?.withCloudClient ??
      (async <T>(fn: (client: LusorCloudClient) => Promise<T>): Promise<T> => {
        const client = options.createClient
          ? options.createClient(env)
          : new LusorCloudClient({ apiKey: env.LUSOR_API_KEY, baseUrl: env.LUSOR_API_URL });
        return await fn(client);
      });
    const runLocal: LocalRunner = options.runLocal ?? ((args, sig) => runLusor(args, sig, env));
    return { signal, env, hasCloudApiKey, withCloudClient, runLocal, onTaskUpdate, onScreenshot, getTrackedTask };
  }

  async function localPhones(runLocal: LocalRunner, wda: string | undefined, signal?: AbortSignal): Promise<LocalPhoneEntry[]> {
    const { body, failed } = await runLocal(["devices", ...(wda ? [`--wda-url=${wda}`] : [])], signal);
    if (failed) {
      const message =
        isRecord(body) && typeof body.error === "string" && body.error.trim().length > 0
          ? formatLocalRefusal(body.error.trim())
          : "lusor devices failed with a non-zero exit code.";
      throw new Error(message);
    }
    return parseLocalPhones(body);
  }

  async function boundWorkspace(client: LusorCloudClient, signal?: AbortSignal): Promise<string> {
    const me = await client.getMe(signal);
    if (!me.workspaceId) {
      throw new Error("This API key is not bound to a workspace. Create a key inside a workspace in the Lusor app.");
    }
    return me.workspaceId;
  }

  async function latestQuestion(client: LusorCloudClient, id: string, signal?: AbortSignal): Promise<Record<string, unknown> | undefined> {
    const events = await client.getSessionEvents(id, signal);
    const hitl = events.filter((event) => event.type === "hitl_requested").at(-1);
    return hitl?.data;
  }

  async function listPhones(
    mode: Mode | undefined,
    wda: string | undefined,
    call: ReturnType<typeof resolveCall>,
  ): Promise<DevicesAnswer> {
    if (mode === "cloud" && wda !== undefined) {
      throw new Error('wda_url names a phone on this computer: use mode "local".');
    }
    const wantCloud = mode === "cloud" || (mode === undefined && wda === undefined && call.hasCloudApiKey);
    const wantLocal = mode !== "cloud";
    const [cloudOutcome, localOutcome] = await Promise.all([
      wantCloud
        ? call
            .withCloudClient((client) => client.listDevices(call.signal))
            .then(
              (items): SourceOutcome<CloudDevice> => ({ kind: "ok", items }),
              (error: unknown): SourceOutcome<CloudDevice> => ({
                kind: "error",
                error: error instanceof Error ? error.message : String(error),
              }),
            )
        : Promise.resolve<SourceOutcome<CloudDevice>>({ kind: "skipped" }),
      wantLocal
        ? localPhones(call.runLocal, wda, call.signal).then(
            (items): SourceOutcome<LocalPhoneEntry> => ({ kind: "ok", items }),
            (error: unknown): SourceOutcome<LocalPhoneEntry> => ({
              kind: "error",
              error: error instanceof Error ? error.message : String(error),
            }),
          )
        : Promise.resolve<SourceOutcome<LocalPhoneEntry>>({ kind: "skipped" }),
    ]);

    if (call.signal?.aborted) throw new Error("Phone discovery was stopped.");
    if (cloudOutcome.kind === "error" && localOutcome.kind === "skipped") throw new Error(cloudOutcome.error);
    if (localOutcome.kind === "error" && cloudOutcome.kind === "skipped") throw new Error(localOutcome.error);
    if (cloudOutcome.kind === "error" && localOutcome.kind === "error") {
      throw new Error(
        `Could not list phones from Lusor Cloud or on this computer.\nLusor Cloud: ${cloudOutcome.error}\nOn this computer: ${localOutcome.error}`,
      );
    }

    const counts: string[] = [];
    const lines: string[] = [];
    if (cloudOutcome.kind === "ok") {
      const connected = cloudOutcome.items.filter((phone) => phone.connected).length;
      counts.push(`${cloudOutcome.items.length} in Lusor Cloud, ${connected} connected`);
      lines.push(
        cloudOutcome.items.length > 0
          ? "Lusor Cloud:"
          : "Lusor Cloud: no phones in this workspace. Pair your iPhone or Android phone in the Lusor app, or add a Lusor Phone there.",
        ...cloudOutcome.items.map((phone) => `- ${cloudPhoneLine(phone)}`),
      );
    } else if (cloudOutcome.kind === "error") {
      lines.push(...formatUnavailableSource("Lusor Cloud", cloudOutcome.error));
    }

    if (localOutcome.kind === "ok") {
      counts.push(localPhoneCountSummary(localOutcome.items));
      lines.push(
        localOutcome.items.length > 0
          ? 'On this computer (use mode "local"):'
          : "On this computer: no Android phone over adb, and no iPhone or iOS Simulator runner answers.",
        ...localOutcome.items.flatMap((phone) => {
          const nextStep = localPhoneNextStep(phone);
          return [`- ${localPhoneLine(phone)}`, ...(nextStep ? [`  next step: ${nextStep}`] : [])];
        }),
      );
    } else if (localOutcome.kind === "error") {
      lines.push(...formatUnavailableSource("On this computer", localOutcome.error));
    }

    if (cloudOutcome.kind === "error") counts.push("Lusor Cloud unavailable");
    if (localOutcome.kind === "error") counts.push("local discovery unavailable");

    return {
      summary: joinLines(counts.length > 0 ? `Phones: ${counts.join("; ")}` : "Phones", lines),
      action: "list",
      phones: [
        ...(cloudOutcome.kind === "ok" ? cloudOutcome.items.map(cloudPhoneData) : []),
        ...(localOutcome.kind === "ok" ? localOutcome.items.map(localPhoneData) : []),
      ],
      ...(cloudOutcome.kind === "error" ? { cloudError: cloudOutcome.error } : {}),
      ...(localOutcome.kind === "error" ? { localError: localOutcome.error } : {}),
    };
  }

  function occupancyAnswer(deviceId: string, occupancy: CloudDeviceOccupancy): DevicesAnswer {
    const active = occupancy.active;
    const source = active ? (active.source?.label ?? active.source?.kind ?? undefined) : undefined;
    return {
      summary: joinLines(
        active ? `Phone ${deviceId} is running task ${active.sessionId}` : `Phone ${deviceId} is free`,
        [
          active &&
            `started: ${active.startedAt ?? "unknown"} | source: ${source ?? "unknown"}${active.agentName ? ` | agent: ${active.agentName}` : ""}`,
          occupancy.queue.length > 0 &&
            `queued: ${occupancy.queue.map((item) => `${item.sessionId} (${item.agentName})`).join(", ")}`,
        ],
      ),
      action: "occupancy",
      deviceId,
      free: !active,
      ...(active
        ? {
            active: {
              taskId: active.sessionId,
              ...(active.startedAt ? { startedAt: active.startedAt } : {}),
              ...(source ? { source } : {}),
              ...(active.agentName ? { agentName: active.agentName } : {}),
            },
          }
        : {}),
      queue: occupancy.queue.map((item) => ({
        taskId: item.sessionId,
        agentName: item.agentName,
        queuedAt: item.queuedAt,
      })),
    };
  }

  return {
    async devices(input, callInput) {
      const call = resolveCall(callInput);
      const { signal } = call;
      const action = input.action ?? "list";
      if (action === "list") return listPhones(input.mode, input.wda_url, call);
      const deviceId = input.device_id;
      if (!deviceId) throw new Error(`Pass device_id for ${action}; devices lists the ids.`);
      if (isLocal({ mode: input.mode, wda_url: input.wda_url, device: deviceId }, call.env, call.hasCloudApiKey)) {
        if (action === "occupancy") {
          throw new Error("occupancy reads Lusor Cloud tasks. A phone on this computer runs one lusor call at a time.");
        }
        const wda = input.wda_url ?? (/^https?:\/\//i.test(deviceId) ? deviceId : undefined);
        const phones = await localPhones(call.runLocal, wda, signal);
        const phone = phones.find((candidate) => [candidate.serial, candidate.wdaUrl, candidate.udid].includes(deviceId));
        if (!phone) throw new Error(`No phone on this computer has id ${deviceId}. Run devices with mode "local" to list them.`);
        const nextStep = localPhoneNextStep(phone);
        return {
          summary: joinLines(localPhoneLine(phone), [
            nextStep && `next step: ${nextStep}`,
            phone.udid && `udid: ${phone.udid}`,
            phone.wdaUrl && `runner: ${phone.wdaUrl}`,
          ]),
          action: "get",
          phone: localPhoneData(phone),
        };
      }
      return call.withCloudClient(async (client) => {
        if (action === "occupancy") {
          const workspaceId = await boundWorkspace(client, signal);
          const occupancy = await client.getDeviceOccupancy(workspaceId, deviceId, signal);
          return occupancyAnswer(deviceId, occupancy);
        }
        const phones = await client.listDevices(signal);
        const phone = phones.find((candidate) => candidate.id === deviceId);
        if (!phone) throw new Error(`No phone in this workspace has id ${deviceId}. Use devices to list ids.`);
        return {
          summary: joinLines(cloudPhoneLine(phone), [
            `paired: ${phone.pairedAt}`,
            phone.androidVersion && `Android version: ${phone.androidVersion}`,
            phone.appVersion && `app version: ${phone.appVersion}`,
          ]),
          action: "get",
          phone: cloudPhoneData(phone),
        };
      });
    },

    async interact(input, callInput) {
      const call = resolveCall(callInput);
      const { signal } = call;
      if (input.url && input.id) {
        throw new Error("Pass url to start a task or id to continue one, not both.");
      }
      const direct = input.direct !== undefined ? validateDirectActions(input.direct) : undefined;
      const turns = [
        input.prompt !== undefined ? { kind: "prompt" as const, value: input.prompt } : undefined,
        input.code !== undefined ? { kind: "code" as const, value: input.code } : undefined,
        direct !== undefined ? { kind: "direct" as const, value: direct } : undefined,
      ].filter((turn): turn is NonNullable<typeof turn> => turn !== undefined);
      if (turns.length > 1) throw new Error("Pass one of prompt, code, or direct.");
      const turn = turns[0];

      if (isLocal(input, call.env, call.hasCloudApiKey)) {
        if (input.stop && !input.id) throw new Error("Pass id with stop.");
        const turnArgs = turn
          ? turn.kind === "prompt"
            ? [`--prompt=${turn.value}`]
            : turn.kind === "code"
              ? [`--code=${turn.value}`]
              : [`--direct=${JSON.stringify(turn.value)}`]
          : [];
        const { body } = await call.runLocal(
          [
            "interact",
            ...turnArgs,
            ...(input.formats?.length ? [`--formats=${input.formats.join(",")}`] : []),
            ...(input.fresh_launch ? ["--fresh-launch"] : []),
            ...(input.id ? [`--id=${input.id}`] : []),
            ...(input.stop ? ["--stop"] : targetArgs(input)),
            ...(input.url ? ["--", input.url] : []),
          ],
          signal,
        );
        if (input.stop) {
          if (!isRecord(body) || typeof body.id !== "string" || typeof body.status !== "string") {
            throw new Error("lusor interact --stop returned an unexpected result.");
          }
          const sessionSeconds = Math.round((optionalNumber(body.sessionDurationMs) ?? 0) / 1000);
          return {
            summary: joinLines(`Interact ${body.id}: ${body.status}`, [`session: ${sessionSeconds}s`]),
            id: body.id,
            status: body.status,
            finished: true,
            sessionSeconds,
          };
        }
        const parsed = parseLocalTurn(body);
        return presentInteract(parsed.id, parsed, true);
      }

      if (input.stop) {
        if (!input.id) throw new Error("Pass id with stop.");
        return call.withCloudClient(async (client) => {
          const stopped = await client.stopInteract(input.id!, signal);
          call.onTaskUpdate?.({
            taskId: input.id!,
            kind: "interact",
            status: stopped.status,
            finished: true,
          });
          const sessionSeconds = Math.round(stopped.sessionDurationMs / 1000);
          return {
            summary: joinLines(`Interact ${input.id}: ${stopped.status}`, [
              `session: ${sessionSeconds}s`,
              stopped.creditsBilled !== undefined && `credits billed: ${stopped.creditsBilled}`,
            ]),
            id: input.id!,
            status: stopped.status,
            finished: true,
            sessionSeconds,
            ...(stopped.creditsBilled !== undefined ? { creditsUsed: stopped.creditsBilled } : {}),
          };
        });
      }

      if (input.url && !turn) {
        throw new Error("Pass prompt, code, or direct with url. To read a screen without acting on it, use scrape.");
      }
      if (!input.url && !input.id && direct === undefined && turn) {
        throw new Error("A prompt or code turn needs url to start from, or id to continue a task.");
      }
      if (!turn && !input.id) {
        throw new Error(
          "Pass url with prompt, code, or direct to start; id to continue or read a task; or direct alone to act on the current screen.",
        );
      }

      const formats = input.formats?.length ? input.formats : undefined;
      const turnBody = turn
        ? turn.kind === "prompt"
          ? { prompt: turn.value }
          : turn.kind === "code"
            ? { code: turn.value }
            : { direct: turn.value }
        : undefined;

      return call.withCloudClient(async (client) => {
        const isById = Boolean(input.id);
        const resolvedDeviceId = !isById ? nonEmptyDeviceId(input.device) : undefined;
        const initialTrackedTask = call.getTrackedTask?.() ?? null;
        const polled = await pollTask<{ body: CloudInteractStatus; directOutput: boolean }>({
          id: turn ? undefined : input.id,
          tool: "interact",
          label: "Interact",
          taskKind: "interact",
          deviceId: resolvedDeviceId,
          onTaskUpdate: call.onTaskUpdate,
          extractLive: (turnStatus) => ({
            status: turnStatus.body.status,
            liveViewUrl: turnStatus.body.liveViewUrl,
            deviceId: extractResponseDeviceId(turnStatus.body),
          }),
          waitSeconds: input.wait_seconds,
          intervalMs: interactPollIntervalMs,
          signal,
          now,
          sleep,
          start: async () => {
            if (input.id) {
              return client.continueInteract(input.id, { ...turnBody, ...defined({ formats }) }, signal);
            }
            return client.startInteract(
              {
                ...turnBody,
                ...defined({
                  url: input.url,
                  formats,
                  device: resolvedDeviceId,
                  freshLaunch: input.fresh_launch,
                }),
              },
              signal,
            );
          },
          read: (taskId, readSignal) => client.getInteractStatus(taskId, readSignal),
          running: (turnStatus) => turnStatus.body.status === "processing",
        });

        if (!polled.status) {
          return {
            summary: joinLines(`Interact ${polled.id}: status unknown`, [
              `Its status was not read within the wait. Call interact with id "${polled.id}" and a positive wait_seconds. Do not send the turn again.`,
            ]),
            id: polled.id,
            status: "unknown",
            finished: false,
            ...(polled.liveViewUrl ? { liveViewUrl: polled.liveViewUrl } : {}),
          };
        }
        const currentTrackedTask = call.getTrackedTask?.() ?? null;
        const trackedTask =
          currentTrackedTask?.taskId === polled.id && nonEmptyDeviceId(currentTrackedTask.deviceId)
            ? currentTrackedTask
            : initialTrackedTask?.taskId === polled.id
              ? initialTrackedTask
              : null;
        const confirmedDeviceId = resolveConfirmedTaskDeviceId({
          isById,
          taskId: polled.id,
          responseDeviceId: extractResponseDeviceId(polled.status.body),
          startedDeviceId: polled.startedDeviceId,
          trackedTask,
          sentDeviceId: resolvedDeviceId,
        });
        publishCloudScreenshot(
          extractInteractScreenshotCandidates(polled.status.body),
          {
            deviceId: confirmedDeviceId,
            taskId: polled.id,
          },
          call.onScreenshot,
        );
        return presentInteract(polled.id, polled.status.body, polled.finished);
      });
    },

    async agent(input, callInput) {
      const call = resolveCall(callInput);
      const { signal } = call;
      const action = input.action ?? (input.id ? "status" : "start");
      if (isLocal(input, call.env, call.hasCloudApiKey)) {
        if (action !== "start") {
          throw new Error(`A local task runs to its end within one agent call, so it has no ${action}. Start a new task with prompt.`);
        }
        if (!input.prompt) throw new Error("Pass prompt to start a task.");
        if (input.schema !== undefined || input.max_credits !== undefined) {
          throw new Error(
            "schema and max_credits work on Lusor Cloud only. A local task returns the agent's answer as text using your own model key.",
          );
        }
        const { body, failed } = await call.runLocal(["run", ...targetArgs(input), "--", input.prompt], signal);
        if (!isRecord(body)) throw new Error("lusor run returned an unexpected result.");
        const status = optionalString(body.status) ?? (failed ? "failed" : "completed");
        const errorText = typeof body.error === "string" ? body.error : undefined;
        const id = optionalString(body.id) ?? "local";
        return {
          summary: joinLines(`Local task ${status}`, [
            body.data !== undefined && body.data !== null && `answer:\n${formatJson(body.data, LIMITS.output)}`,
            errorText && `error: ${errorText}`,
          ]),
          id,
          status,
          finished: true,
          ...(body.data !== undefined && body.data !== null ? { output: toJsonValue(body.data) } : {}),
          ...(errorText ? { error: errorText } : {}),
        };
      }

      return call.withCloudClient(async (client) => {
        if (action === "stop") {
          if (!input.id) throw new Error("Pass id for stop.");
          const stopped = await client.stopSession(input.id, signal);
          call.onTaskUpdate?.({
            taskId: input.id,
            kind: "agent",
            deviceId: input.device,
            status: stopped.status,
            finished: true,
          });
          return {
            summary: joinLines(`Task ${input.id}: ${stopped.status}`, [stopped.reason]),
            id: input.id,
            status: stopped.status,
            finished: true,
            ...(stopped.reason ? { stopReason: stopped.reason } : {}),
          };
        }
        if (action === "reply") {
          if (!input.id) throw new Error("Pass id for reply.");
          if (!input.reply) throw new Error("Pass reply with the answer to the task's question.");
          const question = await latestQuestion(client, input.id, signal);
          const correlationId = question && typeof question.correlation_id === "string" ? question.correlation_id : undefined;
          if (!correlationId) {
            throw new Error(`Task ${input.id} is not waiting on a question. Check it with action "status".`);
          }
          if (SECRET_QUESTIONS.has(String(question?.kind))) {
            throw new Error("The task is asking for a password or code. Enter it in the Lusor app; it cannot be answered here.");
          }
          const answered = await client.answerSessionHitl(input.id, correlationId, input.reply, signal);
          return {
            summary: joinLines(`Answered task ${input.id}`, [
              answered.idempotent && "That question was already answered.",
              `The task is working again. Call agent with id "${input.id}" to wait for its result.`,
            ]),
            id: input.id,
            status: "processing",
            finished: false,
          };
        }

        const polled = await pollTask<CloudAgentStatus>({
          id: action === "start" ? undefined : input.id,
          tool: "agent",
          label: "Task",
          taskKind: "agent",
          deviceId: input.device,
          onTaskUpdate: call.onTaskUpdate,
          extractLive: (task) => ({ status: task.status, liveViewUrl: task.liveViewUrl }),
          waitSeconds: input.wait_seconds,
          intervalMs: taskPollIntervalMs,
          signal,
          now,
          sleep,
          start: async () => {
            if (!input.prompt) throw new Error("Pass prompt to start a task, or id to check one.");
            return client.startAgent(
              {
                prompt: input.prompt,
                ...defined({ schema: input.schema, device: input.device, maxCredits: input.max_credits }),
              },
              signal,
            );
          },
          read: (taskId, readSignal) => client.getAgentStatus(taskId, readSignal),
          running: (task) => task.status === "processing",
        });

        if (!polled.status) {
          return {
            summary: joinLines(`Task ${polled.id}: status unknown`, [
              `Its status was not read within the wait. Call agent with id "${polled.id}" and a positive wait_seconds. Do not start it again.`,
            ]),
            id: polled.id,
            status: "unknown",
            finished: false,
            ...(polled.liveViewUrl ? { liveViewUrl: polled.liveViewUrl } : {}),
          };
        }

        const status = polled.status;
        const head = !polled.finished
          ? `Task ${polled.id} is still running`
          : status.status === "awaiting_human"
            ? `Task ${polled.id} is waiting for an answer`
            : `Task ${polled.id} ${status.status}`;
        let questionLines: string[] = [];
        let asking: AgentAnswer["question"];
        if (status.status === "awaiting_human") {
          const asked = await latestQuestion(client, polled.id, signal).catch(() => undefined);
          const options = Array.isArray(asked?.options) ? asked.options.map(String) : [];
          const secret = SECRET_QUESTIONS.has(String(asked?.kind));
          questionLines = [
            `question: ${asked?.question ?? "(could not be read; check the task again)"}`,
            ...(options.length > 0 ? [`options: ${options.join(" | ")}`] : []),
            secret
              ? "It asks for a password or code: the user enters it in the Lusor app."
              : `Answer with agent action "reply", id "${polled.id}", and the user's answer.`,
          ];
          asking = {
            ...(asked?.question != null ? { text: String(asked.question) } : {}),
            ...(options.length > 0 ? { options } : {}),
            ...(asked?.kind != null ? { kind: String(asked.kind) } : {}),
            secret,
          };
        }

        return {
          summary: joinLines(head, [
            status.data !== undefined && status.data !== null && `answer:\n${formatJson(status.data, LIMITS.output)}`,
            status.error && `error: ${status.error}`,
            status.stopReason && `stopped: ${status.stopReason}`,
            creditsLine(status.creditsUsed),
            ...questionLines,
            !polled.finished && `Call agent with id "${polled.id}" to keep waiting. Do not start it again.`,
            !polled.finished && status.liveViewUrl && `live view: ${status.liveViewUrl}`,
            status.recordingUrl && `recording: ${status.recordingUrl}`,
          ]),
          id: polled.id,
          status: status.status,
          finished: polled.finished,
          ...(status.data !== undefined && status.data !== null ? { output: toJsonValue(status.data) } : {}),
          ...(status.error ? { error: status.error } : {}),
          ...(status.stopReason ? { stopReason: status.stopReason } : {}),
          ...(status.creditsUsed !== undefined ? { creditsUsed: status.creditsUsed } : {}),
          ...(status.liveViewUrl ? { liveViewUrl: status.liveViewUrl } : {}),
          ...(status.recordingUrl ? { recordingUrl: status.recordingUrl } : {}),
          ...(asking ? { question: asking } : {}),
        };
      });
    },

    async scrape(input, callInput) {
      const call = resolveCall(callInput);
      const { signal } = call;
      if (isLocal(input, call.env, call.hasCloudApiKey)) {
        if (input.id) {
          throw new Error("A local scrape runs to its end within one call, so there is no scrape to read by id. Pass url to read the screen again.");
        }
        if (!input.url) throw new Error("Pass url to read a screen.");
        if (input.schema || input.formats?.includes("json")) {
          throw new Error("JSON fields need Lusor Cloud. A local scrape returns markdown and screenshot.");
        }
        if (input.fresh_launch) {
          throw new Error("fresh_launch works on Lusor Cloud only. A local scrape opens the app where it was left.");
        }
        const formats = input.formats?.length ? input.formats : ["markdown"];
        const read = input.read ?? (formats.includes("screenshot") ? "hybrid" : undefined);
        const { body } = await call.runLocal(
          [
            "scrape",
            `--formats=${formats.join(",")}`,
            ...(read ? [`--read=${read}`] : []),
            ...(input.max_screens !== undefined ? [`--max-screens=${input.max_screens}`] : []),
            ...targetArgs(input),
            "--",
            input.url,
          ],
          signal,
        );
        const parsed = parseLocalScrape(body);
        return presentScrape(parsed.metadata?.scrapeId ?? "local", parsed, true);
      }

      return call.withCloudClient(async (client) => {
        const isById = Boolean(input.id);
        const resolvedDeviceId = !isById ? nonEmptyDeviceId(input.device) : undefined;
        const initialTrackedTask = call.getTrackedTask?.() ?? null;
        const polled = await pollTask<CloudScrapeStatus>({
          id: input.id,
          tool: "scrape",
          label: "Scrape",
          taskKind: "scrape",
          deviceId: resolvedDeviceId,
          onTaskUpdate: call.onTaskUpdate,
          extractLive: (scrape) => ({
            status: scrape.status,
            liveViewUrl: scrape.liveViewUrl,
            deviceId: extractResponseDeviceId(scrape),
          }),
          waitSeconds: input.wait_seconds,
          intervalMs: taskPollIntervalMs,
          signal,
          now,
          sleep,
          start: async () => {
            if (!input.url) throw new Error("Pass url to read a screen, or id to read a scrape already started.");
            return client.startScrape(
              {
                url: input.url,
                formats: scrapeFormats(input.formats, input.schema),
                ...defined({
                  device: resolvedDeviceId,
                  maxScreens: input.max_screens,
                  freshLaunch: input.fresh_launch,
                  read: input.read,
                }),
              },
              signal,
            );
          },
          read: (scrapeId, readSignal) => client.getScrapeStatus(scrapeId, readSignal),
          running: (scrape) => scrape.status === "processing",
        });

        if (!polled.status) {
          return {
            summary: joinLines(`Scrape ${polled.id}: status unknown`, [
              `Its status was not read within the wait. Call scrape with id "${polled.id}" and a positive wait_seconds. Do not start it again.`,
            ]),
            id: polled.id,
            status: "unknown",
            finished: false,
            ...(polled.liveViewUrl ? { liveViewUrl: polled.liveViewUrl } : {}),
          };
        }
        const currentTrackedTask = call.getTrackedTask?.() ?? null;
        const trackedTask =
          currentTrackedTask?.taskId === polled.id && nonEmptyDeviceId(currentTrackedTask.deviceId)
            ? currentTrackedTask
            : initialTrackedTask?.taskId === polled.id
              ? initialTrackedTask
              : null;
        const confirmedDeviceId = resolveConfirmedTaskDeviceId({
          isById,
          taskId: polled.id,
          responseDeviceId: extractResponseDeviceId(polled.status),
          startedDeviceId: polled.startedDeviceId,
          trackedTask,
          sentDeviceId: resolvedDeviceId,
        });
        publishCloudScreenshot(
          extractScrapeScreenshotCandidates(polled.status),
          {
            deviceId: confirmedDeviceId,
            taskId: polled.id,
          },
          call.onScreenshot,
        );
        return presentScrape(polled.id, polled.status, polled.finished);
      });
    },

    async crawl(input, callInput) {
      const call = resolveCall(callInput);
      const { signal } = call;
      const offset = input.offset ?? 0;
      if (isLocal(input, call.env, call.hasCloudApiKey)) {
        if (input.id) {
          const kept = localCrawls.get(input.id);
          if (!kept) {
            throw new Error(`Local crawl ${input.id} is not held in this session. Run the crawl again with url.`);
          }
          return presentCrawl(input.id, kept, true, offset);
        }
        if (!input.url) throw new Error("Pass url to start a crawl.");
        if (input.include_paths || input.exclude_paths) {
          throw new Error("include_paths and exclude_paths work on Lusor Cloud only.");
        }
        const { body } = await call.runLocal(
          [
            "crawl",
            ...(input.limit !== undefined ? [`--limit=${input.limit}`] : []),
            ...(input.max_depth !== undefined ? [`--max-depth=${input.max_depth}`] : []),
            ...targetArgs(input),
            "--",
            input.url,
          ],
          signal,
        );
        const parsed = parseLocalCrawl(body);
        if (parsed.id) {
          localCrawls.set(parsed.id, parsed);
          for (const old of [...localCrawls.keys()].slice(0, -LOCAL_CRAWLS_KEPT)) {
            localCrawls.delete(old);
          }
        }
        return presentCrawl(parsed.id ?? "local", parsed, true, offset);
      }

      return call.withCloudClient(async (client) => {
        const polled = await pollTask<CloudCrawlStatus>({
          id: input.id,
          tool: "crawl",
          label: "Crawl",
          taskKind: "crawl",
          deviceId: input.device,
          onTaskUpdate: call.onTaskUpdate,
          extractLive: (crawl) => ({ status: crawl.status, liveViewUrl: crawl.liveViewUrl }),
          waitSeconds: input.wait_seconds,
          intervalMs: crawlPollIntervalMs,
          signal,
          now,
          sleep,
          start: async () => {
            if (!input.url) throw new Error("Pass url to start a crawl, or id to read a crawl already started.");
            return client.startCrawl(
              {
                url: input.url,
                ...defined({
                  limit: input.limit,
                  maxDiscoveryDepth: input.max_depth,
                  includePaths: input.include_paths,
                  excludePaths: input.exclude_paths,
                  device: input.device,
                }),
              },
              signal,
            );
          },
          read: (crawlId, readSignal) => client.getCrawlStatus(crawlId, readSignal),
          running: (crawl) => crawl.status === "scraping",
        });

        if (!polled.status) {
          return {
            summary: joinLines(`Crawl ${polled.id}: status unknown`, [
              `Its status was not read within the wait. Call crawl with id "${polled.id}" and a positive wait_seconds. Do not start it again.`,
            ]),
            id: polled.id,
            status: "unknown",
            finished: false,
            ...(polled.liveViewUrl ? { liveViewUrl: polled.liveViewUrl } : {}),
          };
        }
        return presentCrawl(polled.id, polled.status, polled.finished, offset);
      });
    },

    async map(input, callInput) {
      cloudOnly("map", input.mode);
      const call = resolveCall(callInput);
      return call.withCloudClient(async (client) => {
        const result = await client.mapApp(
          {
            url: input.url,
            ...defined({ search: input.search, limit: input.limit }),
          },
          call.signal,
        );
        const shown = result.links.slice(0, LIMITS.listLines);
        return {
          summary: joinLines(
            `${result.links.length} known screens for ${input.url} (${result.coverage.recorded} from your runs, ${result.coverage.base} from the base map)`,
            [
              result.message,
              ...shown.map((link) => `- ${link.url}${link.title ? ` | ${link.title}` : ""}`),
              result.links.length > shown.length && `... ${result.links.length - shown.length} more; narrow them with search.`,
            ],
          ),
          url: input.url,
          links: result.links,
          coverage: result.coverage,
          ...(result.message ? { message: result.message } : {}),
        };
      });
    },

    async search(input, callInput) {
      cloudOnly("search", input.mode);
      const call = resolveCall(callInput);
      const { signal } = call;
      return call.withCloudClient(async (client) => {
        const polled = await pollTask<CloudSearchStatus>({
          id: input.id,
          tool: "search",
          label: "Search",
          taskKind: "search",
          deviceId: input.device,
          onTaskUpdate: call.onTaskUpdate,
          extractLive: (search) => ({ status: search.status, liveViewUrl: search.liveViewUrl }),
          waitSeconds: input.wait_seconds,
          intervalMs: taskPollIntervalMs,
          signal,
          now,
          sleep,
          start: async () => {
            if (!input.query || !input.app) {
              throw new Error("Pass query and app to start a search, or id to read a search already started.");
            }
            return client.startSearch(
              {
                query: input.query,
                app: input.app,
                ...defined({ limit: input.limit, device: input.device }),
              },
              signal,
            );
          },
          read: (searchId, readSignal) => client.getSearchStatus(searchId, readSignal),
          running: (search) => search.status === "processing",
        });

        if (!polled.status) {
          return {
            summary: joinLines(`Search ${polled.id}: status unknown`, [
              `Its status was not read within the wait. Call search with id "${polled.id}" and a positive wait_seconds. Do not start it again.`,
            ]),
            id: polled.id,
            status: "unknown",
            finished: false,
            ...(polled.liveViewUrl ? { liveViewUrl: polled.liveViewUrl } : {}),
          };
        }
        return presentSearch(polled.id, polled.status, polled.finished);
      });
    },

    async account(input, callInput) {
      cloudOnly("account", input.mode);
      const call = resolveCall(callInput);
      const { signal } = call;
      switch (input.action) {
        case "connect_phone": {
          const chosen = need(input.platform, "platform (iphone or android)", "connect_phone");
          const guide = CONNECT_STEPS[chosen];
          const label = chosen === "iphone" ? "iPhone" : "Android phone";
          return {
            summary: joinLines(`Connect your own ${label} to Lusor`, [
              `start here: ${guide.link}`,
              `full guide: ${guide.guide}`,
              "needs:",
              ...guide.needs.map((line) => `- ${line}`),
              "steps:",
              ...guide.steps.map((line, index) => `${index + 1}. ${line}`),
              "Connecting your own phone is free and changes nothing on the plan. Once connected, devices lists it.",
              `Without a phone to connect, you can add a Lusor Phone in the Lusor web app (${PHONES_DASHBOARD_URL}).`,
            ]),
            action: "connect_phone",
            platform: chosen,
            link: guide.link,
            guide: guide.guide,
            needs: [...guide.needs],
            steps: [...guide.steps],
          };
        }

        case "balance": {
          return call.withCloudClient(async (client) => {
            const [me, plan] = await Promise.all([client.getMe(signal), client.getBillingPlan(signal)]);
            const workspaceId = me.workspaceId ?? undefined;
            const workspace = workspaceId ? await client.getWorkspace(workspaceId, signal) : undefined;
            return {
              summary: joinLines(`${capitalize(plan.plan)} plan, ${plan.creditsRemaining} credits left`, [
                workspace
                  ? `workspace: ${workspace.name} | id ${workspace.workspaceId}`
                  : workspaceId
                    ? `workspace id: ${workspaceId}`
                    : "workspace: none bound to this key",
                `plan: ${plan.plan}`,
                `credits left: ${plan.creditsRemaining}`,
                `Add credits or change the plan in the Lusor app: ${APP_URL}`,
              ]),
              action: "balance",
              ...(workspaceId ? { workspaceId } : {}),
              ...(workspace?.name ? { workspaceName: workspace.name } : {}),
              plan: plan.plan,
              creditsRemaining: plan.creditsRemaining,
            };
          });
        }

        case "catalog": {
          return call.withCloudClient(async (client) => {
            const apps = await client.listCatalogApps(signal);
            const words = input.search?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
            const matches = apps.filter((app) => {
              const haystack = [app.display_name, app.package, app.developer, app.category].filter(Boolean).join(" ").toLowerCase();
              return words.every((word) => haystack.includes(word));
            });
            const shown = matches.slice(0, LIMITS.listLines);
            return {
              summary: joinLines(`${matches.length} catalog apps${input.search ? ` matching "${input.search}"` : ""}`, [
                ...shown.map(
                  (app) =>
                    `- ${app.display_name} | ${app.package}${app.category ? ` | ${app.category}` : ""}${app.versionName ? ` | ${app.versionName}` : ""}`,
                ),
                matches.length > shown.length && `... ${matches.length - shown.length} more; narrow them with search.`,
                matches.length > 0 && 'Install one on a Lusor Phone with account action "install_app", app_id, and device_id.',
              ]),
              action: "catalog",
              apps: matches.map((app) => ({
                package: app.package,
                name: app.display_name,
                ...(app.developer ? { developer: app.developer } : {}),
                ...(app.category ? { category: app.category } : {}),
                ...(app.versionName ? { version: app.versionName } : {}),
              })),
            };
          });
        }

        case "installs": {
          const deviceId = need(input.device_id, "device_id", "installs");
          return call.withCloudClient(async (client) => {
            const workspaceId = await boundWorkspace(client, signal);
            const list = await client.listDeviceInstalls(workspaceId, deviceId, signal);
            const shown = list.slice(0, 50);
            return {
              summary: joinLines(`${list.length} app installs on phone ${deviceId}`, [
                ...shown.map(installLine),
                list.length > shown.length && `... ${list.length - shown.length} older installs not shown.`,
              ]),
              action: "installs",
              deviceId,
              installs: list.map(installData),
            };
          });
        }

        case "install_app": {
          const deviceId = need(input.device_id, "device_id", "install_app");
          const wanted = need(input.app_id, "app_id", "install_app").trim();
          return call.withCloudClient(async (client) => {
            const [workspaceId, apps] = await Promise.all([boundWorkspace(client, signal), client.listCatalogApps(signal)]);
            const app =
              apps.find((candidate) => candidate.package === wanted) ??
              apps.find((candidate) => candidate.display_name.toLowerCase() === wanted.toLowerCase());
            if (!app) {
              const near = apps
                .filter((candidate) => `${candidate.display_name} ${candidate.package}`.toLowerCase().includes(wanted.toLowerCase()))
                .slice(0, 10)
                .map((candidate) => `${candidate.display_name} (${candidate.package})`);
              throw new Error(
                `${wanted} is not in the Lusor app catalog.${near.length ? ` Close matches: ${near.join("; ")}.` : ""} Run account action "catalog" to list apps.`,
              );
            }
            const install = await client.installCatalogApp(workspaceId, deviceId, app.package, randomUUID(), signal);
            return {
              summary: joinLines(`Installing ${app.display_name} on phone ${deviceId}: ${install.status}`, [
                installLine(install),
                `Check progress with account action "installs" and device_id "${deviceId}". Do not start the same install again.`,
              ]),
              action: "install_app",
              deviceId,
              installs: [installData(install)],
            };
          });
        }

        case "add_phone":
        case "remove_phone":
        case "wipe_phone":
          return dashboardPhonesHandoff(input.action);

        default: {
          const _exhaustive: never = input.action;
          throw new Error(`Unsupported account action: ${String(_exhaustive)}`);
        }
      }
    },
  };
}
