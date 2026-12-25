import type { SessionEntry } from "@earendil-works/pi-coding-agent";
import { APP_NAMES } from "@lusor/format";
import type { EgressKeep } from "@lusor/local/egress";
import { createHash } from "node:crypto";
import { cleanTask } from "@lusor/local/failed-call-judge";
import type { TypedTaskCheck } from "@lusor/local/typed-task";
import type { MemoryEntryMeta, MemoryEntryData } from "./contracts.js";
import { RESERVED_ROW_COLUMNS } from "./answers.js";

export function buildMemoryEntries(
  store: Map<string, unknown>,
  restoredMeta: Record<string, MemoryEntryMeta>,
  restoredValueKeys: Record<string, string>,
  iterations: number,
  lastSnapshotId: string | null,
): Record<string, MemoryEntryData> {
  const now = new Date().toISOString();
  const result: Record<string, MemoryEntryData> = {};
  for (const [key, value] of store.entries()) {
    const meta = restoredMeta[key];
    let unchanged = false;
    if (meta && key in restoredValueKeys) {
      try {
        unchanged = restoredValueKeys[key] === JSON.stringify(value);
      } catch {
      }
    }
    if (unchanged && meta) {
      result[key] = {
        value,
        snapshot_id: meta.snapshot_id,
        iteration: meta.iteration,
        updated_at: meta.updated_at,
      };
    } else {
      result[key] = {
        value,
        snapshot_id: lastSnapshotId,
        iteration: iterations,
        updated_at: now,
      };
    }
  }
  return result;
}

export function journalHasSecretExposure(
  entries: ReadonlyArray<SessionEntry>,
): boolean {
  return entries.some((entry) => {
    if (
      entry.type === "custom" &&
      (entry.customType === "mobile-use-secret-typed" ||
        entry.customType === "mobile-use-secret-ambiguous" ||
        entry.customType === "mobile-use-secret-minted")
    ) {
      return true;
    }
    if (
      entry.type === "message" &&
      entry.message.role === "toolResult" &&
      entry.message.toolName === "request_secret"
    ) {
      const details = entry.message.details as
        | { ok?: boolean; waiting?: boolean; correlation_id?: string }
        | undefined;
      return (
        details?.ok === true &&
        details.waiting === true &&
        typeof details.correlation_id === "string" &&
        details.correlation_id.length > 0
      );
    }
    return false;
  });
}

/**
 * The completion payload's protocol fields, by PATH: status values and per-row status are read by the Rust worker
 * and the UI, so a registered value equal to one of them must never rewrite it. Everything else in the payload is user data.
 */
export const COMPLETION_PROTOCOL: EgressKeep = (path) =>
  (path.length === 1 && (path[0] === "status" || path[0] === "failure_class" || path[0] === "output_mode")) ||
  (path.length === 3 && path[0] === "extractions" && path[2] === "lusor_status");
const DETAILS_MODEL_NUMBERS: EgressKeep = (path) => path[0] === "answer" || path[0] === "rows";
const PROGRESS_MODEL_NUMBERS: EgressKeep = (path) => path[0] === "list" && path[2] === "value";
export const COMPLETION_MODEL_NUMBERS: EgressKeep = (path) =>
  path[0] === "answer" || path[0] === "extractions" || (path[0] === "memory_state" && path[2] === "value");
export const rowKey = (table: string): EgressKeep => (path) =>
  path.length === 3 && path[0] === table && !RESERVED_ROW_COLUMNS.has(path[2]);
export const COMPLETION_MODEL_KEYS: EgressKeep = (path) =>
  rowKey("extractions")(path) || (path.length === 2 && path[0] === "memory_state" && path[1] !== "pending_action") ||
  (path.length > 1 && path[0] === "answer");
export const EVENT_MODEL_NUMBERS: EgressKeep = (path) =>
  path[0] === "args" || DETAILS_MODEL_NUMBERS(path) ||
  (path[0] === "result_data" && DETAILS_MODEL_NUMBERS(path.slice(1))) ||
  (path[0] === "progress" && PROGRESS_MODEL_NUMBERS(path.slice(1)));
export const ENTRY_MODEL_NUMBERS: EgressKeep = (path) =>
  path[0] === "message" && (path[1] === "content" || (path[1] === "details" && DETAILS_MODEL_NUMBERS(path.slice(2))));
const TOOL_RESULT_ENTRY = "mobile-use-tool-result";
export const TYPED_TASK_ONCE_ENTRY = "lusor-typed-task-once";
export const SEND_REFUSAL_ENTRY = "lusor-send-refusal";

export type SendRefusalJournalEntry =
  | { kind: "refused"; screen: string }
  | { kind: "approved"; screen: string }
  | { kind: "consumed" }
  | { kind: "cleared" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function unconsumedRefusedSendScreen(entries: ReadonlyArray<unknown>): string | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (!isRecord(entry) || entry.type !== "custom" || entry.customType !== SEND_REFUSAL_ENTRY) continue;
    const data = entry.data;
    if (!isRecord(data) || typeof data.kind !== "string") continue;
    if (data.kind === "consumed" || data.kind === "cleared") return null;
    if ((data.kind === "refused" || data.kind === "approved") && typeof data.screen === "string" && data.screen.trim()) {
      return data.screen;
    }
  }
  return null;
}

function userMessageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .flatMap((block) => (isRecord(block) && block.type === "text" && typeof block.text === "string" ? [block.text] : []))
    .join("\n");
}

