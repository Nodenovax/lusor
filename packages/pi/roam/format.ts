import type { JsonValue } from "./types.ts";

export const LIMITS = {
  markdown: 20_000,
  output: 8_000,
  json: 8_000,
  crawlPage: 4_000,
  crawlTotal: 24_000,
  listLines: 200,
} as const;

const DATA_URL = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/is;
const RAW_PICTURE = /^(iVBORw0KGgo|\/9j\/)[A-Za-z0-9+/=]{100,}$/;

const CATALOG_ONLY =
  "Catalog installs work on Lusor Phones only. On your own phone, ask the agent tool to install the app from the app store.";

const ERROR_HINTS: Readonly<Record<string, string>> = {
  credits_exhausted: "The workspace is out of credits. Add credits or upgrade the plan in the Lusor app; do not retry.",
  billing_required: "This phone is not covered by a paid plan. Check the plan in the Lusor app; do not retry.",
  device_busy: "The phone is busy with another task. Wait for it or stop it, then try again.",
  task_running: "The task is still running a turn. Read it by its id and wait for it to finish.",
  device_required: "The workspace has several phones: pass device with a phone id from devices.",
  unknown_device: "No phone in this workspace has that id: list them with devices.",
  no_device: "The workspace has no phone to run this on. Pair one in the Lusor app first.",
  dispatch_outcome_unknown:
    "The request may already be running on the phone. Do not send it again: check the task by its id.",
  task_dispatch_unknown: "The task start could not be confirmed. Do not send it again: check the task by its id.",
  install_outcome_unknown: 'The install may have started. Check it with account action "installs" before trying again.',
  unsupported_tier: CATALOG_ONLY,
  unsupported_platform: CATALOG_ONLY,
  tier_phone_limit: "The plan has no free phone slot for that many phones. The plan changes in the Lusor app.",
  last_phone: "This is the plan's last Lusor Phone. It cannot be removed here; cancel the plan in the Lusor app.",
  reset_in_progress: "The phone is already being wiped. Do not wipe it again.",
  device_paused: "This Cloud phone is paused. Resume it in the Lusor app before opening live view.",
  device_deleting: "This Cloud phone is being deleted and is no longer available.",
};

