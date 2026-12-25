import {
  ArrowBackIcon,
  CloudIcon,
  ComputerIcon,
  ErrorLine,
  type Held,
  HomeIcon,
  NotAvailable,
  OpenInNewIcon,
  RefreshIcon,
  StopCircleIcon,
  useAction,
  useHeld,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import type { SidePartProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { type ChangeEvent, type MouseEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  hasFetchedLiveFrame,
  isLiveTaskActive,
  isPaintedCloudFrameTapReady,
  LUSOR_DEVICES_DASHBOARD_URL,
  sameLiveFrameTarget,
  shouldPaintLiveFrame,
  validateLiveViewUrl,
  type LiveFrameTarget,
  type PaintedLiveFrame,
} from "./live-tracker.ts";
import styles from "./live-view-pane.module.css";
import { messages } from "./messages.ts";
import { LusorLiveView } from "./own.ts";

const LIVE_READ = ["live"] as const;

type ReadyHeld = Held<typeof LusorLiveView, typeof LIVE_READ>;
type LiveDevice = ReadyHeld["data"]["live"]["devices"][number];

interface DisplayedFrame extends PaintedLiveFrame {
  readonly url: string;
}

function deviceKindLabel(device: LiveDevice): string {
  switch (device.kind) {
    case "cloud":
      return device.platform === "ios" ? "Cloud iPhone" : "Cloud Android";
    case "emulator":
      return "Android Emulator";
    case "android_wifi":
      return "Android Wi-Fi";
    case "android_usb":
      return "Android USB";
    case "ios_simulator":
      return "iOS Simulator";
    case "ios_wda":
      return "iPhone WDA";
  }
}

function deviceOptionText(device: LiveDevice): string {
  const suffix = device.connected ? deviceKindLabel(device) : `${deviceKindLabel(device)}, ${device.state}`;
  return `${device.name} (${suffix})`;
}

export function LiveViewPane({ session }: SidePartProps<undefined>) {
  const { t } = useMessages(messages);
  const hold = useHeld(LusorLiveView, { session }, LIVE_READ);

  if (hold.kind === "loading") {
    return (
      <div className={styles.centered} data-lusor-live-view="loading">
        {t("liveViewLoading")}
      </div>
    );
  }
  if (hold.kind === "unavailable") {
    return (
      <div className={styles.centered} data-lusor-live-view="unavailable">
        <NotAvailable />
        {hold.why ? <span>{hold.why}</span> : null}
      </div>
    );
  }
  if (hold.kind === "failed") {
    return (
      <div className={styles.pane} data-lusor-live-view="failed">
        <ErrorLine text={hold.error} />
      </div>
    );
  }
  return <LiveViewReady held={hold.held} />;
}

function LiveViewReady({ held }: { readonly held: ReadyHeld }) {
  const { t } = useMessages(messages);
  const { live } = held.data;
  const control = held.can.control;

  const frameAction = useAction(held.plain);
  const refreshAction = useAction(held.plain);
  const controlAction = useAction(control);
  const screenshotAction = useAction(control);
  const inputAction = useAction(control);

  const [displayedFrame, setDisplayedFrame] = useState<DisplayedFrame | null>(null);
  const [loadedFrame, setLoadedFrame] = useState<PaintedLiveFrame | null>(null);
  const displayedFrameRef = useRef<DisplayedFrame | null>(null);
  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const fetchedTargetRef = useRef<LiveFrameTarget | null>(null);
  const wantedTargetRef = useRef<LiveFrameTarget | null>(null);
  const prevSelectionRef = useRef<{ readonly deviceId: string | null; readonly epoch: number }>({
    deviceId: live.selectedDeviceId,
    epoch: live.streamEpoch,
  });
  const frameActionRef = useRef(frameAction);
  frameActionRef.current = frameAction;
  const plainRef = useRef(held.plain);
  plainRef.current = held.plain;

  const replaceDisplayedFrame = useCallback((next: DisplayedFrame | null) => {
    if (displayedFrameRef.current !== null) {
      URL.revokeObjectURL(displayedFrameRef.current.url);
    }
    displayedFrameRef.current = next;
    if (next === null) {
      setLoadedFrame(null);
    }
    setDisplayedFrame(next);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (displayedFrameRef.current !== null) {
        URL.revokeObjectURL(displayedFrameRef.current.url);
        displayedFrameRef.current = null;
      }
    };
  }, []);

  const frameSeq = live.frame?.seq ?? null;
  const frameEpoch = live.frame?.epoch ?? null;
  const frameDeviceId = live.frame?.deviceId ?? null;

  useEffect(() => {
    const selectionChanged =
      prevSelectionRef.current.deviceId !== live.selectedDeviceId ||
      prevSelectionRef.current.epoch !== live.streamEpoch;
    prevSelectionRef.current = {
      deviceId: live.selectedDeviceId,
      epoch: live.streamEpoch,
    };

    const nextTarget: LiveFrameTarget | null =
      frameSeq !== null &&
      frameEpoch !== null &&
      frameDeviceId !== null &&
      live.selectedDeviceId !== null &&
      frameEpoch === live.streamEpoch &&
      frameDeviceId === live.selectedDeviceId
        ? { seq: frameSeq, epoch: frameEpoch, deviceId: frameDeviceId }
        : null;

    if (nextTarget === null) {
      wantedTargetRef.current = null;
      fetchedTargetRef.current = null;
      replaceDisplayedFrame(null);
      return;
    }

    if (selectionChanged) {
      fetchedTargetRef.current = null;
      replaceDisplayedFrame(null);
    }

    wantedTargetRef.current = nextTarget;
    if (inFlightRef.current || hasFetchedLiveFrame(fetchedTargetRef.current, nextTarget)) return;

    const pump = async (): Promise<void> => {
      inFlightRef.current = true;
      try {
        while (
          mountedRef.current &&
          wantedTargetRef.current !== null &&
          !hasFetchedLiveFrame(fetchedTargetRef.current, wantedTargetRef.current)
        ) {
          const target = wantedTargetRef.current;
          const result = await frameActionRef.current.overlap((ctx) =>
            plainRef.current.readFrame({ seq: target.seq, epoch: target.epoch }, ctx),
          );
          if (!mountedRef.current) return;
          const wanted = wantedTargetRef.current;
          if (wanted === null) break;
          if (
            result.kind !== "done" ||
            result.value === null ||
            !shouldPaintLiveFrame({
              wanted,
              requested: target,
              received: result.value,
              painted: fetchedTargetRef.current,
            })
          ) {
            if (sameLiveFrameTarget(wanted, target) || hasFetchedLiveFrame(fetchedTargetRef.current, wanted)) break;
            continue;
          }
          fetchedTargetRef.current = {
            seq: result.value.seq,
            epoch: result.value.epoch,
            deviceId: result.value.deviceId,
          };
          const copy = new Uint8Array(result.value.bytes);
          const blob = new Blob([copy], { type: result.value.mime });
          replaceDisplayedFrame({
            url: URL.createObjectURL(blob),
            seq: result.value.seq,
            epoch: result.value.epoch,
            deviceId: result.value.deviceId,
            geometrySeq: result.value.geometrySeq,
          });
        }
      } finally {
        inFlightRef.current = false;
      }
    };

    void pump();
  }, [frameSeq, frameEpoch, frameDeviceId, live.selectedDeviceId, live.streamEpoch, replaceDisplayedFrame]);

  const safeLiveViewUrl = validateLiveViewUrl(live.task?.liveViewUrl);
  const taskActive = isLiveTaskActive(live.task);
  const selectedDevice = live.devices.find((item) => item.id === live.selectedDeviceId) ?? null;

  const visibleFrame =
    displayedFrame !== null &&
    live.selectedDeviceId !== null &&
    displayedFrame.deviceId === live.selectedDeviceId &&
    displayedFrame.epoch === live.streamEpoch
      ? displayedFrame
      : null;

  const visibleLoadedFrame =
    loadedFrame !== null &&
    live.selectedDeviceId !== null &&
    loadedFrame.deviceId === live.selectedDeviceId &&
    loadedFrame.epoch === live.streamEpoch
      ? loadedFrame
      : null;

  const cloudDevices = live.devices.filter((item) => item.mode === "cloud");
  const localDevices = live.devices.filter((item) => item.mode === "local");
  const isCloudSelected = live.selectedRoute === "cloud" && selectedDevice !== null && selectedDevice.route === "cloud";
  const canRefreshCloudScreen = Boolean(control && isCloudSelected && live.selectedDeviceId !== null);
  const canTapLocal = Boolean(control && (live.selectedRoute === "adb" || live.selectedRoute === "wda"));
  const canSendCloudNavKeys = Boolean(control && live.cloudTapReady);
  const canTapCloud = isPaintedCloudFrameTapReady({
    canControl: Boolean(control),
    cloudTapReady: live.cloudTapReady,
    selectedDeviceId: live.selectedDeviceId,
    streamEpoch: live.streamEpoch,
    serverFrame: live.frame,
    paintedFrame: visibleLoadedFrame,
  });
  const canTapScreen = canTapLocal || canTapCloud;
  const canSendLocalNavKeys = Boolean(
    control && live.selectedDeviceId !== null && (live.selectedRoute === "adb" || live.selectedRoute === "wda"),
  );
  const canSendNavKeys = canSendLocalNavKeys || canSendCloudNavKeys;
  const isWatchingCloudRun = live.selectedRoute === "cloud" && taskActive;

  const badgeKey = isWatchingCloudRun && live.streamStatus === "streaming" ? "cloud_run" : live.streamStatus;
  const badgeText =
    badgeKey === "cloud_run"
      ? t("liveViewStatusCloudRun")
      : live.streamStatus === "streaming"
        ? t("liveViewStatusStreaming")
        : live.streamStatus === "connecting"
          ? t("liveViewStatusConnecting")
          : live.streamStatus === "error"
            ? t("liveViewStatusError")
            : t("liveViewStatusIdle");

  const handleSelectPhone = (event: ChangeEvent<HTMLSelectElement>) => {
    if (control === undefined) return;
    const nextId = event.currentTarget.value;
    if (nextId === "") {
      void controlAction.run((ctx) => control.stopStream({}, ctx));
      return;
    }
    void controlAction.run((ctx) => control.startStream({ deviceId: nextId }, ctx));
  };

  const handleRefresh = () => {
    void refreshAction.run((ctx) => held.plain.refreshDevices({}, ctx));
  };

  const handleRefreshScreen = () => {
    if (control === undefined || !isCloudSelected || live.selectedDeviceId === null) return;
    const deviceId = live.selectedDeviceId;
    void screenshotAction.run((ctx) => control.refreshScreenshot({ deviceId }, ctx));
  };

  const handleStopTask = () => {
    if (control === undefined || live.task === null) return;
    const taskId = live.task.taskId;
    void controlAction.run((ctx) => control.stopTask({ taskId }, ctx));
  };

  const handleImageLoad = (frame: DisplayedFrame) => {
    if (!mountedRef.current) return;
    if (displayedFrameRef.current?.url !== frame.url) return;
    setLoadedFrame({
      seq: frame.seq,
      epoch: frame.epoch,
      deviceId: frame.deviceId,
      geometrySeq: frame.geometrySeq,
    });
  };

  const handleImageClick = (event: MouseEvent<HTMLImageElement>) => {
    if (control === undefined || !canTapScreen || live.selectedDeviceId === null) {
      return;
    }
    const targetFrame = live.selectedRoute === "cloud" ? visibleLoadedFrame : visibleFrame;
    if (
      targetFrame === null ||
      targetFrame.deviceId !== live.selectedDeviceId ||
      targetFrame.epoch !== live.streamEpoch
    ) {
      return;
    }
    if (live.selectedRoute === "cloud" && targetFrame.geometrySeq === null) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    const { deviceId, epoch, seq: frameSeq, geometrySeq } = targetFrame;
    void inputAction.overlap((ctx) =>
      control.tap(
        {
          deviceId,
          epoch,
          x,
          y,
          frameSeq,
          ...(geometrySeq !== null ? { geometrySeq } : {}),
        },
        ctx,
      ),
    );
  };

  const handleNavKey = (key: "back" | "home") => {
    if (control === undefined || !canSendNavKeys || live.selectedDeviceId === null) return;
    const deviceId = live.selectedDeviceId;
    const epoch = live.streamEpoch;
    void inputAction.overlap((ctx) => control.key({ deviceId, epoch, key }, ctx));
  };

  const handleShowCloudRun = () => {
    if (control === undefined) return;
    const targetId =
      (live.task?.deviceId && cloudDevices.some((device) => device.id === live.task?.deviceId)
        ? live.task.deviceId
        : cloudDevices[0]?.id) ?? null;
    if (targetId !== null) {
      void controlAction.run((ctx) => control.startStream({ deviceId: targetId }, ctx));
      return;
    }
    void controlAction.run((ctx) => control.stopStream({}, ctx));
  };

  const externalCloudHref = taskActive && safeLiveViewUrl !== null ? safeLiveViewUrl : LUSOR_DEVICES_DASHBOARD_URL;

  return (
    <div className={styles.pane} data-lusor-live-view={badgeKey}>
      <div className={styles.toolbar}>
        <select
          aria-label={t("liveViewPickerLabel")}
          className={styles.picker}
          data-lusor-phone-picker=""
          disabled={!live.canControl || controlAction.pending}
          onChange={handleSelectPhone}
          value={live.selectedDeviceId ?? ""}
        >
          <option value="">{live.devices.length === 0 ? t("liveViewNoPhones") : t("liveViewChoosePhone")}</option>
          {cloudDevices.length > 0 ? (
            <optgroup label="Lusor Cloud">
              {cloudDevices.map((device) => (
                <option key={device.id} value={device.id}>
                  {deviceOptionText(device)}
                </option>
              ))}
            </optgroup>
          ) : null}
          {localDevices.length > 0 ? (
            <optgroup label="This computer">
              {localDevices.map((device) => (
                <option key={device.id} value={device.id}>
                  {deviceOptionText(device)}
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>

        <button
          aria-label={t("liveViewRefresh")}
          className={styles.iconButton}
          data-lusor-refresh=""
          disabled={refreshAction.pending}
          onClick={handleRefresh}
          title={t("liveViewRefresh")}
          type="button"
        >
          <span className={styles.icon}>
            <RefreshIcon />
          </span>
        </button>

        <span className={styles.statusBadge} data-status={badgeKey}>
          <span aria-hidden="true" className={styles.statusDot} />
          {badgeText}
        </span>
      </div>

      {live.task !== null ? (
        <div className={styles.taskBar} data-lusor-live-task={live.task.status}>
          <span className={styles.taskLabel}>
            {live.task.kind}: {live.task.status}
          </span>
          {!isWatchingCloudRun && taskActive && safeLiveViewUrl !== null && control !== undefined ? (
            <button
              className={styles.button}
              disabled={controlAction.pending}
              onClick={handleShowCloudRun}
              type="button"
            >
              {t("liveViewStatusCloudRun")}
            </button>
          ) : null}
          {safeLiveViewUrl !== null ? (
            <a
              className={styles.link}
              href={safeLiveViewUrl}
              rel="noopener noreferrer"
              target="_blank"
            >
              <span className={styles.icon}>
                <OpenInNewIcon />
              </span>
              {t("liveViewOpenInLusor")}
            </a>
          ) : null}
          {taskActive && control !== undefined ? (
            <button
              className={`${styles.button} ${styles.dangerButton}`}
              data-lusor-stop-task=""
              disabled={controlAction.pending}
              onClick={handleStopTask}
              type="button"
            >
              <span className={styles.icon}>
                <StopCircleIcon />
              </span>
              {t("liveViewStopTask")}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className={styles.stage} data-lusor-stage="">
        {visibleFrame !== null ? (
          <img
            alt={selectedDevice ? selectedDevice.name : t("liveViewTitle")}
            className={canTapScreen ? styles.screenInteractive : styles.screenImage}
            data-lusor-screen-image=""
            draggable={false}
            onClick={canTapScreen ? handleImageClick : undefined}
            onLoad={() => handleImageLoad(visibleFrame)}
            src={visibleFrame.url}
          />
        ) : (
          <div className={styles.emptyState}>
            <span className={styles.emptyIcon}>
              {selectedDevice?.mode === "local" ? <ComputerIcon /> : <CloudIcon />}
            </span>
            <span>
              {live.streamStatus === "connecting"
                ? t("liveViewStatusConnecting")
                : selectedDevice?.route === "cloud"
                  ? t("liveViewCloudIdleHint")
                  : t("liveViewEmptyPrompt")}
            </span>
            <div className={styles.emptyActions}>
              {canRefreshCloudScreen ? (
                <button
                  className={styles.button}
                  data-lusor-refresh-screen=""
                  disabled={screenshotAction.pending || controlAction.pending}
                  onClick={handleRefreshScreen}
                  type="button"
                >
                  <span className={styles.icon}>
                    <RefreshIcon />
                  </span>
                  {screenshotAction.pending ? t("liveViewRefreshingScreen") : t("liveViewRefreshScreen")}
                </button>
              ) : null}
              <a
                className={styles.link}
                href={externalCloudHref}
                rel="noopener noreferrer"
                target="_blank"
              >
                <span className={styles.icon}>
                  <OpenInNewIcon />
                </span>
                {t("liveViewOpenInLusor")}
              </a>
            </div>
          </div>
        )}
      </div>

      {canSendLocalNavKeys ? (
        <div className={styles.controls}>
          <button
            className={styles.button}
            data-lusor-key="back"
            disabled={inputAction.pending}
            onClick={() => handleNavKey("back")}
            type="button"
          >
            <span className={styles.icon}>
              <ArrowBackIcon />
            </span>
            {t("liveViewBack")}
          </button>
          <button
            className={styles.button}
            data-lusor-key="home"
            disabled={inputAction.pending}
            onClick={() => handleNavKey("home")}
            type="button"
          >
            <span className={styles.icon}>
              <HomeIcon />
            </span>
            {t("liveViewHome")}
          </button>
        </div>
      ) : (isCloudSelected || canSendCloudNavKeys) && (visibleFrame !== null || canSendCloudNavKeys) ? (
        <div className={styles.controls}>
          {canSendCloudNavKeys ? (
            <>
              <button
                className={styles.button}
                data-lusor-key="back"
                disabled={inputAction.pending}
                onClick={() => handleNavKey("back")}
                type="button"
              >
                <span className={styles.icon}>
                  <ArrowBackIcon />
                </span>
                {t("liveViewBack")}
              </button>
              <button
                className={styles.button}
                data-lusor-key="home"
                disabled={inputAction.pending}
                onClick={() => handleNavKey("home")}
                type="button"
              >
                <span className={styles.icon}>
                  <HomeIcon />
                </span>
                {t("liveViewHome")}
              </button>
            </>
          ) : null}
          {visibleFrame !== null && canRefreshCloudScreen ? (
            <button
              className={styles.button}
              data-lusor-refresh-screen=""
              disabled={screenshotAction.pending || controlAction.pending}
              onClick={handleRefreshScreen}
              type="button"
            >
              <span className={styles.icon}>
                <RefreshIcon />
              </span>
              {screenshotAction.pending ? t("liveViewRefreshingScreen") : t("liveViewRefreshScreen")}
            </button>
          ) : null}
          {visibleFrame !== null ? (
            <a
              className={styles.link}
              href={externalCloudHref}
              rel="noopener noreferrer"
              target="_blank"
            >
              <span className={styles.icon}>
                <OpenInNewIcon />
              </span>
              {t("liveViewOpenInLusor")}
            </a>
          ) : null}
        </div>
      ) : null}

      {!live.canControl ? (
        <div className={styles.hint}>{t("liveViewReadOnly")}</div>
      ) : live.selectedRoute === "simctl" ? (
        <div className={styles.hint}>{t("liveViewSimctlHint")}</div>
      ) : canTapLocal ? (
        <div className={styles.hint}>{t("liveViewLocalTapHint")}</div>
      ) : isCloudSelected && !selectedDevice.connected ? (
        <div className={styles.hint}>{t("liveViewCloudOfflineHint")}</div>
      ) : canTapCloud ? (
        <div className={styles.hint}>{t("liveViewCloudTapHint")}</div>
      ) : isCloudSelected && selectedDevice.connected ? (
        <div className={styles.hint}>{t("liveViewCloudWaitingGeometryHint")}</div>
      ) : null}

      <div className={styles.errors}>
        <ErrorLine text={live.streamError ?? undefined} />
        <ErrorLine text={live.cloudError ?? undefined} />
        <ErrorLine text={live.localError ?? undefined} />
        <ErrorLine text={controlAction.error} />
        <ErrorLine text={screenshotAction.error} />
        <ErrorLine text={inputAction.error} />
        <ErrorLine text={refreshAction.error} />
      </div>
    </div>
  );
}
