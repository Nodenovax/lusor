import { isLusorApiError, type LusorApiClient } from './api';
import {
  deviceStatusLabel,
  deviceStatusOf,
  type DirectAction,
  type InteractTaskStatus,
  type InteractTurnResult,
  type LusorDevice,
  type ValidatedLiveViewUrl,
} from './types';
import type { HostToWebviewMessage } from './webview-html';

export const CONCURRENT_ACTION_ERROR =
  'Another action is already running on this phone. Wait for it to finish before sending another input.';

export const SESSION_ENDED_ERROR =
  'The previous session ended. Refresh the screen before repeating your action.';

export const STALE_SCREEN_ERROR = 'The displayed screen is out of date. Refresh the screen before repeating your action.';

export const NO_ACTIVE_STREAM_MESSAGE =
  'No active run on this phone right now. Live Stream watches an active run, while Direct Control lets you view screenshots and send taps, swipes, and text interactively.';

export const ACTIVE_RUN_NO_LIVE_LINK_MESSAGE =
  'The active run on this phone does not have a ticketed Live View link. Live Stream watches an active run, while Direct Control lets you view screenshots and send taps, swipes, and text interactively.';

export function isReadOnlyDirectActions(actions: readonly DirectAction[]): boolean {
  return actions.length > 0 && actions.every((action) => action.type === 'screenshot');
}

export function isActiveRunStatus(status: InteractTaskStatus): boolean {
  return status === 'processing' || status === 'awaiting_human';
}

export function isTerminalRunStatus(status: InteractTaskStatus): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled';
}

export type DirectContinueRecovery =
  | { readonly kind: 'preserve_session'; readonly errorMessage: string }
  | { readonly kind: 'restart_read_only'; readonly clearSession: true }
  | {
      readonly kind: 'fail_mutating_ended';
      readonly clearSession: true;
      readonly errorMessage: string;
    }
  | { readonly kind: 'rethrow' };

export function decideContinueInteractRecovery(
  err: unknown,
  actions: readonly DirectAction[],
): DirectContinueRecovery {
  if (!isLusorApiError(err)) {
    return { kind: 'rethrow' };
  }
  if (err.statusCode === 409) {
    return { kind: 'preserve_session', errorMessage: err.message };
  }
  if (err.statusCode === 404) {
    if (isReadOnlyDirectActions(actions)) {
      return { kind: 'restart_read_only', clearSession: true };
    }
    return {
      kind: 'fail_mutating_ended',
      clearSession: true,
      errorMessage: SESSION_ENDED_ERROR,
    };
  }
  return { kind: 'rethrow' };
}

type ActiveRunLookupResult =
  | { readonly kind: 'aborted' }
  | {
      readonly kind: 'stream';
      readonly sessionId: string;
      readonly liveViewUrl: ValidatedLiveViewUrl;
    }
  | { readonly kind: 'active_no_link' }
  | { readonly kind: 'none' };

export type LiveViewApiClient = Pick<
  LusorApiClient,
  'startInteract' | 'continueInteract' | 'stopInteract' | 'getDeviceOccupancy' | 'getActiveTaskLiveView'
>;

export interface LiveViewControllerDeps {
  readonly getClient: () => Promise<LiveViewApiClient | null>;
  readonly getWorkspaceId: () => string | undefined;
  readonly postMessage: (message: HostToWebviewMessage) => void;
  readonly onDevicesChanged?: () => void;
}

export class LiveViewController {
  private device: LusorDevice;
  private sessionId: string | null = null;
  private watchedSessionId: string | null = null;
  private liveViewUrl: ValidatedLiveViewUrl | null = null;
  private liveViewSessionId: string | null = null;
  private inFlight: AbortController | null = null;
  private disposed = false;
  private screenInvalidated = false;

  constructor(
    device: LusorDevice,
    private readonly deps: LiveViewControllerDeps,
  ) {
    this.device = device;
  }

  get currentSessionId(): string | null {
    return this.sessionId;
  }

  get currentWatchedSessionId(): string | null {
    return this.watchedSessionId;
  }

