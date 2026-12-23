import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { HeldThings, switchedTools, switchesTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { LUSOR_SWITCHES, LusorToolsKind } from "./contract.ts";
import { LUSOR_DESCRIPTION, LUSOR_INSTRUCTIONS, lusorTools } from "./lusor-tools.ts";
import { lusorPlugin } from "./plugin.ts";

export default defineFacet((host) => {
  contribute(host, lusorPlugin.id("agent"), (part) => {
    const held = part.registry(HeldThings);
    switchedTools(part, LusorToolsKind, lusorTools(held));
    switchesTools(part, LusorToolsKind, {
      description: LUSOR_DESCRIPTION,
      instructions: LUSOR_INSTRUCTIONS,
      names: LUSOR_SWITCHES,
      seed: "Lusor",
    });
  });
});
