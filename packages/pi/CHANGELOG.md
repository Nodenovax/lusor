# Changelog

## [0.5.1]

Upgraded Lusor Cloud Live View in the Pi Roam plugin (`lusor.phone-use`):

- Decodes native Cloud live video frames directly in the Live View side pane, fixing black screens during Cloud phone sessions.
- Adds idle Cloud watch-only live video streaming with metered Tap, Back, and Home controls directly from the side pane.
- Protects tap coordinates across screen rotation and session handover so taps always map to the current display geometry.

## [0.5.0]

Added a native Live View side pane to the Pi Roam 1.10.0 plugin (`lusor.phone-use`):

- Registers a session side pane (`Live View`) beside the conversation with a phone picker, status indicator, refresh action, and session-scoped access control (read-only viewers can inspect screens; edit or use permissions are required to control phones or stop tasks).
- Tracks active and paused Lusor Cloud runs (`agent`, `interact`, `scrape`, `crawl`, and `search`) per session, embeds the validated `https://app.lusor.ai` Live View iframe with Stop task and Open in Lusor Dashboard controls, and links idle Cloud phones directly to the Lusor Dashboard.
- Streams local phones attached to the computer running Pi Roam over Pi Roam's native binary transport with zero open localhost ports: Android Emulators over direct HTTP/2 gRPC with `adb screencap` fallback, USB and Wi-Fi Android phones over `adb`, booted macOS iOS Simulators over `xcrun simctl`, and local WebDriverAgent iPhones over read-only H.264 video when a stream is active, with screenshot polling when idle.
- Supports click-to-tap and Back/Home navigation buttons on local Android phones, Android Emulators, and WebDriverAgent iPhones, and stops local streams as soon as the side pane closes.

## [0.4.0]

Added a native Pi Roam 1.10.0 plugin (`lusor.phone-use`) under `roam/` alongside the existing Pi CLI extension:

- Declares `chord.plugins: ["roam"]`, exports `./roam/contract`, and marks `@earendil-works/pi-roam` as an optional peer dependency so Pi CLI installs are unaffected.
- Uses zero external runtime dependencies inside `roam/` (pure Node `fetch` and `child_process` plus `@earendil-works/pi-roam/v1*` and host `react`), so Pi Roam Desktop 1.10.0 loads directly from a local `packages/pi` or `packages/pi/roam` folder without running `npm install`.
- Adds encrypted in-app Lusor Cloud API key and optional custom API URL settings inside Pi Roam Settings (`pi.secrets`), login-shell environment tracking (`pi.shell-env`) for `LUSOR_API_KEY`, `LUSOR_API_URL`, `LUSOR_CLI_BIN`, and `PATH`, and macOS and Linux user bin `PATH` discovery so `lusor`, `adb`, `iproxy`, `xcrun`, and `node` work when Pi Roam runs as a desktop app.
- Registers all 8 Lusor tools (`devices`, `interact`, `agent`, `scrape`, `crawl`, `map`, `search`, `account`) under `lusor__phone_use__tools` with per-place Settings switches, 0-based `interact` targeting with `stale_ref` recovery, GET-only cloud retries with API key redaction, and local Android (Wi-Fi, USB, emulators) and iPhone (isolated-tunnel WebDriverAgent, USB `iproxy`, Simulators) execution through the `lusor` CLI.

## [0.3.4]

Improved phone discovery and local CLI error reporting in `lusor_devices` and local mode:

- `lusor_devices` validates that the local CLI returns a JSON array of device entries with non-empty `serial` and `state` fields. Malformed responses fail with a clear format error instead of looking like zero connected phones, while an actual empty array `[]` remains a valid empty list.
- When `lusor_devices` queries both Lusor Cloud and local phones and Lusor Cloud fails, usable local phones remain visible with `cloudError` identifying the unavailable cloud source. Explicit `mode: "cloud"` calls and single-source failures still return errors.
- Missing default `lusor` on `PATH`, an explicit `LUSOR_CLI_BIN` path that does not exist, and a non-executable or permission-denied binary (`EACCES` or `EPERM`) return distinct recovery guidance without printing configured paths, changing permissions, or running installers automatically.
- `lusor_devices` reports `state` (`ready`, `unauthorized`, `offline`) and distinct `nextStep` recovery guidance for unauthorized and offline local Android phones without sending phone actions.

## [0.3.3]

When local phone discovery cannot run `adb`, `lusor_devices` now preserves the `device_route_unavailable` error code and explains how to fix the setup instead of returning the raw spawn error. Install Android SDK Platform-Tools or add `adb` to `PATH`, then verify with `adb devices -l`. For an iPhone or iOS Simulator, start the Lusor WebDriverAgent runner and pass `wda_url` or set `LUSOR_WDA_URL`.

## [0.3.2]

Updated the package preview banner image and pinned the versioned banner URL in README and package metadata.

## [0.3.1]

Updated the package preview banner image.

## [0.3.0]

Local mode. `lusor_devices`, `lusor_interact`, `lusor_scrape`, `lusor_crawl` and `lusor_agent` take `mode: "local"` and `wda_url` to drive a phone attached to your computer through the `lusor` CLI: an Android phone or emulator over `adb`, or an iPhone or iOS Simulator through the Lusor WebDriverAgent runner. A local call needs no Lusor account, `direct` and `code` turns need no model key, and local screenshots are attached as images. When `mode` is left out, a call runs locally if it names `wda_url`, a `local-` id or a device address, or if `LUSOR_API_KEY` is not set. `lusor_map`, `lusor_search` and `lusor_account` stay on Lusor Cloud.

Structured results. Every tool declares an output schema and returns a matching object, so a Pi `codemode` script reads fields directly: `(await tools.lusor_scrape({ url, schema })).json.model`. The model still gets the same text and images.

`lusor_devices` `occupancy` names where the running task came from. It showed `[object Object]` before.

## [0.2.2]

Republished `0.2.1` with no code changes to refresh npm catalog indexing.

## [0.2.1]

`lusor_account` `add_phone` accepts an uppercase or lowercase two-letter country code, such as `US` or `us`.

## [0.2.0]

New tool `lusor_account`. It shows the workspace's plan and credits left, gives the link and steps to connect your own iPhone or Android phone, lists the app catalog, installs catalog apps on a Lusor Phone and shows their progress, and adds, removes or wipes a Lusor Phone. Adding, removing and wiping a phone first return a preview and change nothing; they run only when called again with `confirm: true` and that preview's `preview_id`.

## [0.1.1]

When a wait ends before a task's status is read, including `wait_seconds: 0`, the task tools return the task id with its status as unknown. They no longer say the task is still running, and they make no status request once the wait is over.

## [0.1.0]

First release. Pi can list your Lusor phones, map an app's screens, scrape and crawl apps, search video apps, run the Lusor phone agent and work on a screen turn by turn, with the tools `lusor_devices`, `lusor_map`, `lusor_scrape`, `lusor_crawl`, `lusor_search`, `lusor_agent` and `lusor_interact`. The `lusor-phone` skill shows Pi which tool fits a job.