  get currentLiveViewUrl(): ValidatedLiveViewUrl | null {
    return this.liveViewUrl;
  }

  get isBusy(): boolean {
    return this.inFlight !== null;
  }

  updateDevice(device: LusorDevice): void {
    this.device = device;
    if (this.inFlight !== null) return;
    const status = deviceStatusOf(device);
    this.post({
      type: 'status',
      status,
      statusLabel: deviceStatusLabel(status),
      busyText: null,
      sessionId: this.sessionId,
    });
  }

  dispose(): string | null {
    this.disposed = true;
    this.inFlight?.abort();
    this.inFlight = null;
    const activeSession = this.sessionId;
    this.sessionId = null;
    this.watchedSessionId = null;
    this.liveViewUrl = null;
    this.liveViewSessionId = null;
    this.screenInvalidated = false;
    return activeSession;
  }

  private post(message: HostToWebviewMessage): void {
    if (this.disposed) return;
    this.deps.postMessage(message);
  }

  private postIdleStatus(): void {
    const status = deviceStatusOf(this.device);
    this.post({
      type: 'status',
      status,
      statusLabel: deviceStatusLabel(status),
      busyText: null,
      sessionId: this.sessionId,
    });
  }

  private clearLiveViewIfOwnedBy(ownerSessionId: string | null, switchToDirect = false): void {
    if (!ownerSessionId || this.liveViewSessionId !== ownerSessionId) return;
    this.liveViewUrl = null;
    this.liveViewSessionId = null;
    this.post({
      type: 'liveView',
      url: null,
      sessionId: this.sessionId,
      switchToStream: false,
      ...(switchToDirect ? { switchToDirect: true } : {}),
    });
  }

  private clearAnyLiveView(switchToDirect = false): void {
    const hadUrl = this.liveViewUrl !== null;
    this.liveViewUrl = null;
    this.liveViewSessionId = null;
    if (hadUrl || switchToDirect) {
      this.post({
        type: 'liveView',
        url: null,
        sessionId: this.sessionId,
        switchToStream: false,
        ...(switchToDirect ? { switchToDirect: true } : {}),
      });
    }
  }

  async openInitialView(): Promise<void> {
    await this.connectActiveRunOrScreenshot({
      notifyWhenNoActiveStream: false,
      fallbackBusyText: 'Capturing screen…',
      fallbackErrorMessage: 'Failed to open Live View.',
    });
  }

  async startLiveStream(): Promise<void> {
    await this.connectActiveRunOrScreenshot({
      notifyWhenNoActiveStream: true,
      fallbackBusyText: 'Capturing Direct Control screen…',
      fallbackErrorMessage: 'Failed to start Live View stream.',
    });
  }

  private async lookupActiveRun(
    client: LiveViewApiClient,
    signal: AbortSignal,
  ): Promise<ActiveRunLookupResult> {
    const workspaceId = this.deps.getWorkspaceId();
    const occupancy = await client.getDeviceOccupancy(workspaceId, this.device.id, signal);
    if (signal.aborted) return { kind: 'aborted' };

    const activeSessionId = occupancy.active?.sessionId ?? null;
    if (!activeSessionId) return { kind: 'none' };

    let activeTask = null;
    try {
      activeTask = await client.getActiveTaskLiveView(activeSessionId, {
        workspaceId,
        signal,
      });
    } catch (err) {
      if (isLusorApiError(err) && err.statusCode === 404) {
        activeTask = null;
      } else {
        throw err;
      }
    }
    if (signal.aborted) return { kind: 'aborted' };

    if (!activeTask || !isActiveRunStatus(activeTask.status)) {
      return { kind: 'none' };
    }

    if (activeTask.liveViewUrl) {
      return {
        kind: 'stream',
        sessionId: activeTask.id,
        liveViewUrl: activeTask.liveViewUrl,
      };
    }

    return { kind: 'active_no_link' };
  }

