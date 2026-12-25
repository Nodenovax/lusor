import crypto from 'node:crypto';
import * as vscode from 'vscode';
import type { LusorApiClient } from './api';
import { LiveViewController } from './live-view-controller';
import {
  classifyDevice,
  deviceCategoryLabel,
  deviceDisplayName,
  deviceStatusLabel,
  deviceStatusOf,
  type LusorDevice,
} from './types';
import { parseWebBaseUrl } from './url';
import {
  parseWebviewMessage,
  renderLiveViewHtml,
  type HostToWebviewMessage,
  type WebviewToHostMessage,
} from './webview-html';

export interface LiveViewPanelDeps {
  readonly getClient: () => Promise<LusorApiClient | null>;
  readonly getWorkspaceId: () => string | undefined;
  readonly getWebBaseUrl: () => string;
  readonly onDevicesChanged?: () => void;
}

export class LiveViewPanelManager {
  private readonly panels = new Map<string, DeviceLiveViewPanel>();

  constructor(private readonly deps: LiveViewPanelDeps) {}

  open(device: LusorDevice): void {
    const existing = this.panels.get(device.id);
    if (existing) {
      existing.updateDevice(device);
      existing.reveal();
      return;
    }

    const panel = new DeviceLiveViewPanel(device, this.deps, () => {
      this.panels.delete(device.id);
    });
    this.panels.set(device.id, panel);
  }

  disposeAll(): void {
    for (const panel of this.panels.values()) {
      panel.dispose();
    }
    this.panels.clear();
  }
}

class DeviceLiveViewPanel {
  private readonly panel: vscode.WebviewPanel;
  private readonly controller: LiveViewController;
  private disposed = false;

  constructor(
    device: LusorDevice,
    private readonly deps: LiveViewPanelDeps,
    private readonly onClosed: () => void,
  ) {
    const title = `${deviceDisplayName(device)} · Live View`;

    this.panel = vscode.window.createWebviewPanel(
      'lusor.liveView',
      title,
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [],
      },
    );

    this.controller = new LiveViewController(device, {
      getClient: () => this.deps.getClient(),
      getWorkspaceId: () => this.deps.getWorkspaceId(),
      postMessage: (message) => this.post(message),
      onDevicesChanged: () => this.deps.onDevicesChanged?.(),
    });

    const nonce = crypto.randomBytes(24).toString('base64url');
    const webBase = parseWebBaseUrl(this.deps.getWebBaseUrl());
    const webBaseUrl = webBase.ok ? webBase.url : 'https://app.lusor.ai';
    const status = deviceStatusOf(device);

    this.panel.webview.html = renderLiveViewHtml({
      nonce,
      webBaseUrl,
      initialState: {
        deviceId: device.id,
        deviceName: deviceDisplayName(device),
        category: classifyDevice(device),
        categoryLabel: deviceCategoryLabel(device),
        platform: device.platform,
        status,
        statusLabel: deviceStatusLabel(status),
        mode: 'direct',
        liveViewUrl: null,
        screenshotSrc: null,
        screenWidth: null,
        screenHeight: null,
        sessionId: null,
      },
    });

    this.panel.webview.onDidReceiveMessage((raw: unknown) => {
      const message = parseWebviewMessage(raw);
      if (!message) return;
      void this.handleMessage(message);
    });

    this.panel.onDidDispose(() => {
      this.disposed = true;
      const activeSession = this.controller.dispose();
      this.onClosed();
      if (activeSession) {
        void this.stopSessionSilently(activeSession);
      }
    });
  }

  updateDevice(device: LusorDevice): void {
    this.panel.title = `${deviceDisplayName(device)} · Live View`;
    this.controller.updateDevice(device);
  }

  reveal(): void {
    this.panel.reveal(undefined, false);
  }

  dispose(): void {
    if (!this.disposed) {
      this.panel.dispose();
    }
  }

  private post(message: HostToWebviewMessage): void {
    if (this.disposed) return;
    void this.panel.webview.postMessage(message);
  }

  private async handleMessage(message: WebviewToHostMessage): Promise<void> {
    switch (message.type) {
      case 'ready':
        await this.controller.openInitialView();
        return;

      case 'refreshScreenshot':
        await this.controller.runDirectActions([{ type: 'screenshot' }], 'Capturing screen…');
        return;

      case 'tap':
        await this.controller.runDirectActions(
          [{ type: 'tap', x: message.x, y: message.y }, { type: 'screenshot' }],
          `Tapping (${message.x}, ${message.y})…`,
        );
        return;

      case 'swipe':
        await this.controller.runDirectActions(
          [
            {
              type: 'swipe',
              startX: message.startX,
              startY: message.startY,
              endX: message.endX,
              endY: message.endY,
              durationMs: message.durationMs,
            },
            { type: 'screenshot' },
          ],
          'Swiping…',
        );
        return;

      case 'type':
        await this.controller.runDirectActions(
          [{ type: 'type', text: message.text, clear: message.clear }, { type: 'screenshot' }],
          'Typing text…',
        );
        return;

      case 'key':
        await this.controller.runDirectActions(
          [{ type: 'key', key: message.key }, { type: 'screenshot' }],
          `Pressing ${message.key}…`,
        );
        return;

      case 'back':
        await this.controller.runDirectActions([{ type: 'back' }, { type: 'screenshot' }], 'Pressing Back…');
        return;

      case 'home':
        await this.controller.runDirectActions([{ type: 'home' }, { type: 'screenshot' }], 'Pressing Home…');
        return;

      case 'recent':
        await this.controller.runDirectActions([{ type: 'recent' }, { type: 'screenshot' }], 'Opening Recents…');
        return;

      case 'startLiveStream':
        await this.controller.startLiveStream();
        return;

      case 'stopSession':
        await this.controller.stopActiveSession();
        return;

      case 'openExternalLiveView': {
        const liveViewUrl = this.controller.currentLiveViewUrl;
        if (liveViewUrl) {
          await vscode.env.openExternal(vscode.Uri.parse(liveViewUrl));
        }
        return;
      }

      default: {
        const _exhaustive: never = message;
        void _exhaustive;
      }
    }
  }

  private async stopSessionSilently(sessionId: string): Promise<void> {
    try {
      const client = await this.deps.getClient();
      if (!client) return;
      await client.stopInteract(sessionId);
    } catch {
      return;
    }
  }
}
