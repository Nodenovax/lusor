import { getWorkspaceToolsPlugin } from "../../workspace-tools.js";
import { newScreenTrail, restoreScreenTrail, SCREEN_TRAIL_ENTRY, sendCheckTaskFits } from "@lusor/local/judge-steering";
import { combineSendCheckTask } from "@lusor/local/send-guard";
import { ElementIds, highestElementId } from "@lusor/local/element-ids";
import { FieldCheck, seedSource } from "../../field-check.js";
import { virtualizeSkillsBlock } from "../../skill-paths.js";
import { seedEvidence } from "@lusor/local/row-grounding";
import type { TableKind } from "@lusor/local/result-table";
import { cleanTask, withoutBindingNote } from "@lusor/local/failed-call-judge";
import { QuestionGuard } from "@lusor/local/question-guard";
import { promptTask as typedTaskOf, TypedTaskCheck } from "@lusor/local/typed-task";
import { turnPrompt, turnTask } from "@lusor/local/task-framing";
import { seedProvenance, userWords } from "@lusor/local/typed-provenance";
import {
  firstUserTaskFromJournal,
  parkedTypedTask,
  resumedFromParkedHuman,
  restoreTypedTaskOnce,
  TYPED_TASK_ONCE_ENTRY,
  typedTaskHash,
} from "./journal.js";
import {
  DOUBLE_CHECK_INSTRUCTION, DEVICELESS_TURN_INSTRUCTION, ROUTED_TURN_INSTRUCTION, assembleSystemPrompt,
  DEVICE_SNAPSHOT_TOOL,
} from "./prompt.js";
import { readModelConfig } from "./environment.js";
import type { MobileSession } from "./session.js";

