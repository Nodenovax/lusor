# Rex phone panes

Live, interactive Android and iOS phone panes inside Superlogical Rex on macOS and Linux.

https://github.com/user-attachments/assets/47fee0be-ae82-4ff0-8358-652454ab6e77

Rex phone panes ship under the MIT License with zero external npm dependencies.

- On **Rex 1.1.0 and later (macOS and Linux)**, RexPhone registers a native `ai.lusor.phone` external block plugin (`rex.plugin`, `ui: ["terminal"]`). Live phone frames render inside any Rex split, tab, zoom, or floating layer using the Kitty Graphics Protocol with SGR pixel-mouse touch, drag, scroll, toolbar, and keyboard input.
- On **Rex 1.0.x on macOS**, or when opening a web `--url` Live View, RexPhone uses `RexPhone.app`, a thin Swift overlay backed by the same local Node bridge.

## Requirements

- Superlogical Rex (Rex 1.1.0+ for native `ai.lusor.phone` blocks on macOS and Linux; Rex 1.0.x on macOS with `RexPhone.app`)
- Node.js 22 or later
- `jq`
- macOS 14 or later with Xcode Command Line Tools (`swiftc`), optional, needed only to build the macOS `RexPhone.app` overlay
- Android `adb`, optional, for local Android phones and emulators
- `ffmpeg`, optional, and the Lusor iPhone runner for local iPhone H.264 video streaming

## Install

```bash
cd integrations/rex
./install.sh
```

On Linux, or when you pass `--native-only` on macOS, `install.sh` installs the CLI, `rexphone-plugin`, bridge modules, and agent skill into `~/.local/share/rexphone` and `~/.local/bin`, writes `~/.config/rex/rexphone/init.lua`, adds `require("rexphone").setup{}` to `~/.config/rex/init.lua`, checks the config with `rex config check`, and runs `rexphone doctor`.

On macOS with Xcode Command Line Tools, `install.sh` also builds `RexPhone.app` into `~/Applications` so both native `ai.lusor.phone` blocks and `RexPhone.app` overlay panes work.

Open Rex's Command Palette (`Shift-Cmd-P` by default on macOS) and choose `Open Phone Pane`, or create a native block directly:

```bash
rex block new ai.lusor.phone '{"local_only":true}'
```

## Connect a phone

All connection paths work:

