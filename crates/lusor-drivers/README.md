# `lusor-drivers`

Rust device drivers and deterministic interaction engine for local Android and iPhone control. Built on top of [`lusor-format`](../lusor-format).

## Modules

- `uiautomator`: single-pass parser for Android `uiautomator` XML hierarchies (double-quoted and single-quoted attributes, XML entity unescaping, `[x1,y1][x2,y2]` bounds, password redaction, and Android 16 `drawing-order`) into `lusor_format::StructuredNode`.
- `adb`: pure parsers and fixed-argument `adb` wrappers with bounded timeouts and child reaping for device discovery (`device`, `offline`, `unauthorized`, `no permissions` with recovery hints), `wm size` (physical and override sizes), UI dumps, touch input, key events, app launch, and `--no-rebind` port forwarding across Wi-Fi (`adb connect` and Wireless Debugging), USB, and Android Emulators.
- `wda`: Lusor `WebDriverAgent` HTTP client helpers (`/status`, `/state`, `/gestures/tap`, `/gestures/longPress`, `/gestures/swipe`, `/inputs/type`, `/inputs/set_value` for iOS `PickerWheel`, `/inputs/launch`, `/inputs/kill`, `/inputs/key`) and compressed accessibility-tree parsing for iPhones over isolated tunnels, USB `iproxy`, and iOS Simulators.
- `interact`: generational snapshot engine (`seq`, `e0..eN` refs, cross-turn continuity verification, `StaleRefError`, 0-based live declarative selectors for `text`, `desc`, and `res`, JavaScript-parity box-center tap and fill dispatch, slider refusal, and iOS-only `PickerWheel` `set_value` handling).

## Quick check

```bash
cargo test -p lusor-drivers --jobs 2
cargo clippy -p lusor-drivers --all-targets --jobs 2 -- -D warnings
```

## License

MIT. See [LICENSE](./LICENSE).
