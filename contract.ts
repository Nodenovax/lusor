import type { IdOf } from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { lusorPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

export const LUSOR_SWITCHES = [
  "devices",
  "interact",
  "agent",
  "scrape",
  "crawl",
  "map",
  "search",
  "account",
] as const;

export const LusorToolsKind = lusorPlugin.thing("tools", toolSwitches(LUSOR_SWITCHES, "Lusor"));

export type LusorToolsId = IdOf<typeof LusorToolsKind>;