export function registerRestore(mobile: MobileSession): void {
  const {
    pi, deviceMutationCalls, beforeAgentStartResets, config, writeEvent, ledgerState,
    resolveLedgerPath, restoreSmsSessionStart, billCarriedJudgeUsage, journalTokenRate, journal,
    readEvidence, provenance, sourceCorpus, seedTaskApps, startTask, fieldChecker, typedTaskCalls,
    repeatDetector, codemodeCalls, repeatCallBefore, refusedSendTargets, sendScreens, sendScreenPkgs,
    transferPositions, transferOrder, askHumanSteering, restoreReplayGateFromJournal,
    rebuildScrubRegistryFromJournal, writeRecordingMarker, readMode, byokRead, loadLedgerFromDisk,
    memoryState, extractState, doneState, redactSecretsFromString,
  } = mobile;

  pi.on("before_agent_start", async (event, ctx) => {
    mobile.abortRun = () => ctx.abort();
    deviceMutationCalls.clear();
    mobile.crawlHandle.clearResume();
    mobile.taskActedOnDevice = false;
    mobile.taskDelegated = false;
    for (const reset of beforeAgentStartResets) reset();
    mobile.chromeRecovery?.reset();

    mobile.proseContinuations = 0;
    if (event.messageType === "user" && !mobile.skillsAppliedEmitted && config.skills_applied.length > 0) {
      mobile.skillsAppliedEmitted = true;
      void writeEvent("skills_applied", { skills: config.skills_applied });
    }
    mobile.startDeviceClockRead();
    if (!ledgerState.path) resolveLedgerPath(ctx.sessionManager.getSessionFile?.());
    restoreSmsSessionStart(ctx);
    billCarriedJudgeUsage(ctx.sessionManager.getEntries());
    journalTokenRate();
    const entries = ctx.sessionManager.getEntries();
    const rawUserPrompt = event.messageType === "user" && typeof event.prompt === "string" ? event.prompt : "";
    const isInternalContinuation =
      event.messageType === "user" &&
      (mobile.consumeInternalContinuation() || rawUserPrompt.startsWith("[Lusor] "));
    const authenticUserPrompt = event.messageType === "user" && !isInternalContinuation;
    const steeringBody = rawUserPrompt.replace(/^\[STEERING FROM USER\][^\n]*\n+/, "");
    const effectiveUserPrompt = steeringBody !== rawUserPrompt ? steeringBody : rawUserPrompt;
    const promptTask = authenticUserPrompt ? cleanTask(effectiveUserPrompt) : "";
    const hadSendRefusal = mobile.sendRefusals > 0 || mobile.hasPendingSendRefusal(entries);
    const resumingAfterPark =
      (config.recording_resume_after_park && !config.interact_turn) || resumedFromParkedHuman(entries);
    if (authenticUserPrompt) {
      mobile.noteUserSendReply(promptTask || effectiveUserPrompt, entries);
    }
    if (promptTask && promptTask !== mobile.judgeTask && !resumingAfterPark && !hadSendRefusal) {
      mobile.screenTrail = newScreenTrail();
      journal(SCREEN_TRAIL_ENTRY, { reset: true });
    }
    mobile.groundingRefusals = 0;
    mobile.softGroundingRefused = false;
    mobile.missingAnswerRefused = false;
    mobile.factRefusals = 0;
    mobile.noAttemptRefusals = 0;
    if (!mobile.evidenceSeeded) {
      mobile.evidenceSeeded = true;
      try { seedEvidence(readEvidence, entries); } catch {}
      try { seedProvenance(provenance, entries); } catch {}
      try { seedSource(sourceCorpus, entries); } catch {}
      seedTaskApps(entries);
    }
    if (event.messageType === "user") {
      readEvidence.note(event.prompt);
      if (event.images?.length) readEvidence.noteImage();
      provenance.noteGiven(userWords(event.prompt));
      sourceCorpus.note(userWords(event.prompt));
      if (event.images?.length) sourceCorpus.image();
    }
    if (authenticUserPrompt && promptTask) {
      if (resumingAfterPark || hadSendRefusal) {
        const priorTask =
          mobile.judgeTask && mobile.judgeTask !== promptTask
            ? mobile.judgeTask
            : firstUserTaskFromJournal(entries);
        mobile.judgeTask = priorTask ? combineSendCheckTask(priorTask, promptTask, sendCheckTaskFits) : promptTask;
      } else {
        mobile.judgeTask = promptTask;
      }
    }
    if (authenticUserPrompt && typeof event.prompt === "string") mobile.taskReminder = withoutBindingNote(turnTask(effectiveUserPrompt)) || mobile.taskReminder;
    if (authenticUserPrompt && typeof event.prompt === "string") startTask(withoutBindingNote(turnTask(effectiveUserPrompt)));
    if (event.messageType === "user") mobile.noTaskAskRefused = false;
    if (event.messageType === "user" && typeof event.prompt === "string") {
      const t = typedTaskOf(event.prompt);
      const parked = mobile.typedTaskPrompted ? null : parkedTypedTask(entries);
      const resumesParked = parked !== null
        && ((config.recording_resume_after_park && !config.interact_turn) || !t || !new TypedTaskCheck(t).applies);
      const nextTask = resumesParked ? parked.task : t;
      const nextKey = resumesParked ? parked.hash : (nextTask ? typedTaskHash(nextTask) : null);
      if (parked !== null) journal(TYPED_TASK_ONCE_ENTRY, resumesParked ? { resumed: true } : { reset: true });
      if (nextTask && (nextTask !== mobile.typedTask?.task || nextKey !== mobile.typedTaskKey)) {
        if (mobile.typedTask && mobile.typedTaskPrompted) journal(TYPED_TASK_ONCE_ENTRY, { reset: true });
        mobile.typedTask = new TypedTaskCheck(nextTask);
        mobile.fieldCheck = new FieldCheck(nextTask, fieldChecker, undefined, sourceCorpus);
        typedTaskCalls.clear();
        mobile.typedTaskKey = nextKey;
      }
      restoreTypedTaskOnce(mobile.typedTask, ctx.sessionManager.getEntries(), mobile.typedTaskKey);
      mobile.typedTaskPrompted = true;
      if (t) {
        const screen = mobile.questionGuard?.screen ?? null;
        mobile.questionGuard = new QuestionGuard(t);
        mobile.questionGuard.screen = screen;
      }
    }
    mobile.judgeSteps = [];
    repeatDetector.reset();
    mobile.noProgressStop = null;
    mobile.noProgressBlockedCalls = 0;
    mobile.pendingNoProgressNotice = null;
    codemodeCalls.clear();
    repeatCallBefore.clear();
    mobile.sendRefusals = 0;
    refusedSendTargets.length = 0;
    sendScreens.length = 0;
    sendScreenPkgs.length = 0;
    mobile.transferForm = null;
    mobile.transferImage = null;
    transferPositions.clear();
    transferOrder.length = 0;
    mobile.runStartedAtMs = Date.now();
    askHumanSteering.clear();
    restoreReplayGateFromJournal(ctx.sessionManager.getEntries());
    await rebuildScrubRegistryFromJournal(ctx.sessionManager.getEntries());
    if (config.recording_enabled && config.recording_resume_after_park) {
      writeRecordingMarker("recording_resumed", "park");
      config.recording_resume_after_park = false;
    }
    let skillsXml = "";
    const match = event.systemPrompt.match(/<available_skills>[\s\S]*?<\/available_skills>/);
    if (match) {
      skillsXml = "\n\n" + virtualizeSkillsBlock(match[0]);
    }
    const workspacePhones = config.agent_context?.workspacePhones;
    const workspace = getWorkspaceToolsPlugin();
    const noPhone = workspace !== undefined && config.deviceless && Array.isArray(workspacePhones) && workspacePhones.length === 0;
    const turnNotes = event.messageType === "user"
      ? [...(noPhone ? [workspace.noPhonesNote] : []), ...(config.verify_work ? [DOUBLE_CHECK_INSTRUCTION] : [])] : [];
    const turnInstruction = config.deviceless
      ? config.orchestrator && workspace
        ? workspace.orchestratorInstruction(config.agent_context?.device ?? null) : DEVICELESS_TURN_INSTRUCTION
      : mobile.routedTurn ? ROUTED_TURN_INSTRUCTION : "";
    return {
      systemPrompt: assembleSystemPrompt(config, readMode === "screen", byokRead, skillsXml + turnInstruction),
      ...(turnNotes.length ? { message: {
        customType: noPhone ? "lusor-no-phone" : "lusor-double-check-work", content: turnNotes.join("\n\n"), display: false,
      } } : {}),
    };
  });

  pi.on("session_start", async (_event, ctx) => {
    mobile.crawlHandle.clearResume();
    mobile.startDeviceClockRead();
    restoreSmsSessionStart(ctx);
    billCarriedJudgeUsage(ctx.sessionManager.getEntries());
    journalTokenRate();
    mobile.nextUiStateIndex = 0;
    mobile.nextReplayStepIndex = 0;
    {
      const texts: string[] = [];
      for (const e of ctx.sessionManager.getEntries()) {
        if (e.type !== "message" || e.message.role !== "toolResult" || !Array.isArray(e.message.content)) continue;
        for (const c of e.message.content) if (c && typeof (c as { text?: unknown }).text === "string") texts.push((c as { text: string }).text);
      }
      mobile.elementIds = new ElementIds({ firstId: highestElementId(texts) + 1 });
      mobile.idsRestartNote = texts.length > 0;
    }
    mobile.screenTrail = restoreScreenTrail(ctx.sessionManager.getEntries()
      .filter((e) => e.type === "custom" && e.customType === SCREEN_TRAIL_ENTRY)
      .map((e) => (e as { data?: unknown }).data));

    resolveLedgerPath(ctx.sessionManager.getSessionFile());
    loadLedgerFromDisk();
    const modelConfig = readModelConfig();
    const effort = config.requested_effort || modelConfig.agent?.thinking || "minimal";
    pi.setThinkingLevel(effort as Parameters<typeof pi.setThinkingLevel>[0]);

    const journalEntries = ctx.sessionManager.getEntries();
    restoreReplayGateFromJournal(journalEntries);
    for (const entry of ctx.sessionManager.getBranch()) {
      if (
        entry.type === "custom" &&
        (entry.customType === "mobile-use-secret-typed" ||
          entry.customType === "mobile-use-secret-minted")
      ) {
        continue;
      }
      if (entry.type === "custom" && entry.customType === "mobile-use-ui-state-reservation") {
        const data = entry.data as { ui_state_index?: number } | undefined;
        if (Number.isInteger(data?.ui_state_index) && (data?.ui_state_index ?? -1) >= 0) {
          mobile.nextUiStateIndex = Math.max(mobile.nextUiStateIndex, data!.ui_state_index! + 1);
        }
        continue;
      }
      if (entry.type === "custom" && entry.customType === "mobile-use-replay-frame-reservation") {
        const data = entry.data as { step_index?: number } | undefined;
        if (Number.isInteger(data?.step_index) && (data?.step_index ?? -1) >= 0) {
          mobile.nextReplayStepIndex = Math.max(mobile.nextReplayStepIndex, data!.step_index! + 1);
        }
        continue;
      }
      if (entry.type === "custom" && entry.customType === "mobile-use-tool-result") {
        const data = entry.data as { tool: string; details: Record<string, unknown> } | undefined;
        if (!data) continue;

        switch (data.tool) {
          case "get_ui_state": {
            const d = data.details as {
              snapshot_id?: string;
              elements?: string;
              element_count?: number;
              screen_dimensions?: string;
              ui_state_index?: number;
            };
            if (Number.isInteger(d.ui_state_index) && (d.ui_state_index ?? -1) >= 0) {
              mobile.nextUiStateIndex = Math.max(mobile.nextUiStateIndex, d.ui_state_index! + 1);
            } else {
              mobile.nextUiStateIndex++;
            }
            if (d.snapshot_id) {
              mobile.lastCaptureSnapshot = {
                snapshot_id: d.snapshot_id,
                elements: d.elements ?? "",
                element_count: d.element_count ?? 0,
                screen_dimensions: d.screen_dimensions ?? "unknown",
              };
              memoryState.lastSnapshotId = d.snapshot_id;
            }
            break;
          }
          case "extract": {
            const d = data.details as { count?: number; schema?: string[]; data?: unknown };
            if (d.data) extractState.extractions.push(d.data);
            if (d.schema) extractState.schema = d.schema;
            break;
          }
          case "verifier_extraction": {
            const d = data.details as { rows?: unknown[]; schema?: string[]; summary?: string; table_title?: string };
            if (Array.isArray(d.rows)) extractState.extractions = d.rows;
            if (Array.isArray(d.schema)) extractState.schema = d.schema;
            if (d.summary) extractState.summary = d.summary;
            if (d.table_title) extractState.tableTitle = d.table_title;
            break;
          }
          case "finalize_answer": {
            const d = data.details as {
              accepted?: boolean;
              rows?: unknown[];
              schema?: string[];
              summary?: string;
              table_title?: string;
            };
            if (Array.isArray(d.rows)) extractState.extractions = d.rows;
            if (Array.isArray(d.schema)) extractState.schema = d.schema;
            if (d.summary) extractState.summary = d.summary;
            if (d.table_title) extractState.tableTitle = d.table_title;
            if (d.accepted) {
              doneState.completed = true;
              doneState.summary = d.summary;
            }
            break;
          }
          case "memory_write": {
            const d = data.details as { key?: string; value?: unknown };
            if (d.key !== undefined) memoryState.store.set(d.key, d.value);
            break;
          }
          case "done": {
            const d = data.details as {
              accepted?: boolean;
              rows?: unknown[];
              schema?: string[];
              summary?: string;
              table_title?: string;
              kind?: TableKind;
              labels?: string[];
            };
            if (d.accepted) {
              if (Array.isArray(d.rows)) extractState.extractions = d.rows;
              if (Array.isArray(d.schema)) extractState.schema = d.schema;
              if (d.summary) extractState.summary = d.summary;
              if (d.table_title) extractState.tableTitle = d.table_title;
              if (d.kind) extractState.kind = d.kind;
              if (Array.isArray(d.labels)) extractState.labels = d.labels;
              doneState.completed = true;
              doneState.summary = d.summary;
            }
            break;
          }
        }
      }
    }

    doneState.completed = false;
    doneState.summary = undefined;
    mobile.missingAnswerRefused = false;

    if ((await rebuildScrubRegistryFromJournal(journalEntries)) > 0) {
      if (mobile.lastCaptureSnapshot) {
        mobile.lastCaptureSnapshot = {
          ...mobile.lastCaptureSnapshot,
          elements: redactSecretsFromString(mobile.lastCaptureSnapshot.elements),
        };
      }
    }

    writeEvent(
      "session.start",
      { task: config.task, device_id: config.device_id },
      { stepIndex: 0 },
    );

    if (ctx.hasUI && config.task) {
      pi.sendUserMessage(
        turnPrompt(config.task, undefined, false, DEVICE_SNAPSHOT_TOOL),
        { deliverAs: "followUp" },
      );
    }
  });
}
