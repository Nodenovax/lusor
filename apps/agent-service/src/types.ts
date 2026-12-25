import type { InteractDirectInput } from "./interact-direct.js";
import type { ScrapeFormat, ScrapeSpec } from "./scrape.js";

/** One run's settings, as `createMobileUseSession`, `runTurn` and `runLocal` take them. */
export interface RunConfig {
  session_id: string;
  scrape?: ScrapeSpec;
  interact_code?: string;
  interact_direct?: InteractDirectInput;
  interact_formats?: ScrapeFormat[];
  interact_url?: string;
  interact_halt_on_interruption?: boolean;
  interact_fresh_launch?: boolean;
  read?: string;
  execution_id?: string;
  device_id?: string;
  platform?: "android" | "ios" | "none";
  deviceless?: boolean;
  task: string;
  device_api_url: string;
  /** Handed to the registered completion transport, session channel and app-map store. */
  control_url: string;
  /** Names this run's result to the completion transport. */
  completion_id: string;
  skills_dir?: string;
  skill_paths?: string[];
  skill_language?: string;
  skill_context?: Array<{ slug: string; title: string; content: string }>;
  restored_state_path?: string;
  session_jsonl_path?: string;
  output_schema_path?: string;
  model?: string;
  model_requested?: boolean;
  effort?: string;
  verify_work?: boolean;
  balance_cap_usd?: number;
  frontier_balance_cap_usd?: number;
  byok_fee_balance_cap_usd?: number;
  credit_limit?: boolean;
  balance_cap_credits?: number;
  phone_pool_remaining_secs?: number;
  phone_balance_cap_secs?: number;
  video_pool_remaining_secs?: number;
  video_balance_cap_secs?: number;
  agent_id?: string;
  agent_context?: {
    id: string;
    name: string;
    description?: string | null;
    device: {
      deviceId: string;
      label?: string | null;
      description?: string | null;
      name?: string | null;
      online?: boolean | null;
      attention?: { code: string; message: string } | null;
    } | null;
    workspacePhones?: string[];
    orchestrator?: boolean;
  };
  workspace_id?: string;
  api_base_url?: string;
  internal_api_token?: string;
  is_continuation?: boolean;
  recording_enabled?: boolean;
  stealth_input?: boolean;
  recording_deferred?: boolean;
  recording_resume_after_park?: boolean;
  /** End the run's recording as a restartable park instead of a terminal stop, so a later turn of the task resumes it. */
  park_recording_on_complete?: boolean;
  /** The run is a new turn on a task, not the answer to a question the task asked. */
  interact_turn?: boolean;
  recording_reserved_seconds?: number;
  max_duration_secs?: number | null;
}
