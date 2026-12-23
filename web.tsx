import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
  ActionRow,
  AppsIcon,
  CheckIcon,
  CheckRow,
  DeleteIcon,
  ErrorLine,
  InputRow,
  plugin as webPlugin,
  RowHeading,
  RowList,
  RowNote,
  type ThingSettingsProps,
  useAction,
  useHeld,
  useMessages,
  ValueRow,
  VisibilityIcon,
} from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import { LUSOR_SWITCHES, LusorToolsKind } from "./contract.ts";
import { LiveViewPane } from "./live-view-pane.tsx";
import { messages } from "./messages.ts";
import { LusorCloudConfig } from "./own.ts";

const CONFIG_READ = ["config"] as const;
const lusorWeb = webPlugin("lusor.phone-use");

export const LiveViewSidePart = lusorWeb.sidePart<undefined>("live-view");

export default defineFacet((_host, self) => {
  self.contribute(Translations, messages.translations);
  self.contribute(SessionParts, [
    sidePart({
      token: LiveViewSidePart,
      title: messages.message("liveViewTitle"),
      icon: VisibilityIcon,
      component: LiveViewPane,
      opens: "menu",
      placement: "beside",
    }),
  ]);
  switchesPage(self, LusorToolsKind, {
    makeRow: CheckRow,
    title: messages.message("kindTitle"),
    icon: AppsIcon,
    switches: LUSOR_SWITCHES,
    note: messages.message("toolsNote"),
    hiddenLine: messages.message("toolsHidden"),
    labels: {
      devices: { label: messages.message("toolDevices") },
      interact: { label: messages.message("toolInteract") },
      agent: { label: messages.message("toolAgent") },
      scrape: { label: messages.message("toolScrape") },
      crawl: { label: messages.message("toolCrawl") },
      map: { label: messages.message("toolMap") },
      search: { label: messages.message("toolSearch") },
      account: { label: messages.message("toolAccount") },
    },
    more: LusorCloudSettings,
  });
});

function LusorCloudSettings({ workspace, thing, readOnly }: ThingSettingsProps) {
  const { t } = useMessages(messages);
  const hold = useHeld(LusorCloudConfig, { workspace, thing }, CONFIG_READ);
  const edit = readOnly || hold.kind !== "ready" ? undefined : hold.held.can.edit;
  const action = useAction(edit);
  const scopeKey = `${workspace}:${thing}`;
  const [draftScope, setDraftScope] = useState(scopeKey);
  const [apiKey, setApiKey] = useState("");
  const [baseUrlDraft, setBaseUrlDraft] = useState<string | undefined>(undefined);
  const [savedNotice, setSavedNotice] = useState(false);

  if (draftScope !== scopeKey) {
    setDraftScope(scopeKey);
    setApiKey("");
    setBaseUrlDraft(undefined);
    setSavedNotice(false);
  }

  if (hold.kind === "loading" || hold.kind === "unavailable") return null;
  if (hold.kind === "failed") return <ErrorLine text={hold.error} />;

  const { config } = hold.held.data;
  const baseUrlValue = baseUrlDraft ?? config.baseUrl;
  const trimmedKey = apiKey.trim();
  const trimmedUrl = baseUrlDraft?.trim();
  const urlChanged = trimmedUrl !== undefined && trimmedUrl !== config.baseUrl;
  const hasChanges = trimmedKey.length > 0 || urlChanged;

  const sourceLabel =
    config.source === "saved"
      ? t("sourceSaved")
      : config.source === "shell"
        ? t("sourceShell")
        : config.source === "env"
          ? t("sourceEnv")
          : t("sourceNone");

  const save = async (): Promise<void> => {
    if (edit === undefined || !hasChanges || action.pending) return;
    const payload: { apiKey?: string; baseUrl?: string } = {};
    if (trimmedKey.length > 0) {
      payload.apiKey = trimmedKey;
      payload.baseUrl = baseUrlValue.trim();
    } else if (trimmedUrl !== undefined) {
      payload.baseUrl = trimmedUrl;
    }
    const result = await action.run((ctx) => edit.saveConfig(payload, ctx));
    if (result.kind === "done") {
      setApiKey("");
      setBaseUrlDraft(undefined);
      setSavedNotice(true);
    }
  };

  const clearKey = async (): Promise<void> => {
    if (edit === undefined || config.source !== "saved" || action.pending) return;
    const result = await action.run((ctx) => edit.clearApiKey({}, ctx));
    if (result.kind === "done") {
      setApiKey("");
      setBaseUrlDraft(undefined);
      setSavedNotice(false);
    }
  };

  return (
    <>
      <RowHeading>{t("cloudHeading")}</RowHeading>
      <RowList data={{ "data-lusor-cloud": config.source }}>
        <ValueRow
          data={{ "data-lusor-source": config.source }}
          description={config.baseUrl.length > 0 ? config.baseUrl : undefined}
          label={t("connectionLabel")}
          value={sourceLabel}
        />
        {edit === undefined ? null : (
          <>
            <InputRow
              data={{ "data-lusor-api-key": "" }}
              label={t("apiKeyLabel")}
              onChange={(next) => {
                if (baseUrlDraft === undefined && next.trim().length > 0) {
                  setBaseUrlDraft(config.baseUrl);
                }
                setApiKey(next);
                setSavedNotice(false);
              }}
              onSubmit={() => void save()}
              placeholder={t("apiKeyPlaceholder")}
              secret={true}
              value={apiKey}
            />
            <InputRow
              data={{ "data-lusor-api-url": "" }}
              label={t("apiUrlLabel")}
              onChange={(next) => {
                setBaseUrlDraft(next);
                setSavedNotice(false);
              }}
              onSubmit={() => void save()}
              placeholder={t("apiUrlPlaceholder")}
              value={baseUrlValue}
            />
            <ActionRow
              data={{ "data-lusor-save": "" }}
              disabled={!hasChanges || action.pending}
              Icon={CheckIcon}
              label={action.pending ? t("saving") : t("saveSettings")}
              onChoose={() => void save()}
            />
            {config.source === "saved" ? (
              <ActionRow
                data={{ "data-lusor-clear-key": "" }}
                danger={true}
                disabled={action.pending}
                Icon={DeleteIcon}
                label={t("removeSavedKey")}
                onChoose={() => void clearKey()}
              />
            ) : null}
          </>
        )}
      </RowList>
      <ErrorLine text={action.error} />
      {savedNotice && action.error === undefined ? <RowNote>{t("savedNotice")}</RowNote> : null}
      <RowNote>{t("cloudNote")}</RowNote>
    </>
  );
}