- **Android over USB.** Enable USB debugging and plug in the phone.
- **Android over Wi-Fi.** Pair or connect with `adb connect <host>:<port>` or Android Wireless Debugging.
- **Android Emulator.** Start any AVD. The bridge streams frames over the emulator's local gRPC endpoint and falls back to `adb exec-out screencap`.
- **iPhone over USB.** Start the Lusor iPhone runner and forward port 8100 with `iproxy 8100 8100`. Forward `iproxy 9302 9302`, or `9300` while a ReplayKit Broadcast runs, for H.264 video streaming.
- **iPhone over an isolated tunnel.** Reach a remote iPhone runner through an encrypted CoreDevice tunnel or an SSH loopback forward, then export `LUSOR_WDA_URL` or pass `--wda-url`. Raw shared Wi-Fi LAN binds are refused because the runner carries no viewer auth.
- **iOS Simulator.** Start the Lusor iPhone runner in Simulator on `http://127.0.0.1:8100`.
- **Paired remote phones and Lusor Cloud Phones.** Export `LUSOR_API_KEY` from [Lusor API keys](https://app.lusor.ai/settings/api-keys?utm_source=rex&utm_medium=integration&utm_campaign=lusor-phones), or provision a phone at [Lusor Phones](https://app.lusor.ai/phones?utm_source=rex&utm_medium=integration&utm_campaign=lusor-phones). On macOS with `RexPhone.app`, you can also open any cloud task `liveViewUrl` directly with `--url`.

## Usage

```bash
# List local Android, local iPhone, paired, and Lusor Cloud phones
rexphone devices
rexphone devices --json

# Open the first ready phone beside the current Rex pane (auto picks native block on Rex 1.1.0+)
rexphone open

# Force native ai.lusor.phone block mode or macOS overlay mode
rexphone open --mode=block --local-only --reuse --focus=false
rexphone open --mode=overlay --device adb:emulator-5554 --reuse --focus=false

# Open an iPhone via USB iproxy, isolated tunnel, or Simulator
rexphone open --wda-url http://127.0.0.1:8100 --split=right --ratio 35

# Watch a Lusor Cloud liveViewUrl in a reusable macOS overlay pane
rexphone open --url "https://app.lusor.ai/live/example" --reuse=agent --focus=false

# Manage open blocks and panes
rexphone ls
rexphone focus
rexphone screenshot ./phone.png
rexphone close
rexphone doctor
```

Inside an interactive phone block or pane:

- Click to tap, hold for 500 ms to long press, drag to swipe, and scroll to swipe.
- Type on the keyboard or paste to send text, or press Enter, Backspace, Tab, Escape, and arrow keys.
- Use the top toolbar for Back, Home, Recents, Shot, and Reload.

## Native block methods (Rex 1.1.0+)

Each `ai.lusor.phone` block exposes callable methods through `rex block call`:

```bash
rex block call -b <block-id> status '{}'
rex block call -b <block-id> screenshot '{"path":"/tmp/phone.png"}'
rex block call -b <block-id> tap '{"x":0.5,"y":0.5}'
rex block call -b <block-id> swipe '{"start_x":0.5,"start_y":0.8,"end_x":0.5,"end_y":0.2,"duration_ms":300}'
rex block call -b <block-id> type '{"text":"hello"}'
rex block call -b <block-id> key '{"key":"Enter"}'
rex block call -b <block-id> back '{}'
rex block call -b <block-id> home '{}'
rex block call -b <block-id> recent '{}'
rex block call -b <block-id> reload '{}'
rex block call -b <block-id> switch_device '{"device":"adb:emulator-5554","local_only":true}'
```

Phone block settings (`device`, `wda_url`, `title`, and `local_only`) persist across Rex server restarts through `block.snapshot` and `block.restore`. Active frame streaming pauses automatically when a block is hidden (`watched=0`) and resumes when visible (`watched=1`).

## Agent skill

`./install.sh` installs the bundled `rexphone` skill at `~/.agents/skills/rexphone`, ready for Pi, Claude Code, Codex, Cursor, and other tools that load Agent Skills. Set `SKILLDIR` to install to a different directory.

You can also install `skills/rexphone/SKILL.md` directly with `npx skills add`, or copy the `skills/rexphone` directory into your agent's skills folder.

## Configuration

Customize RexPhone in `~/.config/rex/init.lua`:

```lua
require("rexphone").setup{
  key = false,
  split = "right",
  ratio = 0.35,
  mode = "auto",
}
```

RexPhone does not bind a shortcut by default. To open the picker directly, replace `false` with an unused key combination such as `"ctrl+alt+p"`. When Rex exposes `rex.plugin`, `setup{}` registers `rexphone-plugin` automatically unless `plugin = false` is set.

Optional settings live in `~/.rexphone/config.json`:

```json
{
  "port": 18804,
  "rex_bin": "/Applications/Rex.app/Contents/Helpers/Rex Server.rex/Contents/MacOS/rex"
}
```

## Security

- The native `ai.lusor.phone` plugin communicates only over Rex's private `REX_PLUGIN_PIPES` descriptors and local `data_endpoint` Unix socket, writes snapshot state with mode `0600`, and executes fixed-verb device actions without shell interpolation.
- `RexPhone.app` listens only on `127.0.0.1` on default port `18804`, requires a random 32-byte token from `~/.rexphone/token` with mode `0600` in `X-RexPhone-Token`, and rejects browser cross-origin headers (`Origin`, `Sec-Fetch-Site`, `Sec-Fetch-Mode`).
- Requests to Lusor Cloud go only to `https://api.lusor.ai` or a validated `LUSOR_API_URL` origin with `redirect: "error"` and `User-Agent: lusor-rex/0.1.0`.

## Development

Run the zero-dependency Node test suite and shell syntax checks with Node 22 or later:

```bash
for f in bridge/*.mjs; do node --check "$f"; done && node --test tests/*.test.mjs && for f in bin/rexphone bin/rexphone-pane bin/rexphone-plugin install.sh uninstall.sh; do test -x "$f" && bash -n "$f"; done
```

## Uninstall

```bash
./uninstall.sh
```

Pass `--purge` to delete `~/.rexphone` and saved macOS WebKit data as well.

## License

MIT. See [LICENSE](LICENSE).
