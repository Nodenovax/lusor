import type { SessionManager } from "@earendil-works/pi-coding-agent";
import type { Api, AssistantMessage, Context, Model, ModelsSimpleStreamOptions, Usage } from "@earendil-works/pi-ai";
import type { RequestAudit, TokenRate } from "../../model-provider.js";
import type { CatalogInstallProvider } from "../../catalog-install.js";
import type { DefaultPhone } from "../../workspace-tools.js";
import type { BilledGenerationSink, ScreenshotSink } from "../../analytics.js";
import type { RunnerReceipt } from "../../interact-code.js";
import type { TurnDocument } from "../../scrape.js";
import type { TableKind } from "@lusor/local/result-table";
import type { SystemProbeJudge } from "@lusor/local/system-probe";
import type { DeviceDriver } from "@lusor/local/device-driver";
import type { ModelUpstreamFailureClass } from "./recovery.js";
import type { ProgressCellInput } from "./arguments.js";

export interface MemoryEntryMeta {
  snapshot_id?: string | null;
  iteration: number;
  updated_at: string;
}

export interface MemoryEntryData {
  value: unknown;
  snapshot_id?: string | null;
  iteration: number;
  updated_at: string;
}

interface Telemetry {
  total_prompt_tokens: number;
  total_completion_tokens: number;
  estimated_cost_usd: number;
  frontier_cost_usd: number;
  customer_key_cost_usd: number;
  total_time_ms: number;
  false_complete_count: number;
  tool_call_counts: Record<string, number>;
}

export interface CompletionResult {
  status: "completed" | "failed" | "awaiting_human";
  message: string;
  failure_class?: ModelUpstreamFailureClass;
  iterations: number;
  tool_calls_count: number;
  extractions: unknown[];
  extraction_schema?: string[];
  extraction_summary?: string;
  extraction_table_title?: string;
  extraction_kind?: TableKind;
  extraction_labels?: string[];
  output_mode?: "official" | "unofficial";
  /**
   * The agent's `answer` object verbatim when `output_mode === "official"`.
   * Honors the caller-provided JSON Schema 1:1. Absent otherwise.
   */
  answer?: unknown;
  memory_state: Record<string, MemoryEntryData>;
  telemetry: Telemetry;
  interact_code?: RunnerReceipt;
  turn_document?: TurnDocument;
  turn_document_error?: string;
}

export interface RestoredState {
  extractions: unknown[];
  extraction_schema?: string[];
  recall_budget_remaining?: number;
  memory_snapshot: Record<string, unknown>;
  memory_entry_metadata?: Record<string, MemoryEntryMeta>;
}

export interface ExtractState {
  extractions: unknown[];
  schema: string[] | undefined;
  summary: string | undefined;
  tableTitle: string | undefined;
  kind?: TableKind;
  labels?: string[];
  answer: unknown | undefined;
  outputMode: "official" | "unofficial";
}

export interface ProgressCursorState {
  aim: number | null;
  processed: number | null;
  last: string | null;
  next: string;
}

export interface ProgressLedgerState {
  cells: ProgressCellInput[];
  cursor: ProgressCursorState | null;
  path: string | null;
  writeChain: Promise<void>;
}

export interface MemoryState {
  store: Map<string, unknown>;
  localWrites: Set<string>;
  lastSnapshotId: string | null;
  writeCount: number;
  durableMirror: Map<string, unknown>;
}

export interface DoneState {
  completed: boolean;
  summary: string | undefined;
  falseCompleteCount: number;
}

export interface AgentThreadContext {
  id: string;
  name: string;
  description: string | null;
  device: (DefaultPhone & { description: string | null }) | null;
  workspacePhones?: unknown;
  orchestrator?: boolean;
}

export interface MobileUseConfig {
  device_api_url: string;
  device_id: string;
  platform: "android" | "ios";
  session_id: string;
  execution_id: string;
  control_url: string;
  completion_awakeable_id: string;
  task: string;
  agent_context: AgentThreadContext | null;
  company_context: string;
  skills_applied: Array<{ slug: string; title: string }>;
  requested_effort: string;
  verify_work: boolean;
  customer_key_provider: string;
  output_schema: Record<string, unknown> | null;
  skills_dir: string;
  max_session_cost: number;
  balance_cap_usd: number | null;
  frontier_balance_cap_usd: number | null;
  byok_fee_balance_cap_usd: number | null;
  credit_limit: boolean;
  balance_cap_credits: number | null;
  phone_pool_remaining_secs: number | null;
  phone_balance_cap_secs: number | null;
  video_pool_remaining_secs: number | null;
  video_balance_cap_secs: number | null;
  token_rate: TokenRate;
  adb_post_delay_ms: number;
  stealth_input: boolean;
  target_user_id: number | null;
  public_api_base: string;
  replay_capture: boolean;
  recording_enabled: boolean;
  deviceless: boolean;
  orchestrator: boolean;
  recording_reserved_seconds: number;
  recording_max_duration_secs: number;
  recording_resume_after_park: boolean;
  park_recording_on_complete: boolean;
  interact_turn: boolean;
  device_privileged: boolean;
  device_shell?: boolean;
  device_notifications?: boolean;
  own_android?: boolean;
  device_a11y_engine: boolean;
  catalog_install_enabled: boolean;
  workspace_id: string;
  api_base_url: string;
  internal_api_token: string;
  vault_secret_ids: string[];
  vault_enabled: boolean;
  request_secret_enabled: boolean;
  save_secret_enabled: boolean;
  halt_on_interruption: boolean;
  fresh_launch: boolean;
}

export interface SendCheckModel {
  model: Model<Api>;
  completeSimple(
    model: Model<Api>,
    context: Context,
    options?: ModelsSimpleStreamOptions,
  ): Promise<AssistantMessage>;
}

export interface MobileUseExtensionOptions {
  catalogInstaller?: CatalogInstallProvider;
  stopSignal?: AbortSignal;
  onBilledGeneration?: BilledGenerationSink;
  screenshotSink?: ScreenshotSink;
  piRetriesModel?: () => boolean;
  systemProbeJudge?: SystemProbeJudge;
  deviceDriver?: DeviceDriver;
  transcript?: SessionManager;
  requestAudit?: RequestAudit;
  startupUsage?: ReadonlyArray<{ usage: Usage; model?: Model<string> }>;
  sessionStartedAt?: number;
  sendCheckModel?: SendCheckModel;
}
