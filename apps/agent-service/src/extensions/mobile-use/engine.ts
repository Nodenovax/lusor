import { Type } from "typebox";
import type { JudgeUsage } from "@lusor/local/judge";
import { ANDROID_CATCH_BACK_PX } from "@lusor/local/scroll-planner";
import { jevConfigProblem } from "@lusor/local/jev";
import { meteredVia } from "@lusor/local/metered";
import { createInteractEngine, type InteractEngine, type InteractTransport } from "@lusor/local/interact-engine";
import type { DeviceElement } from "../device-tools.js";
import { parseAddress, resolveAppId, runScrapeTask, SCRAPE_MAX_SCREENS, SCRAPE_MAX_SCREENS_LIMIT } from "../../scrape.js";
import { pngSize } from "../../map-shot.js";
import { inlineScreenshotImage } from "../../screen-guard.js";
import { walkMap } from "../../app-map.js";
import { registerCrawlTool } from "@lusor/local/crawl-tool";
import type { PageMotionRequest, ScreenshotReply } from "@lusor/local/device-driver";
import { TREE_READS_NO_PICTURE } from "@lusor/local/read-gate";
import { ProgressField, type ProgressFieldInput } from "./arguments.js";
import { frameTrackerOn } from "./environment.js";
import { SCRAPE_TOOL_MAX_CHARS } from "./prompt.js";
import type { MobileSession } from "./session.js";

export const NO_START_APP_PAGE_ERROR = "no_app: the walk's start app was not established, so the opened page was not read";

function positiveSize(width: unknown, height: unknown): { width: number; height: number } | null {
  return typeof width === "number" && Number.isFinite(width) && width > 0
    && typeof height === "number" && Number.isFinite(height) && height > 0
    ? { width, height }
    : null;
}

function screenshotReplySize(reply: ScreenshotReply): { width: number; height: number } | null {
  if ("width" in reply && "height" in reply) {
    const direct = positiveSize(reply.width, reply.height);
    if (direct) return direct;
  }
  if (
    reply.capture !== null
    && typeof reply.capture === "object"
    && !Array.isArray(reply.capture)
    && "width" in reply.capture
    && "height" in reply.capture
  ) {
    return positiveSize(reply.capture.width, reply.capture.height);
  }
  return null;
}

export function resolveCrawlPageApp(
  platform: "android" | "ios",
  rowApp: string | undefined,
  knownApp: () => string,
): { app: string; gate: boolean } {
  const bound = rowApp?.trim() ?? "";
  if (platform === "android") {
    if (!bound) throw new Error(NO_START_APP_PAGE_ERROR);
    return { app: bound, gate: true };
  }
  const app = bound || knownApp();
  return { app, gate: !!app };
}

