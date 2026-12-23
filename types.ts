export type JsonPrimitive = null | boolean | number | string;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export type Mode = "local" | "cloud";

export type DeviceAction = "list" | "get" | "occupancy";
export type AgentAction = "start" | "status" | "reply" | "stop";
export type AccountAction =
  | "balance"
  | "connect_phone"
  | "catalog"
  | "installs"
  | "install_app"
  | "add_phone"
  | "remove_phone"
  | "wipe_phone";

export type PressKey =
  | "Enter"
  | "Backspace"
  | "Tab"
  | "Escape"
  | "ArrowUp"
  | "ArrowDown"
  | "ArrowLeft"
  | "ArrowRight"
  | "Search";

export type DirectSelector = {
  text?: string;
  desc?: string;
  res?: string;
  describe?: string;
  index?: number;
};

export type DirectAction =
  | { type: "tap"; ref: string; seq?: number; stealth?: boolean }
  | { type: "tap"; text: string; index?: number; stealth?: boolean }
  | { type: "tap"; desc: string; index?: number; stealth?: boolean }
  | { type: "tap"; res: string; index?: number; stealth?: boolean }
  | { type: "tap"; describe: string; stealth?: boolean }
  | { type: "tap"; x: number; y: number; stealth?: boolean }
  | { type: "fill"; ref: string; seq?: number; text: string; clear?: boolean; stealth?: boolean }
  | { type: "fill"; selector: DirectSelector; text: string; clear?: boolean; stealth?: boolean }
  | { type: "swipe"; startX: number; startY: number; endX: number; endY: number; durationMs?: number; stealth?: boolean }
  | { type: "type"; text: string; clear?: boolean; stealth?: boolean }
  | { type: "key"; key: PressKey }
  | { type: "key"; keyCode: number }
  | { type: "openApp"; app: string; activity?: string }
  | { type: "stopApp"; app: string }
  | { type: "wait"; ms: number }
  | { type: "setClipboard"; text: string }
  | { type: "openUrl"; url?: string; app?: string; action?: string; extras?: Record<string, string | number | boolean> }
  | { type: "state" | "back" | "home" | "recent" | "clear" | "screenshot" };

export type DevicesInput = {
  action?: DeviceAction;
  device_id?: string;
  mode?: Mode;
  wda_url?: string;
};

export type PhoneInfo = {
  id: string;
  mode: Mode;
  connected: boolean;
  state?: string;
  nextStep?: string;
  name?: string;
  platform?: string;
  tier?: string;
  model?: string;
  osVersion?: string;
  appVersion?: string;
  udid?: string;
  wdaUrl?: string;
  pairedAt?: string;
};

export type DevicesAnswer = {
  summary: string;
  action: DeviceAction;
  phones?: PhoneInfo[];
  cloudError?: string;
  localError?: string;
  phone?: PhoneInfo;
  deviceId?: string;
  free?: boolean;
  active?: {
    taskId: string;
    startedAt?: string;
    source?: string;
    agentName?: string;
  };
  queue?: {
    taskId: string;
    agentName: string;
    queuedAt: string;
  }[];
};

export type InteractInput = {
  url?: string;
  id?: string;
  prompt?: string;
  code?: string;
  direct?: DirectAction[];
  formats?: ("markdown" | "screenshot")[];
  device?: string;
  fresh_launch?: boolean;
  stop?: boolean;
  wait_seconds?: number;
  mode?: Mode;
  wda_url?: string;
};

export type InteractAnswer = {
  summary: string;
  id: string;
  status: string;
  finished: boolean;
  error?: string;
  creditsUsed?: number;
  liveViewUrl?: string;
  output?: JsonValue;
  markdown?: string;
  json?: JsonValue;
  screenshot?: string;
  screenshots?: string[];
  recordingUrl?: string;
  sessionSeconds?: number;
};

