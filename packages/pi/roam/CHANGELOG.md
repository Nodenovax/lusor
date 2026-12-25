# Changelog

## [0.5.1]

### Added

- Idle Lusor Cloud watch-only live video streaming directly in the Live View side pane, with metered Tap, Back, and Home controls.

### Fixed

- Native Cloud live video frame decoding in the Live View side pane, fixing black screens during Cloud phone sessions.
- Tap coordinate mapping across screen rotation and session handover so taps stay aligned with the current display geometry.

## [0.5.0]

### Added

- Native session **Live View** side pane (`lusor.phone-use.live-view`) opened from the session side-pane menu beside the transcript.
- `Http` CSP contribution scoped to `frame-src: https://app.lusor.ai` and `img-src: blob:` plus strict server- and client-side `liveViewUrl` origin validation.
- Session-scoped `LusorLiveView` remote contract (`linger: false`) with person-only admission and server-enforced edit/use permission checks on control actions.
- Live Cloud run tracking across `agent`, `interact`, `scrape`, `crawl`, and `search` with embedded Cloud Live View iframe, Open in Lusor Dashboard link, and Stop task button for active and paused runs.
- Live local screen streaming over Chord binary frames for Android Emulators (HTTP/2 gRPC with `adb screencap` fallback), USB and Wi-Fi Android phones (`adb`), booted macOS iOS Simulators (`xcrun simctl`), and local WebDriverAgent iPhones (read-only H.264 when a stream is active with `ffmpeg`, and `/vision/screenshot` polling when idle).
- Click-to-tap and Back/Home controls for local Android phones, Android Emulators, and WebDriverAgent iPhones.

## [0.4.0]

### Added

- Native Pi Roam 1.10.0 plugin (`lusor.phone-use`) shipped inside `@lusor/pi-phone-use` at `roam/` with `plugin.json`, `AgentTools` switches, and Settings UI.
- Encrypted Lusor Cloud API key and optional custom API URL configuration inside Pi Roam Settings (`pi.secrets`), with person-only edit admission and server-only secret decryption.
- Login-shell environment integration through `pi.shell-env` for `LUSOR_API_KEY`, `LUSOR_API_URL`, `LUSOR_CLI_BIN`, and `PATH`.
- Automatic macOS and Linux user bin directory probing and merged child `PATH` so `lusor`, `adb`, `iproxy`, `xcrun`, and `node` work from Pi Roam Desktop.
- Zero-dependency Lusor Cloud REST client with GET-only retries and API key redaction.
- Local phone execution through the `lusor` CLI for Android (Wi-Fi, USB, and emulators) and iPhone (isolated tunnel WebDriverAgent, USB `iproxy`, and Simulators).
- All 8 tools under `lusor__phone_use__tools`: `devices`, `interact`, `agent`, `scrape`, `crawl`, `map`, `search`, and `account`.
- 0-based `interact` targeting with snapshot refs (`ref`, `seq`), declarative selectors (`text`, `desc`, `res`, 0-based `index`), visual descriptions, and coordinates, plus `stale_ref` recovery.
- Built-in workflow guide in `docs/guide.md`.
