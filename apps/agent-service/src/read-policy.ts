import { appIdFor } from "@lusor/format";
import { foregroundId, type ForegroundApp, type ForegroundAppUnsupported } from "@lusor/local/device-driver";
import type { ReadMode } from "@lusor/local/read-gate";

export type ScreenOnlyWhy = "known_problem" | "user_excluded" | "video";

const KNOWN_SCREEN_ONLY_APPS: ReadonlyArray<{ app: string; why: string }> = [
  { app: "tiktok", why: "a video feed: repeated iPhone tree reads break it" },
];

type FrontAnswer = ForegroundApp | ForegroundAppUnsupported | null;

export interface PolicyPhone {
  actions(): number;
  foregroundApp(signal?: AbortSignal): Promise<FrontAnswer>;
}

export interface Front {
  app: string;
  at: number;
  observed?: boolean;
}

export interface ReadPolicy {
  readonly base: ReadMode;
  pictureGone(): boolean;
  pictureMissed(): void;
  isPictureMissed(): boolean;
  clearPictureMissed(): void;
  readonly apps: Map<string, ScreenOnlyWhy>;
  front: Front;
  modeFor(app: string | undefined): ReadMode;
  modeNow(): ReadMode;
  know(app: string, observed?: boolean): void;
  observedApp(): string;
  invalidateFront(): void;
  enterVideo(app?: string): boolean;
  leaveVideo(app?: string): boolean;
  inVideo(app?: string): boolean;
  ask(signal?: AbortSignal): Promise<FrontAnswer>;
  frontNow(signal?: AbortSignal): Promise<string>;
  treeMode(signal?: AbortSignal): ReadMode | Promise<ReadMode>;
}

export function createReadPolicy(start: ReadMode, platform: string, screenOnlyApps: boolean, phone: PolicyPhone): ReadPolicy {
  let base = start;
  let missedAt = -1;
  const mode = (): ReadMode => (base === "hybrid" && missedAt === phone.actions() ? "tree" : base);
  const apps = new Map<string, ScreenOnlyWhy>();
  const os = platform === "android" || platform === "ios" ? platform : null;
  if (screenOnlyApps && os) {
    for (const { app } of KNOWN_SCREEN_ONLY_APPS) {
      const id = appIdFor(app, os);
      if (id) apps.set(id, "known_problem");
    }
  }
  const perApp = () => mode() === "hybrid" && apps.size > 0;
  let nameable = true;
  const idOf = (app: string) => (os ? appIdFor(app, os) ?? app : app);
  const modeFor = (app: string | undefined): ReadMode => (perApp() && app && (apps.has(app) || apps.has(idOf(app))) ? "screen" : mode());
  const videoId = (app: string | undefined) => {
    const name = app ?? policy.front.app;
    return name ? idOf(name) : "";
  };
  const policy: ReadPolicy = {
    get base() { return mode(); },
    pictureGone() {
      if (base !== "hybrid") return false;
      base = "tree";
      return true;
    },
    pictureMissed() {
      missedAt = phone.actions();
    },
    isPictureMissed: () => base === "hybrid" && missedAt === phone.actions(),
    clearPictureMissed() {
      missedAt = -1;
    },
    apps,
    front: { app: "", at: -1, observed: false },
    modeFor,
    modeNow: () => modeFor(policy.front.app),
    know: (app, observed = false) => { policy.front = { app, at: phone.actions(), observed }; },
    observedApp: () => (policy.front.at === phone.actions() && policy.front.observed ? policy.front.app.trim() : ""),
    invalidateFront: () => {
      if (policy.front.observed) policy.front = { ...policy.front, observed: false };
    },
    enterVideo(app) {
      const id = videoId(app);
      if (!id || apps.has(id)) return false;
      apps.set(id, "video");
      return true;
    },
    leaveVideo(app) {
      const id = videoId(app);
      return apps.get(id) === "video" && apps.delete(id);
    },
    inVideo: (app) => apps.get(videoId(app)) === "video",
    async ask(signal) {
      const at = phone.actions();
      const answer = await phone.foregroundApp(signal);
      if (answer && "unsupported" in answer) nameable = false;
      const id = foregroundId(answer);
      const last = policy.front;
      if (id && at === phone.actions()) {
        policy.front = { app: id, at: id === last.app && last.observed ? last.at : at, observed: true };
      }
      return answer;
    },
    async frontNow(signal) {
      const at = phone.actions();
      const ask = async () => foregroundId(await policy.ask(signal).catch((e: unknown) => { if (signal?.aborted) throw e; return null; }));
      if ((policy.front.at !== at || !policy.front.observed) && (await ask()) && (policy.front.at !== at || !policy.front.observed)) {
        const again = await ask();
        if (again && at === phone.actions()) policy.front = { app: again, at, observed: true };
      }
      return policy.front.at === at && policy.front.observed ? policy.front.app : "";
    },
    treeMode(signal) {
      if (!perApp() || !nameable || (policy.front.at === phone.actions() && policy.front.observed)) return policy.modeNow();
      return policy.frontNow(signal).then(() => policy.modeNow());
    },
  };
  return policy;
}