  private async connectActiveRunOrScreenshot(options: {
    readonly notifyWhenNoActiveStream: boolean;
    readonly fallbackBusyText: string;
    readonly fallbackErrorMessage: string;
  }): Promise<void> {
    if (this.inFlight !== null) {
      this.post({ type: 'error', message: CONCURRENT_ACTION_ERROR });
      return;
    }

    const controller = new AbortController();
    this.inFlight = controller;

    try {
      const client = await this.deps.getClient();
      if (!client) {
        if (!controller.signal.aborted) {
          this.post({
            type: 'error',
            message: 'Set your Lusor API key first (Lusor: Set API Key) to start Live View.',
          });
        }
        return;
      }
      if (controller.signal.aborted) return;

      this.post({
        type: 'status',
        status: 'busy',
        statusLabel: 'Connecting',
        busyText: 'Checking active run…',
        sessionId: this.sessionId,
      });

      const lookup = await this.lookupActiveRun(client, controller.signal);
      switch (lookup.kind) {
        case 'aborted':
          return;

        case 'stream':
          this.watchedSessionId = lookup.sessionId;
          this.liveViewUrl = lookup.liveViewUrl;
          this.liveViewSessionId = lookup.sessionId;
          this.post({
            type: 'liveView',
            url: lookup.liveViewUrl,
            sessionId: this.sessionId,
            switchToStream: true,
          });
          this.post({
            type: 'status',
            status: 'ready',
            statusLabel: 'Streaming',
            busyText: null,
            sessionId: this.sessionId,
          });
          return;

        case 'active_no_link':
          this.watchedSessionId = null;
          this.clearAnyLiveView(true);
          this.post({
            type: 'error',
            message: ACTIVE_RUN_NO_LIVE_LINK_MESSAGE,
          });
          this.postIdleStatus();
          return;

        case 'none': {
          this.watchedSessionId = null;
          this.clearAnyLiveView(true);
          this.post({
            type: 'status',
            status: 'busy',
            statusLabel: 'Capturing',
            busyText: options.fallbackBusyText,
            sessionId: this.sessionId,
          });

          const completed = await this.executeDirectActions(
            client,
            [{ type: 'screenshot' }],
            controller,
            false,
          );
          if (!controller.signal.aborted && completed && options.notifyWhenNoActiveStream) {
            this.post({
              type: 'error',
              message: NO_ACTIVE_STREAM_MESSAGE,
            });
          }
          return;
        }

        default: {
          const _exhaustive: never = lookup;
          void _exhaustive;
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        this.post({
          type: 'error',
          message: err instanceof Error ? err.message : options.fallbackErrorMessage,
        });
        this.postIdleStatus();
      }
    } finally {
      if (this.inFlight === controller) {
        this.inFlight = null;
      }
    }
  }

  async runDirectActions(actions: readonly DirectAction[], label: string): Promise<void> {
    // INVARIANT: never abort an in-flight phone action to dispatch overlapping input.
    if (this.inFlight !== null) {
      this.post({ type: 'error', message: CONCURRENT_ACTION_ERROR });
      return;
    }
    if (this.screenInvalidated && !isReadOnlyDirectActions(actions)) {
      this.post({ type: 'error', message: STALE_SCREEN_ERROR });
      return;
    }

    const controller = new AbortController();
    this.inFlight = controller;

    try {
      const client = await this.deps.getClient();
      if (!client) {
        if (!controller.signal.aborted) {
          this.post({
            type: 'error',
            message: 'Set your Lusor API key first (Lusor: Set API Key) to control this phone.',
          });
        }
        return;
      }
      if (controller.signal.aborted) return;

      this.post({
        type: 'status',
        status: 'busy',
        statusLabel: 'Running',
        busyText: label,
        sessionId: this.sessionId,
      });

      await this.executeDirectActions(client, actions, controller);
    } catch (err) {
      if (!isReadOnlyDirectActions(actions)) this.screenInvalidated = true;
      if (!controller.signal.aborted) {
        const message = err instanceof Error ? err.message : 'Phone action failed.';
        this.post({ type: 'error', message });
        this.postIdleStatus();
      }
    } finally {
      if (this.inFlight === controller) {
        this.inFlight = null;
      }
    }
  }

  private async executeDirectActions(
    client: LiveViewApiClient,
    actions: readonly DirectAction[],
    controller: AbortController,
    allowLiveViewOnStart = true,
  ): Promise<boolean> {
    const workspaceId = this.deps.getWorkspaceId();
    const startFresh = (): Promise<InteractTurnResult> =>
      client.startInteract({
        device: this.device.id,
        direct: actions,
        workspaceId,
        signal: controller.signal,
        onStarted: (info) => {
          if (controller.signal.aborted || this.disposed) return;
          this.sessionId = info.id;
          if (allowLiveViewOnStart && info.liveViewUrl) {
            this.watchedSessionId = null;
            this.liveViewUrl = info.liveViewUrl;
            this.liveViewSessionId = info.id;
            this.post({
              type: 'liveView',
              url: info.liveViewUrl,
              sessionId: info.id,
              switchToStream: false,
            });
          }
        },
      });

    let result: InteractTurnResult;
    if (this.sessionId) {
      const existingSessionId = this.sessionId;
      try {
        result = await client.continueInteract(existingSessionId, {
          direct: actions,
          workspaceId,
          signal: controller.signal,
        });
      } catch (err) {
        const recovery = decideContinueInteractRecovery(err, actions);
        switch (recovery.kind) {
          case 'preserve_session':
            this.screenInvalidated = true;
            if (!controller.signal.aborted) {
              this.post({ type: 'error', message: recovery.errorMessage });
              this.postIdleStatus();
            }
            return false;

          case 'fail_mutating_ended':
            this.screenInvalidated = true;
            this.sessionId = null;
            this.clearLiveViewIfOwnedBy(existingSessionId);
            if (!controller.signal.aborted) {
              this.post({ type: 'error', message: recovery.errorMessage });
              this.postIdleStatus();
            }
            return false;

          case 'restart_read_only':
            this.sessionId = null;
            this.clearLiveViewIfOwnedBy(existingSessionId);
            result = await startFresh();
            break;

          case 'rethrow':
            throw err;

          default: {
            const _exhaustive: never = recovery;
            return _exhaustive;
          }
        }
      }
    } else {
      result = await startFresh();
    }

    if (controller.signal.aborted) return false;
    this.applyTurnResult(result);
    return true;
  }

  applyTurnResult(result: InteractTurnResult): void {
    this.sessionId = result.id;

    if (isTerminalRunStatus(result.status)) {
      this.clearLiveViewIfOwnedBy(result.id);
    } else if (result.liveViewUrl) {
      this.liveViewUrl = result.liveViewUrl;
      this.liveViewSessionId = result.id;
      this.post({
        type: 'liveView',
        url: result.liveViewUrl,
        sessionId: result.id,
        switchToStream: false,
      });
    }

    if (result.screenshot) {
      this.screenInvalidated = false;
      this.post({
        type: 'screenshot',
        src: result.screenshot.src,
        width: result.screenshot.width,
        height: result.screenshot.height,
        sessionId: result.id,
      });
    }

    if (!result.success || result.status === 'failed' || result.status === 'cancelled') {
      this.post({
        type: 'error',
        message: result.error ?? `Action ended with status "${result.status}".`,
      });
    }

    this.post({
      type: 'status',
      status: 'ready',
      statusLabel: 'Ready',
      busyText: null,
      sessionId: this.sessionId,
    });
  }

  async stopActiveSession(): Promise<void> {
    this.inFlight?.abort();
    this.inFlight = null;
    const active = this.sessionId;
    if (!active) {
      this.postIdleStatus();
      return;
    }

    const client = await this.deps.getClient();
    if (!client) {
      this.postIdleStatus();
      return;
    }

    this.post({
      type: 'status',
      status: 'busy',
      statusLabel: 'Stopping',
      busyText: 'Stopping session…',
      sessionId: active,
    });

    try {
      await client.stopInteract(active);
      this.sessionId = null;
      this.clearLiveViewIfOwnedBy(active);
      this.post({
        type: 'status',
        status: 'ready',
        statusLabel: 'Ready',
        busyText: null,
        sessionId: null,
      });
      this.deps.onDevicesChanged?.();
    } catch (err) {
      this.post({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to stop session.',
      });
      this.postIdleStatus();
    }
  }
}
