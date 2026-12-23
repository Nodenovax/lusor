import { agentKind, agentTool } from "@earendil-works/pi-roam/v1";
import { LusorToolsKind } from "./contract.ts";

export const LUSOR_TOOLS = agentKind(LusorToolsKind.name);

export const LUSOR_DEVICES = agentTool(LusorToolsKind.name, "devices");
export const LUSOR_INTERACT = agentTool(LusorToolsKind.name, "interact");
export const LUSOR_AGENT = agentTool(LusorToolsKind.name, "agent");
export const LUSOR_SCRAPE = agentTool(LusorToolsKind.name, "scrape");
export const LUSOR_CRAWL = agentTool(LusorToolsKind.name, "crawl");
export const LUSOR_MAP = agentTool(LusorToolsKind.name, "map");
export const LUSOR_SEARCH = agentTool(LusorToolsKind.name, "search");
export const LUSOR_ACCOUNT = agentTool(LusorToolsKind.name, "account");
