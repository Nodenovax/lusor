# `lusor-cli`

Standalone Rust CLI binary (`lusor`) for local Android and iPhone control, diagnostics, single-language skill installation, deterministic direct interaction, and Chrome `DevTools` forwarding.

Subcommands print JSON (`--version` and `--help` print plain text) and use standard Lusor exit codes: `0` on completion, `1` on runtime or stdout write failure, and `2` on invalid or refused requests (including non-UTF-8 arguments, device mismatch, missing `--id`, and session lock contention).

## Commands

```bash
lusor --version | -V
lusor --help | -h
lusor devices [--wda-url <url>]
lusor doctor [--wda-url <url>] [--model <provider/model>] [--cloud]
lusor skills list [--lang en|ko] [--group core|apps|kits|all] [--source <dir|url>] [--json]
lusor skills install [--skill <name>...] [--lang en|ko] [--group core|apps|kits|all] \
                     [--agent claude|cursor|codex|pi|agents] [--scope user|project] \
                     [--target <dir>] [--source <dir|url>] [--dry-run] [--json]
lusor interact --direct '[{"type":"state"}]' [--wda-url <url>] [--device <serial>] [--id <session>]
lusor interact --id <session> --stop
lusor browser [--device <serial>] [--port <n>]
```

## Runtime environment and JS fallback

- `LUSOR_SESSIONS_DIR`: directory for persisted native `interact` session state and per-id lock files (defaults to `~/.lusor/sessions`; relative paths resolve against the current working directory).
- `LUSOR_WDA_URL`: default iPhone `WebDriverAgent` URL when `--wda-url` is omitted (defaults to `http://127.0.0.1:8100`).
- `LUSOR_SKILLS_SOURCE_URL`: overrides the default `lusor-ai/skills` archive URL.
- `LUSOR_JS_FALLBACK_BIN`: optional path to the JS CLI binary used for commands that require the JS runtime (`run`, `scrape`, `crawl`, `map`, `search`, `init`, `rex`, `interact` with `--prompt`, `--code`, or `--code-file`, and missing `local-<uuid>` session IDs).

## Direct JSON output shape

Native `lusor interact --direct` returns structured JSON in `output` directly (an object for a single action, or an array for a list), rather than a double-encoded JSON string. Each `state` step includes `seq`, `elements` (`{ ref, frame, text, desc, id, class, value }`), `elementCount`, `screenWidth`, and `screenHeight` (plus optional `app`, `size`, and `formatted`). On a stale or drifted cross-turn ref, nothing is tapped or typed and the command exits `1` with `code: "stale_ref"`, `expectedSeq`, `currentSeq`, and the refreshed `screen` when available.

## Build and verify

```bash
cargo build --release -p lusor-cli --jobs 2
cargo test -p lusor-cli --jobs 2
```

## License

MIT. See [LICENSE](./LICENSE).
