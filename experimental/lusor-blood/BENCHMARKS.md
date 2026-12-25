# TypeScript vs Rust vs Blood benchmarks

Reproducible 3-way parity and performance measurements comparing Lusor's deterministic local screen parser, formatter, and CLI startup across TypeScript, Rust, and Blood.

> **Experimental status.** Blood `0.0.22` is a pre-alpha compiler. Keep TypeScript (`lusor-ai`) and Rust (`lusor-cli`) as production paths. `lusor-blood` omits TLS, cryptography, and cloud APIs on purpose.

## Machine and toolchains

Recorded from `bash bench/run.sh` inside a clean exported public repository snapshot on 2026-12-25:

- **OS:** Linux `6.8.0-52-generic` x86_64 GNU/Linux
- **CPU:** AMD EPYC 7F72 24-Core Processor (48 vCPU)
- **Blood:** `blood 0.0.22 (#22a8a91f, store vintage #97d9c993)` (`blood build --release`)
- **Rust:** `rustc 1.94.1 (e408947bf 2026-03-25)` (`cargo build --release`)
- **TypeScript runtime:** `bun 1.4.4`

## Reproduce

Run one command from `experimental/lusor-blood` inside a Lusor repository checkout (or set `LUSOR_REPO_ROOT` to a Lusor checkout):

```bash
bash bench/run.sh
```

The script resolves `../../packages/format`, `../../packages/local`, and `../../crates` relative to this directory, builds release binaries into a temporary directory, verifies byte-exact SHA-256 parity before timing anything, and exits non-zero if any output differs by a single byte.

## Fixture provenance

All benchmark inputs are committed in-repo so anyone can reproduce exact counts and SHA-256 checksums without a live device:

- `bench/fixtures/small_settings.xml` (31 nodes, `com.android.settings`): synthetic Android `uiautomator dump` XML modeling a Settings screen (`1080x2400`) with a search bar, recycler list, switches, and named XML entities.
- `bench/fixtures/medium_feed.xml` (105 nodes, `com.example.reader`): synthetic Android `uiautomator dump` XML modeling a feed screen with mixed single-quoted and double-quoted attributes, named and numeric XML entities, Korean Hangul labels, a `password="true"` field, and Android 16 `drawing-order` attributes.
- `bench/fixtures/large_catalog.xml` (440 nodes, `com.example.shop`): synthetic dense e-commerce catalog hierarchy (`1080x2400`) with a `com.android.systemui` status bar, filter chips, multi-column cards, and off-screen clipped nodes (390 visible, 152 interactive).
- `crates/lusor-format/tests/fixtures/golden_parity.json`: shared 269-case golden parity suite generated from `@lusor/format` covering tree formatting, filters, predicates, prompt sanitization, app ID validation, app name lookup, JS number formatting, and constants.

## 1. Byte-exact output parity

All three implementations parse the same committed Android `uiautomator` XML fixtures (`1080x2400`) and emit identical UTF-8 output bytes in both `default` and `compact` verbosity modes.

| Fixture | Raw XML | Total nodes | Visible nodes | Interactive | Mode | Output bytes | SHA-256 prefix (TS = Rust = Blood) |
| --- | ---: | ---: | ---: | ---: | --- | ---: | --- |
| `small_settings.xml` | 11,573 B | 31 | 30 | 14 | `default` | 2,226 B | `4c53944a15bd234d` |
| `small_settings.xml` | 11,573 B | 31 | 30 | 14 | `compact` | 447 B | `7c011f4a57b10ab4` |
| `medium_feed.xml` | 27,623 B | 105 | 104 | 59 | `default` | 8,798 B | `ffae1870017cd6c4` |
| `medium_feed.xml` | 27,623 B | 105 | 104 | 59 | `compact` | 2,574 B | `8462ee4b5b7ac4df` |
| `large_catalog.xml` | 111,397 B | 440 | 390 | 152 | `default` | 32,667 B | `c7ec8cfd5364ed1a` |
| `large_catalog.xml` | 111,397 B | 440 | 390 | 152 | `compact` | 5,492 B | `3d7f85506b23b62b` |

In addition, `lusor-blood format --parity-json` passed all **269/269** golden formatter, filter, predicate, sanitizer, app ID, app name, and constants test cases in `golden_parity.json` with 0 mismatches.

## 2. Release binary sizes

| Artifact | Unstripped | Stripped | Notes |
| --- | ---: | ---: | --- |
| Blood CLI (`lusor-blood`) | 1,314,192 B (1.25 MiB) | 1,314,192 B (1.25 MiB) | Full deterministic CLI (`devices`, `doctor`, `format`, `interact`, ADB, loopback HTTP WDA); zero TLS/crypto |
| Rust CLI (`lusor`) | 7,146,216 B (6.82 MiB) | 6,131,016 B (5.85 MiB) | Production Rust CLI; bundles `rustls`/`aws-lc-rs`, `ureq`, `tar`, and `flate2` for HTTPS and skills install |
| Rust minimal (`lusor-rust-bench`) | 738,616 B (0.70 MiB) | 545,184 B (0.52 MiB) | XML parse + format benchmark binary only; zero TLS or CLI subcommands |
| Bun runtime (`bun`) | 107,308,936 B (102.34 MiB) | n/a | Runtime binary required to run TypeScript directly (excludes `node_modules`) |