export type AgentInput = {
  action?: AgentAction;
  prompt?: string;
  schema?: JsonObject;
  device?: string;
  max_credits?: number;
  id?: string;
  reply?: string;
  wait_seconds?: number;
  mode?: Mode;
  wda_url?: string;
};

export type AgentAnswer = {
  summary: string;
  id: string;
  status: string;
  finished: boolean;
  error?: string;
  creditsUsed?: number;
  liveViewUrl?: string;
  output?: JsonValue;
  stopReason?: string;
  recordingUrl?: string;
  question?: {
    text?: string;
    options?: string[];
    kind?: string;
    secret: boolean;
  };
};

export type ScrapeInput = {
  url?: string;
  formats?: ("markdown" | "json" | "screenshot")[];
  schema?: JsonObject;
  device?: string;
  max_screens?: number;
  fresh_launch?: boolean;
  read?: "hybrid" | "screen";
  wait_seconds?: number;
  id?: string;
  mode?: Mode;
  wda_url?: string;
};

export type ScrapeAnswer = {
  summary: string;
  id: string;
  status: string;
  finished: boolean;
  error?: string;
  creditsUsed?: number;
  liveViewUrl?: string;
  url?: string;
  title?: string;
  markdown?: string;
  json?: JsonValue;
  screenshot?: string;
  screenshots?: string[];
  screensRead?: number;
  reachedEnd?: boolean;
  unverified?: string[];
};

export type CrawlInput = {
  url?: string;
  limit?: number;
  max_depth?: number;
  include_paths?: string[];
  exclude_paths?: string[];
  device?: string;
  wait_seconds?: number;
  id?: string;
  offset?: number;
  mode?: Mode;
  wda_url?: string;
};

export type CrawlPageData = {
  url: string;
  title?: string;
  depth: number;
  screensRead: number;
  reachedEnd: boolean;
  handle?: string;
  markdown?: string;
  warning?: string;
};

export type CrawlAnswer = {
  summary: string;
  id: string;
  status: string;
  finished: boolean;
  error?: string;
  creditsUsed?: number;
  liveViewUrl?: string;
  completed?: number;
  total?: number;
  pages?: CrawlPageData[];
  offset?: number;
  nextOffset?: number;
  totalPages?: number;
  stoppedAt?: {
    url: string;
    handle?: string;
  };
};

export type MapInput = {
  url: string;
  search?: string;
  limit?: number;
  mode?: Mode;
};

export type MapAnswer = {
  summary: string;
  url: string;
  links: { url: string; title?: string }[];
  coverage: { recorded: number; base: number };
  message?: string;
};

export type SearchInput = {
  query?: string;
  app?: string;
  limit?: number;
  device?: string;
  wait_seconds?: number;
  id?: string;
  mode?: Mode;
};

export type SearchVideoData = {
  handle?: string;
  caption?: string;
  likes?: string;
  comments?: string;
  scenes?: string[];
  answer?: string;
};

export type SearchAnswer = {
  summary: string;
  id: string;
  status: string;
  finished: boolean;
  error?: string;
  creditsUsed?: number;
  liveViewUrl?: string;
  videos?: SearchVideoData[];
  warning?: string;
  recordingUrl?: string;
};

export type AccountInput = {
  action: AccountAction;
  platform?: "iphone" | "android";
  device_id?: string;
  app_id?: string;
  search?: string;
  mode?: Mode;
};

export type AccountAnswer = {
  summary: string;
  action: AccountAction;
  workspaceId?: string;
  workspaceName?: string;
  plan?: string;
  creditsRemaining?: number;
  platform?: string;
  link?: string;
  guide?: string;
  needs?: string[];
  steps?: string[];
  apps?: {
    package: string;
    name: string;
    developer?: string;
    category?: string;
    version?: string;
  }[];
  deviceId?: string;
  installs?: {
    package: string;
    status: string;
    error?: string;
    updatedAt: string;
  }[];
  applied?: boolean;
};
