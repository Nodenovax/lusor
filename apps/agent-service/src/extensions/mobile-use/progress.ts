import * as path from "path";
import { EGRESS_FAILED } from "@lusor/local/egress";
import { sessionChannel } from "../../session-channel.js";
import { scriptKeyOf } from "../device-tools.js";
import { withoutJunkLedgerRows } from "@lusor/local/row-grounding";
import { shapeResultTable } from "@lusor/local/result-table";
import type { MemoryEntryMeta, ProgressCursorState } from "./contracts.js";
import { ALL_MODEL_NUMBERS, LEDGER_MODEL_NUMBERS, rowKey } from "./journal.js";
import { type ProgressCellInput, coerceScalar, type ProgressFieldInput } from "./arguments.js";
import { partialOutputs, type PartialOutput } from "./registry.js";
import { RESERVED_ROW_COLUMNS } from "./answers.js";
import type { MobileSession } from "./session.js";

export function createProgress(mobile: MobileSession) {
  const {
    config, egressText, egressDeep, memoryState, console, ledgerState, egress, toolCallContext,
    journal,
  } = mobile;

  const restoredMeta: Record<string, MemoryEntryMeta> =
    mobile.restoredState?.memory_entry_metadata ?? {};
  const restoredValueKeys: Record<string, string> = {};
  if (mobile.restoredState?.memory_snapshot) {
    for (const [k, v] of Object.entries(mobile.restoredState.memory_snapshot)) {
      try {
        restoredValueKeys[k] = JSON.stringify(v);
      } catch {
      }
    }
  }

  const NO_SESSION_CHANNEL = "no session channel registered";

  async function writeMemoryToDurableState(key: string, value: unknown, iteration: number): Promise<boolean> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await sessionChannel().writeMemory({ sessionId: config.session_id, controlUrl: config.control_url }, {
        key: egressText(key) ?? EGRESS_FAILED,
        value: egressDeep(value, EGRESS_FAILED, undefined, undefined, ALL_MODEL_NUMBERS),
        snapshot_id: memoryState.lastSnapshotId ?? null,
        iteration,
      }, controller.signal);
      if (!resp.ok) {
        console.warn(`[mobile-use] Memory field write HTTP error for key '${key}': ${resp.status} ${resp.statusText}`);
        return false;
      }
      return true;
    } catch (e) {
      if (e instanceof Error && e.message === NO_SESSION_CHANNEL) return false;
      throw e;
    } finally {
      clearTimeout(timeout);
    }
  }

  function appendLedgerLine(cursor: ProgressCursorState | null, cells: ProgressCellInput[]): void {
    const p = ledgerState.path;
    if (!p) return;
    const safe = egressDeep<{ ts: string; iteration: number; cursor: unknown; cells: unknown } | null>(
      { ts: new Date().toISOString(), iteration: mobile.iterations, cursor, cells }, null, undefined, undefined, LEDGER_MODEL_NUMBERS);
    if (safe === null) return;
    const safeLine = JSON.stringify(safe) + "\n";
    ledgerState.writeChain = ledgerState.writeChain
      .then(() => require("node:fs").promises.appendFile(p, safeLine, "utf-8"))
      .catch((e: unknown) => console.warn("[mobile-use] ledger append failed:", e));
  }

  function markLedgerRunBoundary(reason: "done_accepted" | "stopped" = "done_accepted"): void {
    const p = ledgerState.path;
    if (p) {
      const line = JSON.stringify({
        type: "run_boundary",
        ts: new Date().toISOString(),
        iteration: mobile.iterations,
        reason,
      }) + "\n";
      ledgerState.writeChain = ledgerState.writeChain
        .then(() => require("node:fs").promises.appendFile(p, line, "utf-8"))
        .catch((e: unknown) => console.warn("[mobile-use] ledger boundary append failed:", e));
    }
    ledgerState.cells = [];
    ledgerState.cursor = null;
  }

  function loadLedgerFromDisk(): void {
    ledgerState.cells = [];
    ledgerState.cursor = null;
    if (!ledgerState.path) return;
    let raw: string;
    try {
      raw = require("node:fs").readFileSync(ledgerState.path, "utf-8");
    } catch {
      return;
    }
    let restoredLines = 0;
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const entry = JSON.parse(trimmed) as { type?: unknown; cursor?: unknown; cells?: unknown };
        if (entry.type === "run_boundary") {
          ledgerState.cells = [];
          ledgerState.cursor = null;
          restoredLines++;
          continue;
        }
        const cursor = entry.cursor as Record<string, unknown> | null | undefined;
        if (cursor && typeof cursor === "object" && typeof cursor.next === "string" && cursor.next.length > 0) {
          ledgerState.cursor = {
            aim: typeof cursor.aim === "number" ? cursor.aim : null,
            processed: typeof cursor.processed === "number" ? cursor.processed : null,
            last: typeof cursor.last === "string" ? cursor.last : null,
            next: cursor.next,
          };
        }
        if (Array.isArray(entry.cells)) {
          for (const c of entry.cells) {
            const cell = c as Record<string, unknown> | null;
            if (cell && typeof cell === "object" && typeof cell.row === "string" && typeof cell.column === "string") {
              ledgerState.cells.push({ row: cell.row, column: cell.column, value: coerceScalar(cell.value) });
            }
          }
        }
        restoredLines++;
      } catch {
      }
    }
    if (restoredLines > 0) {
      console.info(
        `[mobile-use] progress ledger restored from ${ledgerState.path} — ${restoredLines} line(s), ${ledgerState.cells.length} cell(s), cursor=${ledgerState.cursor ? `'${egress.scrub(ledgerState.cursor.next).slice(0, 80)}'` : "none"}`,
      );
    }
  }

  function assembleLedgerRows(): Array<{ id: string; row: Record<string, unknown> }> {
    const byRow = new Map<string, Record<string, unknown>>();
    for (const cell of ledgerState.cells) {
      let rowObj = byRow.get(cell.row);
      if (!rowObj) {
        rowObj = { row: cell.row };
        byRow.set(cell.row, rowObj);
      }
      rowObj[cell.column] = cell.value;
    }
    for (const row of byRow.values()) if (row.lusor_status_note === null || row.lusor_status_note === "") delete row.lusor_status_note;
    const out: Array<{ id: string; row: Record<string, unknown> }> = [];
    for (const [id, row] of byRow.entries()) {
      if (!("lusor_status" in row)) row.lusor_status = "succeeded";
      out.push({ id, row });
    }
    return out;
  }

  partialOutputs.set(config.session_id, (cause) => {
    const rows = withoutJunkLedgerRows(assembleLedgerRows(), [], mobile.readEvidence).map(({ row }) => ({ ...row, lusor_status: "partial" }));
    if (rows.length === 0) return null;
    const summary = `Partial: found ${rows.length} item(s) before it was stopped${cause ? ` (${cause})` : ""}.`;
    const table = shapeResultTable(egress.project({ title: "Partial results", summary, rows }));
    const output = egressDeep<PartialOutput | null>({
      rows: table.rows,
      columns: table.columns.map((c) => c.key),
      labels: table.columns.map((c) => c.label),
      kind: table.kind,
      title: table.title ?? null,
      summary,
    }, null, undefined, undefined, (p) => p[0] === "rows", rowKey("rows"));
    markLedgerRunBoundary("stopped");
    return output;
  });

  function resolveLedgerPath(sessionFile: string | undefined): void {
    ledgerState.path = sessionFile
      ? path.join(path.dirname(sessionFile), "progress-ledger.jsonl")
      : path.join(`/tmp/mobile-use-${config.session_id || "unknown"}`, "progress-ledger.jsonl");
    try {
      require("node:fs").mkdirSync(path.dirname(ledgerState.path), { recursive: true });
    } catch (e) {
      console.warn("[mobile-use] ledger dir mkdir failed:", e);
    }
  }

  const ORDINAL_KEY = /^(#|i|n|no|nr|num|number|idx|index|rank|pos|position|order|(row|item)[_ ]?(no|nr|num|number|idx|index))$/i;

  function ordinalKeysFor(modelRow: Record<string, unknown>, ledgerRow: Record<string, unknown>): Set<string> {
    const keys = new Set<string>();
    const id = ledgerRow.row;
    if (typeof id !== "string" || id === "") return keys;
    for (const [k, v] of Object.entries(modelRow)) {
      if (RESERVED_ROW_COLUMNS.has(k.toLowerCase())) continue;
      if (Object.prototype.hasOwnProperty.call(ledgerRow, k)) continue;
      if (!ORDINAL_KEY.test(k.trim())) continue;
      if ((typeof v === "number" || typeof v === "string") && String(v) === id) keys.add(k);
    }
    return keys;
  }

  function repeatsLedgerRow(modelRow: Record<string, unknown>, ledgerRow: Record<string, unknown>): boolean {
    const ordinal = ordinalKeysFor(modelRow, ledgerRow);
    let userCols = 0;
    for (const [k, v] of Object.entries(modelRow)) {
      if (RESERVED_ROW_COLUMNS.has(k.toLowerCase())) continue;
      if (ordinal.has(k)) continue;
      if (!Object.prototype.hasOwnProperty.call(ledgerRow, k)) return false;
      if (v !== ledgerRow[k]) return false;
      userCols += 1;
    }
    return userCols > 0;
  }

  function mergeLedgerAndModelRows(
    ledgerRows: Array<{ id: string; row: Record<string, unknown> }>,
    modelRows: Record<string, unknown>[],
  ): Record<string, unknown>[] {
    const slots = ledgerRows.map((r) => ({ id: r.id, row: r.row, claimed: false }));
    const unmatched: Array<{ index: number; row: Record<string, unknown>; anonymous: boolean }> = [];
    modelRows.forEach((modelRow, index) => {
      const explicitId = typeof modelRow.row === "string" ? modelRow.row : null;
      const idx = explicitId !== null
        ? slots.findIndex((s) => !s.claimed && s.id === explicitId)
        : slots.findIndex((s) => {
            if (s.claimed) return false;
            return Object.values(modelRow).some((v) => typeof v === "string" && v === s.id);
          });
      if (idx >= 0) {
        slots[idx]!.row = modelRow;
        slots[idx]!.claimed = true;
      } else {
        unmatched.push({ index, row: modelRow, anonymous: explicitId === null });
      }
    });

    const merged = new Set<number>();
    for (const u of unmatched) {
      if (!u.anonymous) continue;
      const slot = slots.find((s) => !s.claimed && repeatsLedgerRow(u.row, s.row));
      if (!slot) continue;
      slot.row = { ...slot.row, ...u.row, row: slot.row.row };
      slot.claimed = true;
      merged.add(u.index);
    }
    const extras = unmatched.filter((u) => !merged.has(u.index)).map((u) => u.row);

    if (slots.length === 1 && !slots[0]!.claimed && modelRows.length === 1 && extras.length === 1) {
      const ledgerRow = slots[0]!.row;
      const modelRow = extras[0]!;
      const ledgerUserCols = new Set(
        Object.keys(ledgerRow).filter((k) => !RESERVED_ROW_COLUMNS.has(k.toLowerCase())),
      );
      const sharesUserColumn = Object.keys(modelRow).some(
        (k) => !RESERVED_ROW_COLUMNS.has(k.toLowerCase()) && ledgerUserCols.has(k),
      );
      if (!sharesUserColumn) {
        return [{ ...ledgerRow, ...modelRow }];
      }
    }

    return [...slots.map((s) => s.row), ...extras];
  }

  function dropRepeatedLedgerRows(
    merged: Record<string, unknown>[],
    ledgerRows: Array<{ id: string; row: Record<string, unknown> }>,
    modelRows: Record<string, unknown>[],
    schema: unknown,
  ): Record<string, unknown>[] {
    if (!Array.isArray(schema) || modelRows.length === 0 || ledgerRows.length !== 1) return merged;
    if (modelRows.some((m) => m.row !== undefined && m.row !== null && m.row !== "")) return merged;
    const schemaUserCols = Array.from(new Set(schema.filter(
      (c): c is string =>
        typeof c === "string" && c.trim().length > 0 && !RESERVED_ROW_COLUMNS.has(c.toLowerCase()),
    )));
    if (schemaUserCols.length !== 2) return merged;
    const [nameCol, valueCol] = schemaUserCols as [string, string];
    const untouched = new Set(ledgerRows.map((r) => r.row));
    const isPresent = (v: unknown) => v !== undefined && v !== null && v !== "";
    const label = (s: string) => s.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
    const pairs = modelRows.flatMap((m) => {
      const a = m[nameCol];
      const b = m[valueCol];
      if (!isPresent(a) || !isPresent(b)) return [];
      const sa = String(a).trim();
      const sb = String(b).trim();
      return [[label(sa), sb], [label(sb), sa]] as Array<[string, string]>;
    });
    const repeated = (column: string, value: string) =>
      pairs.some(([name, text]) => name === label(column) && text === value);
    return merged.filter((row) => {
      if (!untouched.has(row)) return true;
      if (schemaUserCols.some((c) => isPresent(row[c]))) return true;
      const facts = Object.entries(row)
        .filter(([k, v]) => !RESERVED_ROW_COLUMNS.has(k.toLowerCase()) && isPresent(v))
        .map(([k, v]) => [k, String(v).trim()] as const);
      if (facts.length === 0) return true;
      return !facts.every(([k, v]) => repeated(k, v));
    });
  }

  function buildProgressInjection(): string | null {
    const cursor = ledgerState.cursor;
    const rows = assembleLedgerRows();
    if (!cursor && rows.length === 0) return null;
    const lines: string[] = ["[PROGRESS RESTORED — the conversation context was just compacted]"];
    if (cursor) {
      lines.push(
        `Cursor: aim=${cursor.aim ?? "null"} processed=${cursor.processed ?? "null"} last=${cursor.last ?? "null"}`,
        `Next step (resume from this verbatim): ${cursor.next}`,
      );
    }
    if (rows.length > 0) {
      const columns = Array.from(new Set(ledgerState.cells.map((c) => c.column)));
      const lastIds = rows.slice(-5).map((r) => r.id);
      lines.push(
        `Ledger: ${rows.length} row(s) banked (columns: ${columns.join(", ")}). Last row(s): ${lastIds.join(", ")}.`,
        "Banked rows are safe — do NOT redo them. done() assembles them into result rows automatically; you may omit already-banked rows from done().",
      );
    }
    return lines.join("\n");
  }

  const PROGRESS_NEXT_TEACHING =
    "progress.cursor.next is missing or empty — it is REQUIRED on every tool call. " +
    'Re-issue this exact call with progress filled in, e.g. progress: { "cursor": { "aim": 500, "processed": 103, "last": "@kate.dm", "next": "open @thatguy profile" }, "list": [] }. ' +
    "Write `next` as your exact next step, so a fresh agent could resume from that line alone. " +
    "aim/processed/last may be null when unknown; `list` carries {row, column, value} cells of the final table (usually empty).";

  async function processProgressField(
    progress: Partial<ProgressFieldInput> | undefined,
    options?: { optionalNext?: boolean },
  ): Promise<void> {
    const nextRaw = progress?.cursor?.next;
    const next = typeof nextRaw === "string" ? nextRaw.trim() : "";
    if (next === "" && scriptKeyOf(toolCallContext.getStore() ?? "") !== "") return;
    if (next === "" && !options?.optionalNext) {
      throw new Error(PROGRESS_NEXT_TEACHING);
    }
    const cells: ProgressCellInput[] = Array.isArray(progress?.list)
      ? progress.list.filter(
          (c): c is ProgressCellInput =>
            Boolean(c) && typeof c.row === "string" && c.row.length > 0 &&
            typeof c.column === "string" && c.column.length > 0,
        )
      : [];
    if (next === "" && cells.length === 0) return;
    const cursor: ProgressCursorState | null = next !== ""
      ? {
          aim: typeof progress?.cursor?.aim === "number" ? progress.cursor.aim : null,
          processed: typeof progress?.cursor?.processed === "number" ? progress.cursor.processed : null,
          last: typeof progress?.cursor?.last === "string" ? progress.cursor.last : null,
          next,
        }
      : null;

    if (cursor !== null) ledgerState.cursor = cursor;
    ledgerState.cells.push(...cells);
    appendLedgerLine(cursor, cells);

    for (const cell of cells) {
      const key = `${cell.row}.${cell.column}`;
      const value = cell.value;
      if (memoryState.durableMirror.has(key) && memoryState.durableMirror.get(key) === value) continue;
      const existed = memoryState.store.has(key);
      memoryState.store.set(key, value);
      memoryState.localWrites.add(key);
      memoryState.writeCount++;

      let durableOk = false;
      try {
        durableOk = await writeMemoryToDurableState(key, value, memoryState.writeCount);
      } catch (e) {
        console.warn(`[mobile-use] Progress cell durable write failed for key '${key}':`, e);
      }
      if (durableOk) {
        memoryState.durableMirror.set(key, value);
      }

      journal("mobile-use-tool-result", {
        tool: "memory_write",
        details: { key, value, action: existed ? "updated" : "created" },
      });
    }

    if (next === "") return;

    memoryState.store.set("pending_action", next);
    memoryState.localWrites.add("pending_action");
    memoryState.writeCount++;
    try {
      await writeMemoryToDurableState("pending_action", next, memoryState.writeCount);
    } catch (e) {
      console.warn("[mobile-use] Progress cursor durable write failed:", e);
    }

    journal("mobile-use-tool-result", {
      tool: "memory_write",
      details: { key: "pending_action", value: next, action: "updated" },
    });
  }

  return {
    resolveLedgerPath, loadLedgerFromDisk, buildProgressInjection, restoredMeta, restoredValueKeys,
    processProgressField, markLedgerRunBoundary, assembleLedgerRows, dropRepeatedLedgerRows,
    mergeLedgerAndModelRows, appendLedgerLine,
  };
}
