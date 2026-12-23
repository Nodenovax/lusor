import { describe, expect, test } from "bun:test";
import { createProgress } from "../src/extensions/mobile-use/progress.js";
import { registerUtilityTools } from "../src/extensions/mobile-use/utility-tools.js";
import type { MobileSession } from "../src/extensions/mobile-use/session.js";

interface RegisteredTool {
  name: string;
  parameters: { required?: string[] };
  execute: (
    toolCallId: string,
    params: unknown,
    signal?: AbortSignal,
  ) => Promise<{ content: Array<{ type: string; text: string }>; details: Record<string, unknown> }>;
}

function makeListAppsHarness(platform: "android" | "ios") {
  const tools = new Map<string, RegisteredTool>();
  const journaled: Array<{ kind: string; payload: unknown }> = [];
  const memoryState = {
    store: new Map<string, unknown>(),
    durableMirror: new Map<string, unknown>(),
    localWrites: new Set<string>(),
    writeCount: 0,
    lastSnapshotId: null,
  };
  const ledgerState = {
    path: null as string | null,
    cells: [] as Array<{ row: string; column: string; value: string | number | boolean | null }>,
    cursor: null as { aim: number | null; processed: number | null; last: string | null; next: string } | null,
    writeChain: Promise.resolve(),
  };

  const sessionBase = {
    config: {
      platform,
      session_id: `test-list-apps-${platform}`,
      control_url: "",
      api_base_url: "",
      internal_api_token: "",
      workspace_id: "",
      task: "find settings",
      output_schema: null,
      deviceless: false,
      device_shell: platform === "android",
      device_notifications: false,
      target_user_id: null,
      files_enabled: false,
    },
    iterations: 1,
    deliveredMutations: 0,
    egressText: (text: string) => text,
    egressDeep: <T>(value: T) => value,
    egress: { scrub: (text: string) => text, project: <T>(value: T) => value },
    memoryState,
    ledgerState,
    toolCallContext: { getStore: () => undefined },
    journal: (kind: string, payload: unknown) => {
      journaled.push({ kind, payload });
    },
    console: {
      info: () => {},
      warn: () => {},
      error: () => {},
      log: () => {},
    },
    readEvidence: { seen: new Set<string>() },
    registerToolMU: (tool: RegisteredTool) => {
      tools.set(tool.name, tool);
    },
    beforeAgentStartResets: [] as Array<() => void>,
    sessionCheckerProblem: () => "no checker",
    jevConfigProblem: () => "no checker",
    screenshotsBlocked: () => false,
    DEVICE_REPLY_CEILING_MS: 5_000,
    waitForPhone: async () => null,
    driver: {
      guardedScreenAction: async () => ({
        guarded: true as const,
        outcome: {
          answered: true as const,
          reply: {
            ok: true,
            capture: {
              apps: [{ bundle_id: "com.apple.Preferences", name: "Settings" }],
            },
          },
        },
      }),
    },
    channelShellThroughGuard: async () => ({
      answered: true as const,
      reply: {
        success: true,
        output: "com.android.settings/.Settings\n",
      },
    }),
    pi: { on: () => {} },
  };

  const progress = createProgress(sessionBase as unknown as MobileSession);
  const mobile = {
    ...sessionBase,
    ...progress,
  } as unknown as MobileSession;

  registerUtilityTools(mobile);

  const listApps = tools.get("list_apps");
  if (!listApps) throw new Error(`list_apps tool was not registered for ${platform}`);

  return {
    listApps,
    processProgressField: progress.processProgressField,
    ledgerState,
    memoryState,
    journaled,
  };
}

describe("list_apps optional progress", () => {
  for (const platform of ["android", "ios"] as const) {
    test(`${platform} schema makes progress optional`, () => {
      const { listApps } = makeListAppsHarness(platform);
      expect(listApps.parameters.required ?? []).not.toContain("progress");
    });

    test(`${platform} list_apps succeeds when progress or cursor.next is omitted`, async () => {
      const { listApps, ledgerState, memoryState } = makeListAppsHarness(platform);

      for (const params of [
        {},
        { progress: {} },
        { progress: { cursor: { next: "" }, list: [] } },
      ]) {
        const result = await listApps.execute("call-1", params);
        expect(result.details.ok).toBe(true);
        expect(result.details.count).toBe(1);
      }

      expect(ledgerState.cursor).toBeNull();
      expect(ledgerState.cells).toEqual([]);
      expect(memoryState.store.has("pending_action")).toBe(false);
    });

    test(`${platform} list_apps records progress when cursor.next is provided`, async () => {
      const { listApps, ledgerState, memoryState } = makeListAppsHarness(platform);

      const result = await listApps.execute("call-2", {
        progress: {
          cursor: { aim: 1, processed: 0, last: null, next: "open Settings" },
          list: [{ row: "app-1", column: "status", value: "found" }],
        },
      });

      expect(result.details.ok).toBe(true);
      expect(ledgerState.cursor).toEqual({
        aim: 1,
        processed: 0,
        last: null,
        next: "open Settings",
      });
      expect(memoryState.store.get("pending_action")).toBe("open Settings");
      expect(ledgerState.cells).toEqual([{ row: "app-1", column: "status", value: "found" }]);
      expect(memoryState.store.get("app-1.status")).toBe("found");
    });

    test(`${platform} list_apps banks progress.list cells even when cursor.next is omitted`, async () => {
      const { listApps, ledgerState, memoryState } = makeListAppsHarness(platform);

      await listApps.execute("call-3", {
        progress: {
          cursor: { aim: 2, processed: 1, last: "first", next: "check installed apps" },
          list: [],
        },
      });

      const result = await listApps.execute("call-4", {
        progress: {
          cursor: { next: "" },
          list: [{ row: "item-1", column: "title", value: "Settings" }],
        },
      });

      expect(result.details.ok).toBe(true);
      expect(ledgerState.cells).toEqual([{ row: "item-1", column: "title", value: "Settings" }]);
      expect(memoryState.store.get("item-1.title")).toBe("Settings");
      expect(ledgerState.cursor?.next).toBe("check installed apps");
      expect(memoryState.store.get("pending_action")).toBe("check installed apps");
    });
  }

  test("default processProgressField still rejects missing cursor.next", async () => {
    const { processProgressField } = makeListAppsHarness("android");

    await expect(processProgressField({ cursor: { next: "" }, list: [] })).rejects.toThrow(
      "progress.cursor.next is missing or empty",
    );
  });
});