export function firstUserTaskFromJournal(entries: ReadonlyArray<unknown>): string {
  for (const entry of entries) {
    if (!isRecord(entry) || entry.type !== "message" || !isRecord(entry.message)) continue;
    if (entry.message.role !== "user") continue;
    const raw = userMessageText(entry.message.content);
    if (!raw || raw.startsWith("[Lusor] ") || raw.startsWith("[STEERING FROM USER]")) continue;
    const task = cleanTask(raw);
    if (task) return task;
  }
  return "";
}

export function resumedFromParkedHuman(entries: ReadonlyArray<unknown>): boolean {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (!isRecord(entry)) continue;
    if (entry.type === "custom" && entry.customType === TOOL_RESULT_ENTRY && isRecord(entry.data)) {
      const details = isRecord(entry.data.details) ? entry.data.details : null;
      if (entry.data.tool === "done" && details?.accepted === true) return false;
    }
    if (entry.type !== "message" || !isRecord(entry.message)) continue;
    if (entry.message.role === "user") return false;
    if (entry.message.role === "toolResult" && entry.message.toolName === "request_human") {
      const details = isRecord(entry.message.details) ? entry.message.details : null;
      if (details?.waiting === true) return true;
    }
  }
  return false;
}
export const typedTaskHash = (task: string): string => createHash("sha256").update(task).digest("hex").slice(0, 16);
export function restoreTypedTaskOnce(check: TypedTaskCheck | null, entries: ReadonlyArray<SessionEntry>, taskKey?: string | null): void {
  if (!check?.applies) return;
  const want = taskKey || typedTaskHash(check.task);
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i]!;
    if (entry.type !== "custom") continue;
    const data = entry.data as { tool?: unknown; details?: { accepted?: unknown }; reset?: unknown; task_hash?: unknown; marks?: unknown } | undefined;
    if (entry.customType === TOOL_RESULT_ENTRY && data?.tool === "done" && data.details?.accepted === true) return;
    if (entry.customType !== TYPED_TASK_ONCE_ENTRY) continue;
    if (data?.reset === true) return;
    if (data?.task_hash === want && Array.isArray(data.marks)) check.restoreOnce(data.marks.filter((m): m is string => typeof m === "string"));
  }
}
export function parkedTypedTask(entries: ReadonlyArray<SessionEntry>): { task: string; hash: string } | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i]!;
    if (entry.type !== "custom") continue;
    const data = entry.data as { tool?: unknown; details?: { accepted?: unknown }; reset?: unknown; resumed?: unknown; parked?: unknown; task?: unknown; task_hash?: unknown } | undefined;
    if (entry.customType === TOOL_RESULT_ENTRY && data?.tool === "done" && data.details?.accepted === true) return null;
    if (entry.customType !== TYPED_TASK_ONCE_ENTRY) continue;
    if (data?.reset === true || data?.resumed === true) return null;
    if (data?.parked === true && typeof data.task === "string" && data.task.length > 0) {
      return { task: data.task, hash: typeof data.task_hash === "string" && data.task_hash.length > 0 ? data.task_hash : typedTaskHash(data.task) };
    }
  }
  return null;
}
export const journalNumbers = (type: string, data: unknown): EgressKeep | undefined => {
  if (type !== TOOL_RESULT_ENTRY) return undefined;
  const cell = (data as { tool?: unknown } | null | undefined)?.tool === "memory_write";
  return (path) => path[0] === "details" && (cell ? path[1] === "value" : DETAILS_MODEL_NUMBERS(path.slice(1)));
};
export const ALL_MODEL_NUMBERS: EgressKeep = () => true;
export const LEDGER_MODEL_NUMBERS: EgressKeep = (path) => path[0] === "cells" && path[2] === "value";
/**
 * A typed secret's vault lookup id and revision are protocol: a restart re-resolves the registry from them. A
 * value equal to part of its own id (a password equal to its field name) must not rewrite them, or the rebuild fails.
 * Only these two fields of this one trusted entry type are kept; every other field is filtered as usual.
 */
export const TYPED_SECRET_ENTRY = "mobile-use-secret-typed";
export const TYPED_SECRET_DATA: EgressKeep = (path) => path.length === 1 && (path[0] === "secret_id" || path[0] === "revision");
export const TYPED_SECRET_ENTRY_DATA: EgressKeep = (path) => path.length === 2 && path[0] === "data" && TYPED_SECRET_DATA([path[1]]);
export const TASK_APP_ENTRY = "mobile-use-task-app";
export const TASK_START_ENTRY = "mobile-use-task-start";
export const CALLER_APPS = new Set([...["chatgpt", "claude", "gemini", "perplexity"].map((n) => APP_NAMES[n]!.android), "ai.x.grok"]);
const GENERIC_PACKAGE_WORDS = new Set(["android", "apps", "mobile", "client", "google", "microsoft", "samsung", "office",
  "editors", "music", "video", "lite"]);
export function taskNamesApp(task: string, pkg: string): boolean {
  const text = task.toLowerCase(), id = pkg.toLowerCase();
  if (text.includes(id)) return true;
  const names = Object.entries(APP_NAMES).filter(([, ids]) => ids.android.toLowerCase() === id).map(([n]) => n.replace(/-/g, " "))
    .filter((n) => n.length >= 3);
  const words = id.split(".").slice(1).filter((w) => w.length >= 4 && /^[a-z]+$/.test(w) && !GENERIC_PACKAGE_WORDS.has(w));
  return [...names, ...words].some((n) => new RegExp(`(?<![\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(text));
}