export function registerEngine(mobile: MobileSession) {
  const {
    config, readPolicy, deviceProfile, a11yEngine, screenshotsBlocked, sleepWithAbort, launching,
    sessionShotCache, sessionCheckerProblem, jevAskEgress, onJudgeUsage, screenshotExposureError,
    captureForScreen, STREAM_CAPTURE_TIMEOUT_MS, recordingBudgetDeadlineMs, registerToolMU,
    processProgressField, activeToolCalls, reads, pictureReader, mapListing, screenReaderFor, driver,
    knownApp, openedPage, judgedIo, mapShot, frameAfter, keepMapShot, popupAnswers, egress, console,
    ledgerState, appendLedgerLine, appMap, NO_SCREEN_READER,
  } = mobile;

  const requireTransport = (): InteractTransport<DeviceElement> => {
    if (!mobile.activeTransport) throw new Error("interact engine transport is not initialized");
    return mobile.activeTransport;
  };
  const interactEngine: InteractEngine<DeviceElement> = createInteractEngine<DeviceElement>({
    platform: config.platform,
    readMode: () => readPolicy.base,
    screenshotReadMode: () => (readPolicy.isPictureMissed() ? "hybrid" : readPolicy.base),
    profile: (signal) => deviceProfile(signal),
    canStopApp: config.platform === "ios" || config.device_shell,
    a11yEngine,
    mayContinue: () => !screenshotsBlocked(),
    haltOnInterruption: () => config.halt_on_interruption,
    unlabeledLocate: "crop",
    sleep: (ms, signal) => sleepWithAbort(ms, signal),
    size: () => mobile.activeTransport?.size?.() ?? null,
    backButton: (screen) => mobile.activeTransport?.backButton?.(screen) ?? null,
    ...(config.platform === "ios" ? { iosHidKeys: (signal?: AbortSignal) => requireTransport().iosHidKeys!(signal) } : {}),
    ...(config.platform === "android" ? { keyboardGuard: (screen) => requireTransport().keyboardGuard!(screen) } : {}),
    externalSeq: {
      get: () => mobile.deviceMutationSeq,
      bump: () => {
        mobile.deviceMutationSeq++;
        mobile.deviceMutationAtMs = Date.now();
        return mobile.deviceMutationSeq;
      },
    },
    onOpen: (app, run) => launching(app, run, (sent) => sent.ok),
    shot: ({ fresh }) => {
      if (fresh) sessionShotCache.clear();
      return sessionShotCache.get();
    },
    ...(sessionCheckerProblem() === null ? {
      ask: (purpose, images, qs) => jevAskEgress(purpose, images, qs, {
        onUsage: onJudgeUsage, logFields: { session_id: config.session_id, tool: "interact" },
        mayDispatch: () => !screenshotsBlocked(),
      }),
    } : {}),
    settle: (verb, signal) => requireTransport().settle!(verb, signal),
    dispatch: (request, signal) => requireTransport().dispatch(request, signal),
    readScreen: (options, signal) => requireTransport().readScreen(options, signal),
    takeScreenshot: async (signal) => {
      const transientMiss = readPolicy.isPictureMissed();
      const seqAtStart = mobile.deviceMutationSeq;
      if (transientMiss) {
        readPolicy.clearPictureMissed();
        mobile.pictureMissed = false;
      }
      let gotStreamFrame = false;
      try {
        if (readPolicy.base === "tree") throw new Error(TREE_READS_NO_PICTURE);
        if (screenshotsBlocked()) throw new Error(screenshotExposureError);
        const sig = signal ?? AbortSignal.timeout(STREAM_CAPTURE_TIMEOUT_MS);
        const isAndroid = config.platform === "android" && !config.deviceless;
        const frame = await captureForScreen(
          sig,
          isAndroid ? { settle: true, probe: true, nonTerminal: true } : { settle: true },
        );
        gotStreamFrame = Boolean(frame);
        if (screenshotsBlocked()) throw new Error(screenshotExposureError);
        if (frame) {
          const size = (isAndroid ? frame.displaySize : undefined) ?? pngSize(Buffer.from(frame.data.slice(0, 32), "base64")) ?? frame.displaySize ?? null;
          return {
            data: frame.data,
            mimeType: frame.mimeType,
            ...(size ? { width: size.width, height: size.height } : {}),
          };
        }
        const missError = () => new Error(mobile.streamStop?.message ?? "the screen's picture could not be taken: the phone did not supply a fresh frame");
        if (!isAndroid || sig.aborted) throw missError();
        const startedAt = Date.now();
        const fallbackBudget = AbortSignal.timeout(STREAM_CAPTURE_TIMEOUT_MS);
        const fallbackSignal = signal ? AbortSignal.any([signal, fallbackBudget]) : fallbackBudget;
        const shot = await driver.guardedScreenRead({
          kind: "take_screenshot",
          request: { sessionId: config.session_id },
          signal: fallbackSignal,
        }).catch((error: unknown) => {
          if (signal?.aborted || (error instanceof Error && error.name === "ReadRefused")) throw error;
          return null;
        });
        if (screenshotsBlocked()) throw new Error(screenshotExposureError);
        if (!shot?.answered || !shot.reply || shot.reply.ok === false) throw missError();
        const inline = inlineScreenshotImage(shot.reply);
        if (inline) {
          const size = pngSize(Buffer.from(inline.data.slice(0, 32), "base64")) ?? screenshotReplySize(shot.reply);
          console.info(`[direct-screenshot] fallback=take_screenshot source=inline session_id=${config.session_id} wall_ms=${Date.now() - startedAt}`);
          return {
            data: inline.data,
            mimeType: inline.mimeType,
            ...(size ? { width: size.width, height: size.height } : {}),
          };
        }
        if (fallbackSignal.aborted) throw missError();
        const latest = await driver.guardedScreenRead({
          kind: "latest_screenshot",
          signal: fallbackSignal,
        }).catch((error: unknown) => {
          if (signal?.aborted || (error instanceof Error && error.name === "ReadRefused")) throw error;
          return null;
        });
        if (screenshotsBlocked()) throw new Error(screenshotExposureError);
        if (
          !latest?.answered
          || latest.reply.data.length === 0
          || latest.reply.takenAtMs === undefined
          || latest.reply.takenAtMs < startedAt
        ) throw missError();
        const size = latest.reply.displaySize ?? pngSize(Buffer.from(latest.reply.data.subarray(0, 24))) ?? null;
        console.info(`[direct-screenshot] fallback=take_screenshot source=latest_screenshot session_id=${config.session_id} wall_ms=${Date.now() - startedAt}`);
        return {
          data: Buffer.from(latest.reply.data).toString("base64"),
          mimeType: latest.reply.mimeType || "image/png",
          ...(size ? { width: size.width, height: size.height } : {}),
        };
      } finally {
        if (transientMiss && !gotStreamFrame && !mobile.picturesGone && mobile.deviceMutationSeq === seqAtStart) {
          readPolicy.pictureMissed();
          mobile.pictureMissed = true;
        }
      }
    },
  }, { interruptionMode: "off" });
  const crawlEngine: Pick<InteractEngine, "profile" | "tap" | "swipe" | "back" | "read"> = interactEngine;
  const crawlHandle = registerCrawlTool({
    session: { config, waitScale: 1, recordingBudgetDeadlineMs },
    host: { registerToolMU, ProgressField, processProgressField, activeToolCalls },
    device: {
      engine: crawlEngine as InteractEngine,
      sleepWithAbort,
      ANDROID_CATCH_BACK_PX,
    },
    reads: { lastCaptureNodes: () => mobile.lastCaptureNodes, lastCaptureKeyboard: () => mobile.lastCaptureKeyboard, lastCaptureSize: () => mobile.lastCaptureSize,
      iosMap: () => mobile.iosMap, readCounts: () => ({ ...reads }), foregroundApp: (signal) => readPolicy.ask(signal),
      frontApp: (signal) => readPolicy.frontNow(signal),
      ...(pictureReader ? { listing: mapListing, listsFromShot: async (signal?: AbortSignal) => (await screenReaderFor(signal)) !== null } : {}),
      ...(config.platform === "android" && frameTrackerOn() && driver.hasPageMotion
        ? { pageMotion: (request: PageMotionRequest, signal?: AbortSignal) => driver.guardedScreenRead({ kind: "page_motion", request, signal }) }
        : {}),
      ...(pictureReader ? { page: async (row: { name: string; app?: string }, o: { haltOnInterruption: boolean; notes: string[]; signal?: AbortSignal }) => {
        const untimed = <T>(_key: string, work: () => Promise<T>) => work();
        const { app, gate } = resolveCrawlPageApp(config.platform, row.app, knownApp);
        const { lines, reachedEnd, stops } = await openedPage(judgedIo(pictureReader, untimed, o.signal, onJudgeUsage, app, o.notes, o.haltOnInterruption, gate), row.name, o.signal);
        return { lines, reachedEnd, screens: stops };
      } } : {}) },
    shots: { mapShot, frameAfter, screenshotsBlocked, keep: keepMapShot },
    options: {
      checker: () => {
        if (readPolicy.base === "tree") return { problem: TREE_READS_NO_PICTURE, treeOnly: true };
        const problem = jevConfigProblem();
        return problem ? { problem } : { ask: (purpose, images, questions, { observeUsage, ...o }) =>
          jevAskEgress(purpose, images, questions, { ...o, onUsage: meteredVia((u: JudgeUsage) => { observeUsage?.(u); onJudgeUsage(u); }, onJudgeUsage) }) };
      },
      popupAnswers,
      haltOnInterruption: config.halt_on_interruption,
    },
    privacy: { egress, console: { ...console, log: console.info } },
    ledger: { ledgerState, appendLedgerLine },
    routes: { appMap },
  });

  if (config.platform === "android" || config.platform === "ios") {
    registerToolMU({
      name: "scrape",
      label: "Read App Page",
      description: "Open an app page by its address and read it to its end, as the scrape call does: app://<app> opens the app on its " +
        "first screen, and each path step after it (app://settings/general/about) is tapped by its visible words, checked on the " +
        "screen; on Android an http(s) address opens in the browser. It returns the page as Markdown with screensRead and " +
        "reachedEnd (false: maxScreens ran out before the page's end). It never guesses: a step the screen does not show, or a " +
        "screen of another app, fails it and says so. A popup, sheet, passcode or Face ID prompt is closed once by its close " +
        "control (nothing is typed); one that stays, or any with haltOnInterruption true, fails it: ask the user.",
      parameters: Type.Object({
        url: Type.String({ description: "The page's address: app://<app>/<step>/<step>, steps being the visible names tapped in order, or an http(s) address (Android)." }),
        maxScreens: Type.Optional(Type.Integer({ minimum: 1, maximum: SCRAPE_MAX_SCREENS_LIMIT, description: `Most screens the page is read over, its first included (default ${SCRAPE_MAX_SCREENS}).` })),
        app: Type.Optional(Type.String({ description: "The app that opens an http(s) address (Chrome by default)." })),
        haltOnInterruption: Type.Optional(Type.Boolean({ description: "false (default): a popup, sheet, passcode or Face ID prompt is closed once by the close control the screen checker boxes (the Back key on Android when it boxes none); one that stays fails the scrape. true: the first one fails it and nothing is pressed: ask the user." })),
        freshLaunch: Type.Optional(Type.Boolean({ description: "true: the app is stopped and launched cold, so its first screen is read with no backing out. false (default): the open backs out of wherever the app was left." })),
        progress: ProgressField,
      }),
      async execute(_toolCallId, params, signal) {
        const p = params as { url: string; maxScreens?: number; app?: string; haltOnInterruption?: boolean; freshLaunch?: boolean; progress: ProgressFieldInput };
        await processProgressField(p.progress);
        const refused = (text: string) => ({ content: [{ type: "text" as const, text: `scrape: ${text}` }], details: { error: true } });
        if (readPolicy.base === "tree") return refused(`opening ${p.url} reads the screen's picture: ${TREE_READS_NO_PICTURE}. Nothing was sent.`);
        const reader = pictureReader;
        if (!reader) return refused(`${NO_SCREEN_READER}. Nothing was sent.`);
        let appId: string;
        try {
          appId = resolveAppId(parseAddress(p.url, p.app).app, config.platform);
        } catch (error) {
          return refused(`${egress.project(error instanceof Error ? error.message : String(error))}. Nothing was sent.`);
        }
        const t0 = Date.now();
        const closed: string[] = [];
        const untimed = <T>(_key: string, work: () => Promise<T>) => work();
        const io = judgedIo(reader, untimed, signal, onJudgeUsage, appId, closed, p.haltOnInterruption ?? config.halt_on_interruption, true);
        try {
          const read = await runScrapeTask({ url: p.url, formats: ["markdown"], ...(p.maxScreens !== undefined ? { maxScreens: p.maxScreens } : {}),
            ...(p.app !== undefined ? { app: p.app } : {}), ...(p.freshLaunch ? { freshLaunch: true } : {}) }, { ...io, reached: walkMap(appMap, appId, io.platform, (t) => egress.project(t)).reached }, signal);
          const markdown = egress.project(read.markdown ?? "");
          const cutAt = markdown.length > SCRAPE_TOOL_MAX_CHARS;
          const meta = { url: read.url ?? p.url, title: egress.project(read.title), screensRead: read.screensRead, reachedEnd: read.reachedEnd,
            ...(cutAt ? { cut_at_chars: SCRAPE_TOOL_MAX_CHARS } : {}), ...(closed.length ? { closed: closed.map((c) => egress.project(c)) } : {}),
            ...(read.warning ? { warning: egress.project(read.warning) } : {}), wall_ms: Date.now() - t0 };
          console.info(`[agent-scrape] ${JSON.stringify({ session_id: config.session_id, ok: true, screens: read.screensRead, reached_end: read.reachedEnd, ms: meta.wall_ms })}`);
          const shown = cutAt ? markdown.slice(0, SCRAPE_TOOL_MAX_CHARS) : markdown;
          return { content: [{ type: "text", text: `scrape: ${JSON.stringify(meta)}\n${shown}` }], details: { ...meta, markdown: shown } };
        } catch (error) {
          if (signal?.aborted) return refused("stopped (the run was stopped)");
          const message = egress.project(error instanceof Error ? error.message : String(error));
          console.info(`[agent-scrape] ${JSON.stringify({ session_id: config.session_id, ok: false, ms: Date.now() - t0, error: message.slice(0, 300) })}`);
          return refused(message);
        }
      },
    });
  }

  return {
    interactEngine, crawlHandle,
  };
}