## 3. Cold `--version` startup latency

20 sequential process spawns after 2 warmups.

| Command | Median | Min | Max | Speedup vs TS |
| --- | ---: | ---: | ---: | ---: |
| TypeScript (`bun bench/ts-bench.ts --version`) | 22.16 ms | 20.48 ms | 28.86 ms | 1.0x |
| Rust CLI (`lusor --version`) | 1.41 ms | 1.23 ms | 2.20 ms | 15.7x |
| Rust minimal (`lusor-rust-bench --version`) | 1.06 ms | 0.96 ms | 1.62 ms | 20.9x |
| Blood CLI (`lusor-blood --version`) | 1.04 ms | 0.86 ms | 2.03 ms | 21.3x |

## 4. In-process XML parse and format throughput

Each runtime warms up 3 iterations, then parses the XML string and formats the resulting node list for N iterations in memory while accumulating total output bytes to prevent dead-code elimination.

| Fixture and mode | Iterations | TS (Bun) | Rust | Blood | Blood vs TS | Blood vs Rust |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `small_settings.xml` (`default`) | 500 | 405.6 us (2,466/s) | 138.2 us (7,237/s) | 157.9 us (6,333/s) | 2.57x | 0.88x |
| `small_settings.xml` (`compact`) | 500 | 300.6 us (3,327/s) | 137.7 us (7,264/s) | 124.2 us (8,051/s) | 2.42x | 1.11x |
| `medium_feed.xml` (`default`) | 200 | 1,221.0 us (819/s) | 374.9 us (2,668/s) | 498.3 us (2,007/s) | 2.45x | 0.75x |
| `medium_feed.xml` (`compact`) | 200 | 783.1 us (1,277/s) | 348.0 us (2,873/s) | 361.6 us (2,766/s) | 2.17x | 0.96x |
| `large_catalog.xml` (`default`) | 100 | 4,671.5 us (214/s) | 1,316.7 us (759/s) | 1,737.2 us (576/s) | 2.69x | 0.76x |
| `large_catalog.xml` (`compact`) | 100 | 2,837.5 us (352/s) | 1,157.3 us (864/s) | 1,067.6 us (937/s) | 2.66x | 1.08x |

## 5. End-to-end single-shot CLI latency

20 sequential process spawns reading `medium_feed.xml` (27.6 KB, 105 nodes) from disk, parsing XML, formatting in `default` mode, and writing to stdout.

| Command | Median | Min | Max | Speedup vs TS |
| --- | ---: | ---: | ---: | ---: |
| TypeScript (`bun bench/ts-bench.ts --file ...`) | 33.49 ms | 31.44 ms | 45.36 ms | 1.0x |
| Rust (`lusor-rust-bench --file ...`) | 1.97 ms | 1.45 ms | 2.97 ms | 17.0x |
| Blood (`lusor-blood format --file ...`) | 1.98 ms | 1.63 ms | 2.62 ms | 16.9x |

## Honest caveats

1. **Feature scope affects binary size.** The 5.85 MiB stripped Rust `lusor` CLI includes `rustls`/`aws-lc-rs`, `ureq`, `tar`, and `flate2` for HTTPS requests and skill tarball installation. `lusor-blood` (1.25 MiB) omits TLS, cryptography, and remote skills download. The minimal Rust parse-and-format binary (`lusor-rust-bench`) is 0.52 MiB stripped.
2. **TypeScript startup is a lower bound.** `bench/ts-bench.ts` imports only `@lusor/format` and the `uiautomator` XML parser with zero `node_modules` dependencies. The full `lusor-ai` CLI imports additional SDK and agent packages, so full TS CLI startup is slower than the 22.16 ms shown here.
3. **Why Blood matches or beats Rust in `compact` mode but trails in `default` mode.** `src/uiautomator.blood` extracts known XML attributes directly into local fields in a single pass without allocating a per-node hash map, whereas `lusor-drivers/src/uiautomator.rs` allocates a `HashMap<String, String>` per node. In `compact` mode (fewer formatted output lines), XML parsing dominates and Blood matches or beats Rust (1.08x on `large_catalog.xml`). In `default` mode (formatting every visible node), Rust's buffered `write!` formatter pulls ahead by roughly 20% to 25%.
4. **Device I/O dominates live phone turns.** Real `adb shell uiautomator dump` or iOS WebDriverAgent `/state` calls take tens to hundreds of milliseconds on the phone itself. Native startup and sub-millisecond XML formatting matter most for short-lived CLI calls (`devices`, `doctor`, multi-turn `--direct` scripts) and high-volume offline tree processing, not raw phone frame rate.
5. **Pre-alpha compiler maturity.** Blood `0.0.22` is early-stage software. Expect breaking syntax, standard library, and codegen changes across compiler releases.