const STATUS_HINTS: Readonly<Record<number, string>> = {
  401: "The API key was refused. Check LUSOR_API_KEY.",
  402: "The workspace cannot pay for this run. Check credits and plan in the Lusor app; do not retry.",
  403: "This API key may not do that.",
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n... [${text.length - max} more characters not shown]`;
}

export function formatJson(value: unknown, max: number = LIMITS.json): string {
  return clip(typeof value === "string" ? value : JSON.stringify(value, null, 2), max);
}

export function creditsLine(value: number | undefined): string | undefined {
  return value === undefined ? undefined : `credits used: ${value}`;
}

export function sanitizeSecret(text: string, secret: string | undefined): string {
  const trimmed = secret?.trim();
  if (!trimmed) return text;
  return text.split(trimmed).join("[REDACTED]");
}

export function isPicture(value: string): boolean {
  return DATA_URL.test(value) || RAW_PICTURE.test(value);
}

export function filterPictureLinks(values: readonly string[] | undefined): string[] | undefined {
  const kept = values?.filter((value) => !isPicture(value));
  return kept && kept.length > 0 ? kept : undefined;
}

export function toJsonValue(value: unknown): JsonValue {
  if (value === null || typeof value === "boolean" || typeof value === "string") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : String(value);
  if (Array.isArray(value)) return value.map((item) => toJsonValue(item));
  if (isRecord(value)) {
    const out: { [key: string]: JsonValue } = {};
    for (const [key, item] of Object.entries(value)) {
      if (item !== undefined) out[key] = toJsonValue(item);
    }
    return out;
  }
  return String(value);
}

type Line = string | false | 0 | null | undefined;

export function joinLines(head: string, lines: readonly Line[]): string {
  return [head, ...lines].filter((line): line is string => typeof line === "string" && line.length > 0).join("\n");
}

export type StaleRefInfo = {
  readonly index: number;
  readonly ref?: string;
  readonly expectedSeq?: number;
  readonly currentSeq?: number;
  readonly hasFreshScreen: boolean;
  readonly priorActionsRan: boolean;
};

export function findStaleRef(data: unknown): StaleRefInfo | undefined {
  const isBatch = Array.isArray(data);
  const items = isBatch ? data : [data];
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (!isRecord(item) || item.code !== "stale_ref") continue;
    const screen = isRecord(item.screen) ? item.screen : undefined;
    const currentSeq =
      typeof item.currentSeq === "number" ? item.currentSeq : typeof screen?.seq === "number" ? screen.seq : undefined;
    return {
      index,
      ref: typeof item.ref === "string" ? item.ref : undefined,
      expectedSeq: typeof item.expectedSeq === "number" ? item.expectedSeq : undefined,
      currentSeq,
      hasFreshScreen:
        screen !== undefined &&
        Array.isArray(screen.elements) &&
        screen.elements.some((el) => isRecord(el) && typeof el.ref === "string" && el.ref.length > 0),
      priorActionsRan: isBatch && index > 0,
    };
  }
  return undefined;
}

export function stripInlinePictures(output: string): { text: string; textValue: JsonValue; data: JsonValue } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(output);
  } catch {
    return { text: output, textValue: output, data: output };
  }
  const clean = (value: unknown): JsonValue => {
    if (typeof value === "string") return isPicture(value) ? "(inline image omitted)" : value;
    if (Array.isArray(value)) return value.map((item) => clean(item));
    if (isRecord(value)) {
      const out: { [key: string]: JsonValue } = {};
      for (const [key, item] of Object.entries(value)) {
        if (item !== undefined) out[key] = clean(item);
      }
      return out;
    }
    return toJsonValue(value);
  };
  const data = clean(parsed);
  return { text: JSON.stringify(data), textValue: data, data };
}

export function formatInteractOutput(
  output: { readonly text: string; readonly textValue: JsonValue },
  staleRef: StaleRefInfo | undefined,
  outputLimit: number,
): { text: string; freshRefsVisible: boolean } {
  if (!staleRef) {
    return { text: clip(output.text, outputLimit), freshRefsVisible: false };
  }
  if (output.text.length <= outputLimit) {
    return { text: output.text, freshRefsVisible: staleRef.hasFreshScreen };
  }
  if (Array.isArray(output.textValue) && staleRef.index < output.textValue.length) {
    const staleItem = output.textValue[staleRef.index];
    const staleText = JSON.stringify(staleItem);
    if (staleRef.index > 0) {
      const note = `Earlier direct actions (${staleRef.index}) omitted to keep stale_ref recovery within output limit.`;
      const prioritized = `${note}\n${staleText}`;
      if (prioritized.length <= outputLimit) {
        return { text: prioritized, freshRefsVisible: staleRef.hasFreshScreen };
      }
      if (staleText.length <= outputLimit) {
        return { text: staleText, freshRefsVisible: staleRef.hasFreshScreen };
      }
      return { text: clip(prioritized, outputLimit), freshRefsVisible: false };
    }
    if (output.textValue.length > 1 && staleText.length <= outputLimit) {
      return { text: staleText, freshRefsVisible: staleRef.hasFreshScreen };
    }
  }
  return { text: clip(output.text, outputLimit), freshRefsVisible: false };
}

export function formatApiErrorBody(statusCode: number, body: unknown, secret?: string): string {
  const fields = isRecord(body) ? body : {};
  const code = typeof fields.error === "string" ? fields.error : undefined;
  const rawMessage = typeof fields.message === "string" ? fields.message : typeof body === "string" ? body : undefined;
  const devices = Array.isArray(fields.devices) ? fields.devices.filter((d): d is string => typeof d === "string") : [];
  const hint = (code ? ERROR_HINTS[code] : undefined) ?? STATUS_HINTS[statusCode];
  const text = [
    `Lusor API ${statusCode}${code ? ` ${code}` : ""}${rawMessage ? `: ${clip(rawMessage.trim(), 600)}` : ""}`,
    devices.length > 0 ? `phones: ${devices.slice(0, 20).join(", ")}` : undefined,
    hint,
  ]
    .filter((part): part is string => typeof part === "string" && part.length > 0)
    .join("\n");
  return sanitizeSecret(text, secret);
}
