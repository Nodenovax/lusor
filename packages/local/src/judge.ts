import { resizeImage } from "@earendil-works/pi-coding-agent";
import { randomUUID } from "node:crypto";
import type {
  ClassifierAnswer,
  ClassifierApi,
  ClassifierContext,
  ClassifierFunction,
  ClassifierModel,
  ClassifierQuestion,
  Usage,
} from "@earendil-works/pi-ai";
import { judgeSettings, type ImageHooks } from "./judge-config.js";

type JsonObject = ClassifierContext["state"];

export interface JudgeImage {
  mimeType: string;
  data: string;
}

const IMAGE_WIDTH = 720;
const IMAGE_MAX_BASE64_BYTES = 300_000;

type JudgeCheck = "HARM" | "ASK_HUMAN" | "SCREEN_CHECK" | "ROUTER" | "SEND_CHECK" | "SEND_EXTRACT" | "TRANSFER_READBACK";
export type JudgeMode = "off" | "shadow" | "on";

export function judgeMode(check: JudgeCheck): JudgeMode {
  const value = process.env[`LUSOR_JUDGE_${check}`]?.trim().toLowerCase();
  if (value === "off" || value === "shadow" || value === "on") return value;
  if (check === "SEND_CHECK") return "on";
  if (check === "HARM") return "shadow";
  if (check === "ASK_HUMAN" && process.env.LUSOR_JUDGE_SHADOW === "1") return "shadow";
  return "off";
}

export interface JudgeResult {
  answers: Record<string, ClassifierAnswer>;
  model: string;
  latencyMs: number;
  inputTokens: number | null;
}

export interface JudgeUsage {
  requestId: string;
  purpose: string;
  model: string;
  usage: Usage;
  latencyMs?: number;
  isError?: boolean;
}

export type JudgeUsageSink = (record: JudgeUsage) => void;

export interface JudgePrice { input: number; output: number }

export function judgeUsageCost(modelId: string, usage: Pick<Usage, "input" | "output">, price: JudgePrice = judgeSettings().prices[modelId] ?? { input: 0, output: 0 }): Usage["cost"] {
  const input = ((usage.input ?? 0) * price.input) / 1_000_000;
  const output = ((usage.output ?? 0) * price.output) / 1_000_000;
  return { input, output, cacheRead: 0, cacheWrite: 0, total: input + output };
}

const DEFAULT_TIMEOUT_MS = 3_000;

interface JudgeConfig {
  apiKey: string;
  api: string;
  model: ClassifierModel<ClassifierApi>;
  header: [string, string] | null;
}

function judgeConfig(): JudgeConfig | null {
  const apiKey = process.env.LUSOR_JUDGE_API_KEY?.trim();
  const baseUrl = process.env.LUSOR_JUDGE_BASE_URL?.trim();
  const id = process.env.LUSOR_JUDGE_MODEL?.trim();
  const api = process.env.LUSOR_JUDGE_API?.trim();
  if (!apiKey || !baseUrl || !id || !api) return null;
  const h = /^[ \t]*([A-Za-z0-9-]+):[ \t]*([\x21-\x7e](?:[\x20-\x7e]*[\x21-\x7e])?)[ \t]*$/.exec(process.env.LUSOR_JUDGE_HEADER ?? "");
  const model = {
    type: "classifier",
    id,
    name: id,
    api,
    provider: process.env.LUSOR_JUDGE_PROVIDER?.trim() || "judge",
    baseUrl,
    input: ["text", "image"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 32_000,
  } as ClassifierModel<ClassifierApi>;
  return { apiKey, api, model, header: h ? [h[1]!, h[2]!] : null };
}

export function isJudgeConfigured(): boolean {
  return judgeConfig() !== null;
}

function imageRequest(dataUrl: string, header: [string, string] | null): ImageHooks {
  const ref = randomUUID();
  const format = dataUrl.startsWith("data:image/png;") ? "png" : "jpeg";
  return {
    ...(header ? { headers: { [header[0]]: header[1] } } : {}),
    onPayload: (payload: unknown) => {
      const { state, ...rest } = payload as { state: JsonObject };
      return {
        ...rest,
        state: { image: ref, context: state },
        assets: { [ref]: { type: "image", format, data_base64: dataUrl.slice(dataUrl.indexOf(",") + 1) } },
      };
    },
  };
}

const classifiers = new Map<string, Promise<ClassifierFunction | null>>();
/** pi-ai's classifier for an api id, loaded once; null when pi-ai has none. */
function loadClassifier(api: string): Promise<ClassifierFunction | null> {
  let loaded = classifiers.get(api);
  if (!loaded) {
    loaded = import(`@earendil-works/pi-ai/api/${api}`)
      .then((m: { classify?: unknown }) => (typeof m.classify === "function" ? m.classify as ClassifierFunction : null), () => null);
    classifiers.set(api, loaded);
  }
  return loaded;
}

async function resizeJudgeImage(image: JudgeImage, shortSide = IMAGE_WIDTH, longSide = 1568) {
  const bytes = Buffer.from(image.data, "base64");
  const opts = { maxWidth: longSide, maxHeight: longSide, maxBytes: IMAGE_MAX_BASE64_BYTES };
  let resized = await resizeImage(bytes, image.mimeType, opts);
  if (resized && Math.min(resized.width, resized.height) > shortSide) {
    const landscape = resized.width > resized.height;
    resized = await resizeImage(bytes, image.mimeType, {
      ...opts, maxWidth: landscape ? longSide : shortSide, maxHeight: landscape ? shortSide : longSide,
    });
  }
  return resized && Math.min(resized.width, resized.height) >= 280 ? resized : null;
}

export async function imageDataUrl(image: JudgeImage, gateway: boolean): Promise<string | null> {
  const workerOpts = { maxWidth: IMAGE_WIDTH, maxHeight: 16 * IMAGE_WIDTH, maxBytes: IMAGE_MAX_BASE64_BYTES };
  let resized = gateway ? await resizeJudgeImage(image) : await resizeImage(Buffer.from(image.data, "base64"), image.mimeType, workerOpts);
  const opts = gateway && resized ? { ...workerOpts, maxWidth: resized.width, maxHeight: resized.height } : workerOpts;
  const pngFallback = gateway && resized?.mimeType === "image/png" ? resized : null;
  if (resized && resized.mimeType !== "image/jpeg") {
    resized = await resizeImage(Buffer.from(resized.data, "base64"), resized.mimeType, {
      ...opts,
      maxBytes: Math.min(IMAGE_MAX_BASE64_BYTES, resized.data.length),
    });
  }
  if (resized?.mimeType === "image/jpeg" && (!gateway || Math.min(resized.width, resized.height) >= 280)) return `data:image/jpeg;base64,${resized.data}`;
  return pngFallback ? `data:image/png;base64,${pngFallback.data}` : null;
}

export function timeoutMs(override?: number): number {
  if (override !== undefined) return override;
  const env = Number(process.env.LUSOR_JUDGE_TIMEOUT_MS);
  return Number.isFinite(env) && env > 0 ? env : DEFAULT_TIMEOUT_MS;
}

function errorKind(message: string | undefined, stopReason: string): string {
  if (stopReason === "aborted") return "aborted";
  if (!message) return stopReason;
  if (/timed out/i.test(message)) return "timeout";
  const status = message.match(/\((\d{3})\)/);
  return status ? `http_${status[1]}` : stopReason;
}

/**
 * Log-safe projection of the answers: numbers and choice ids only. A choice
 * that is not one of its question's criteria keys is logged as "invalid"
 * (the service could return arbitrary text).
 */
function answerSummary(
  answers: Record<string, ClassifierAnswer>,
  questions: Record<string, ClassifierQuestion>,
): Record<string, number | string> {
  const out: Record<string, number | string> = {};
  for (const [id, a] of Object.entries(answers)) {
    if (a.type === "bool") out[id] = Number(a.probability.toFixed(3));
    else if (a.type === "score") out[id] = Number(a.score.toFixed(3));
    else {
      const q = questions[id];
      out[id] = q?.type === "choice" && Object.hasOwn(q.criteria, a.choice) ? a.choice : "invalid";
    }
  }
  return out;
}

export type Tokens = { input: number; output: number };

export function usageFromBody(body: unknown): Tokens | undefined {
  const rec = (v: unknown): Record<string, unknown> | undefined =>
    v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
  const top = rec(body);
  const result = rec(top?.result);
  const usage = rec(result?.usage) ?? rec(rec(result?.result)?.usage) ?? rec(top?.usage);
  if (!usage || (usage.input_tokens === undefined && usage.output_tokens === undefined)) return undefined;
  const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
  return { input: count(usage.input_tokens), output: count(usage.output_tokens) };
}

export function reportUsage(
  purpose: string,
  { id: modelId, provider }: { id: string; provider: string },
  reported: Tokens | undefined,
  requestId: string,
  sink: JudgeUsageSink | null,
  meta: { latencyMs: number; isError: boolean },
): Record<string, unknown> {
  if (!reported) return {};
  const unpriced = !Object.hasOwn(judgeSettings().prices, modelId);
  const usage: Usage = {
    input: reported.input,
    output: reported.output,
    cacheRead: 0,
    cacheWrite: 0,
    totalTokens: reported.input + reported.output,
    cost: judgeUsageCost(modelId, reported),
    ...({ provider, model: modelId } as object),
  };
  const fields: Record<string, unknown> = {
    input_tokens: usage.input,
    output_tokens: usage.output,
    cost_usd: usage.cost.total,
    request_id: requestId,
    ...(unpriced ? { unpriced: true } : {}),
  };
  try {
    sink?.({ requestId, purpose, model: modelId, usage, ...meta });
  } catch {
    fields.usage_sink_error = true;
  }
  return fields;
}

export async function judge(
  purpose: string,
  questions: Record<string, ClassifierQuestion>,
  state: JsonObject,
  opts: {
    signal?: AbortSignal;
    timeoutMs?: number;
    logFields?: Record<string, unknown>;
    image?: JudgeImage;
    mayDispatch?: () => boolean;
    onUsage: JudgeUsageSink | null;
  },
): Promise<JudgeResult | null> {
  const config = judgeConfig();
  const started = Date.now();
  const log = (fields: Record<string, unknown>) =>
    console.log(
      `[judge] ${JSON.stringify({ judge: purpose, model: config?.model.id ?? null, ...(opts.image ? { image: true } : {}), ...opts.logFields, ...fields })}`,
    );
  const { transport } = judgeSettings();
  const own = config && transport?.api === config.api ? transport : null;
  const classify = config ? own?.classify ?? (await loadClassifier(config.api)) : null;
  if (!config || !classify) {
    log({ ok: false, error: "not_configured" });
    return null;
  }
  const { apiKey, model } = config;
  let blocked = false;
  try {
    let hooks: ImageHooks = {};
    if (opts.image) {
      let image: ImageHooks | null;
      if (own) image = await own.image(model, opts.image);
      else {
        const dataUrl = await imageDataUrl(opts.image, true);
        image = dataUrl ? imageRequest(dataUrl, config.header) : null;
      }
      if (!image) {
        log({ ok: false, latency_ms: Date.now() - started, error: "image_unreadable" });
        return null;
      }
      hooks = image;
    }
    const { mayDispatch } = opts;
    if (mayDispatch) {
      const send = hooks.fetch ?? globalThis.fetch;
      hooks.fetch = ((input: Parameters<typeof globalThis.fetch>[0], init?: RequestInit) => {
        if (mayDispatch()) return send(input, init);
        blocked = true;
        return Promise.reject(new Error("dispatch_blocked"));
      }) as typeof globalThis.fetch;
    }
    let requestId: string | undefined;
    let bodyUsage: Promise<Tokens | undefined> = Promise.resolve(undefined);
    const dispatch = hooks.fetch ?? globalThis.fetch;
    hooks.fetch = (async (input: Parameters<typeof globalThis.fetch>[0], init?: RequestInit) => {
      const response = await dispatch(input, init);
      requestId = own?.requestId(response);
      bodyUsage = response.clone().json().then(usageFromBody, () => undefined);
      return response;
    }) as typeof globalThis.fetch;
    const result = await classify(model, { state, questions }, {
      apiKey,
      signal: opts.signal,
      timeoutMs: timeoutMs(opts.timeoutMs),
      maxRetries: 0,
      ...hooks,
    });
    const latencyMs = Date.now() - started;
    const reported = await bodyUsage;
    const billed = reportUsage(purpose, { id: model.id, provider: model.provider }, reported, requestId ?? randomUUID(), opts.onUsage,
      { latencyMs, isError: result.stopReason !== "stop" });
    if (result.stopReason !== "stop") {
      log({ ok: false, latency_ms: latencyMs, ...billed, error: blocked ? "dispatch_blocked" : errorKind(result.errorMessage, result.stopReason) });
      return null;
    }
    const inputTokens = reported?.input ?? null;
    log({ ok: true, latency_ms: latencyMs, input_tokens: inputTokens, ...billed, answers: answerSummary(result.answers, questions) });
    return { answers: result.answers, model: model.id, latencyMs, inputTokens };
  } catch (error) {
    log({ ok: false, latency_ms: Date.now() - started, error: blocked ? "dispatch_blocked" : "exception" });
    return null;
  }
}

/**
 * One extraction field: what to read, typed. The model returns its value, or null with `p_null` when the
 * input does not hold it.
 */
export interface ExtractField {
  type: "text" | "number" | "date" | "time" | "boolean";
  instructions: string;
}
export interface ExtractAnswer {
  value: string | number | boolean | null;
  pNull: number | null;
  confidence: number | null;
  span: [number, number] | null;
}
export interface ExtractResult {
  answers: Record<string, ExtractAnswer>;
  model: string;
  latencyMs: number;
  inputTokens: number | null;
}

interface ExtractOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  logFields?: Record<string, unknown>;
  image?: JudgeImage;
  onUsage: JudgeUsageSink | null;
  onFailure?: (error: string) => void;
}
export type ExtractFn = (purpose: string, fields: Record<string, ExtractField>, state: string, opts: ExtractOptions) => Promise<ExtractResult | null>;

export const extract: ExtractFn = (purpose, fields, state, opts) => {
  const run = judgeSettings().transport?.extract;
  if (run) return run(purpose, fields, state, opts);
  opts.onFailure?.("not_configured");
  console.log(`[judge] ${JSON.stringify({ judge: purpose, model: null, ...(opts.image ? { image: true } : {}), ...opts.logFields, ok: false, error: "not_configured" })}`);
  return Promise.resolve(null);
};
