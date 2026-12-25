#!/usr/bin/env bash
set -euo pipefail

export PATH="$HOME/.blood/bin:$HOME/.cargo/bin:$HOME/.bun/bin:$PATH"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BLOOD_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
WORKSPACE_ROOT="${LUSOR_REPO_ROOT:-$(cd "$BLOOD_DIR/../.." && pwd)}"

if [[ -d "$WORKSPACE_ROOT/crates/lusor-format" && -d "$WORKSPACE_ROOT/packages/format" ]]; then
  LUSOR_ROOT="$WORKSPACE_ROOT"
elif [[ -d "$WORKSPACE_ROOT/public/crates/lusor-format" && -d "$WORKSPACE_ROOT/public/packages/format" ]]; then
  LUSOR_ROOT="$WORKSPACE_ROOT/public"
else
  echo "error: could not locate Lusor packages/format and crates/lusor-format under $WORKSPACE_ROOT" >&2
  echo "hint: run from experimental/lusor-blood inside a Lusor checkout or set LUSOR_REPO_ROOT=/path/to/lusor" >&2
  exit 1
fi

for cmd in blood cargo bun sha256sum strip; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "error: required command '$cmd' not found on PATH" >&2
    exit 1
  fi
done

WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/lusor-blood-bench.XXXXXX")"
RUST_TARGET_DIR="${LUSOR_BLOOD_RUST_TARGET_DIR:-/tmp/lusor-blood-rust-bench}"
trap 'rm -rf "$WORK_DIR"' EXIT

echo "=== System & Toolchains ==="
echo "OS:    $(uname -srmo)"
echo "CPU:   $(lscpu | awk -F: '/Model name/{gsub(/^[ \t]+/, "", $2); print $2; exit}') ($(nproc) vCPU)"
echo "Blood: $(blood --version)"
echo "Rust:  $(rustc --version)"
echo "Bun:   bun $(bun --version)"
echo ""

echo "=== Building Release Binaries ==="
BLOOD_BIN="$WORK_DIR/lusor-blood"
(cd "$BLOOD_DIR" && blood build --release -o "$BLOOD_BIN")

CARGO_TARGET_DIR="$RUST_TARGET_DIR" cargo build --release \
  --manifest-path "$LUSOR_ROOT/crates/Cargo.toml" \
  --bin lusor --jobs 2 >/dev/null
RUST_CLI_BIN="$RUST_TARGET_DIR/release/lusor"

mkdir -p "$WORK_DIR/rust-bench/src"
cp "$SCRIPT_DIR/rust-bench/src/main.rs" "$WORK_DIR/rust-bench/src/main.rs"
cat > "$WORK_DIR/rust-bench/Cargo.toml" <<EOF
[workspace]

[package]
name = "lusor-rust-bench"
version = "0.2.8"
edition = "2021"

[dependencies]
lusor-format = { path = "$LUSOR_ROOT/crates/lusor-format" }
lusor-drivers = { path = "$LUSOR_ROOT/crates/lusor-drivers" }
EOF

CARGO_TARGET_DIR="$RUST_TARGET_DIR" cargo build --release \
  --manifest-path "$WORK_DIR/rust-bench/Cargo.toml" \
  --bin lusor-rust-bench --jobs 2 >/dev/null
RUST_BENCH_BIN="$RUST_TARGET_DIR/release/lusor-rust-bench"

echo "Built:"
echo "  Blood CLI:       $BLOOD_BIN ($("$BLOOD_BIN" --version))"
echo "  Rust CLI:        $RUST_CLI_BIN (lusor $("$RUST_CLI_BIN" --version))"
echo "  Rust bench bin:  $RUST_BENCH_BIN ($("$RUST_BENCH_BIN" --version))"
echo "  TS bench script: $SCRIPT_DIR/ts-bench.ts ($(bun "$SCRIPT_DIR/ts-bench.ts" --version))"
echo ""

echo "=== 1. Byte-Exact Parity Check (XML Fixtures: TS vs Rust vs Blood) ==="
FIXTURES=(
  "small_settings.xml"
  "medium_feed.xml"
  "large_catalog.xml"
)
MODES=("default" "compact")

for fx in "${FIXTURES[@]}"; do
  fx_path="$SCRIPT_DIR/fixtures/$fx"
  for mode in "${MODES[@]}"; do
    bun "$SCRIPT_DIR/ts-bench.ts" --file "$fx_path" --format "$mode" > "$WORK_DIR/ts.out"
    "$RUST_BENCH_BIN" --file "$fx_path" --format "$mode" > "$WORK_DIR/rust.out"
    "$BLOOD_BIN" format --file "$fx_path" --format "$mode" > "$WORK_DIR/blood.out"

    sha_ts="$(sha256sum "$WORK_DIR/ts.out" | awk '{print $1}')"
    sha_rs="$(sha256sum "$WORK_DIR/rust.out" | awk '{print $1}')"
    sha_bl="$(sha256sum "$WORK_DIR/blood.out" | awk '{print $1}')"
    bytes_out="$(wc -c < "$WORK_DIR/blood.out")"

    if [[ "$sha_ts" != "$sha_rs" || "$sha_ts" != "$sha_bl" ]]; then
      echo "PARITY MISMATCH on $fx ($mode):" >&2
      echo "  TS:    $sha_ts" >&2
      echo "  Rust:  $sha_rs" >&2
      echo "  Blood: $sha_bl" >&2
      diff -u "$WORK_DIR/ts.out" "$WORK_DIR/blood.out" | head -n 40 >&2 || true
      exit 1
    fi
    printf "  PASS %-20s %-8s %6s bytes  sha256=%s\n" "$fx" "$mode" "$bytes_out" "${sha_bl:0:16}"
  done
done

echo ""
echo "=== 1b. Golden Formatter Parity Suite (golden_parity.json) ==="
GOLDEN_JSON="$LUSOR_ROOT/crates/lusor-format/tests/fixtures/golden_parity.json"
bun -e '
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const goldenPath = process.argv[1];
const bloodBin = process.argv[2];
const cases = JSON.parse(readFileSync(goldenPath, "utf8"));

const proc = spawnSync(bloodBin, ["format", "--parity-json", "--file", goldenPath], {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});
if (proc.status !== 0) {
  console.error("blood --parity-json failed:", proc.stderr || proc.stdout);
  process.exit(1);
}
const actual = JSON.parse(proc.stdout);
if (actual.length !== cases.length) {
  console.error(`FAIL: length mismatch (${actual.length} vs ${cases.length})`);
  process.exit(1);
}
let mismatches = 0;
for (let i = 0; i < cases.length; i += 1) {
  const c = cases[i];
  const exp = c.op === "filter" ? c.expected.map((n: any) => n.stable_id) : c.expected;
  const e = JSON.stringify(exp);
  const a = JSON.stringify(actual[i]);
  if (e !== a) {
    mismatches += 1;
    if (mismatches <= 5) console.error(`MISMATCH [${c.name}]:\n  expected=${e}\n  actual=${a}`);
  }
}
if (mismatches > 0) {
  console.error(`FAIL: ${mismatches}/${cases.length} mismatches`);
  process.exit(1);
}
console.log(`  PASS golden_parity.json: ${cases.length}/${cases.length} exact byte matches (0 mismatches)`);
' "$GOLDEN_JSON" "$BLOOD_BIN"

echo ""
echo "=== 2. Binary Sizes ==="
cp "$BLOOD_BIN" "$WORK_DIR/lusor-blood.stripped" && strip "$WORK_DIR/lusor-blood.stripped"
cp "$RUST_CLI_BIN" "$WORK_DIR/lusor.stripped" && strip "$WORK_DIR/lusor.stripped"
cp "$RUST_BENCH_BIN" "$WORK_DIR/lusor-rust-bench.stripped" && strip "$WORK_DIR/lusor-rust-bench.stripped"

bun -e '
import { statSync } from "node:fs";
const rows: [string, string][] = [
  ["Blood CLI (lusor-blood, unstripped)", process.argv[1]],
  ["Blood CLI (lusor-blood, stripped)", process.argv[2]],
  ["Rust CLI (lusor, unstripped, includes rustls/ureq/tar)", process.argv[3]],
  ["Rust CLI (lusor, stripped)", process.argv[4]],
  ["Rust minimal bench (parse+format only, unstripped)", process.argv[5]],
  ["Rust minimal bench (parse+format only, stripped)", process.argv[6]],
  ["Bun runtime binary (for TS context)", process.argv[7]],
];
for (const [label, p] of rows) {
  const bytes = statSync(p).size;
  const mb = (bytes / (1024 * 1024)).toFixed(2);
  console.log(`  ${label.padEnd(56)} ${String(bytes).padStart(10)} bytes  (${mb} MiB)`);
}
' "$BLOOD_BIN" "$WORK_DIR/lusor-blood.stripped" \
  "$RUST_CLI_BIN" "$WORK_DIR/lusor.stripped" \
  "$RUST_BENCH_BIN" "$WORK_DIR/lusor-rust-bench.stripped" \
  "$(command -v bun)"

echo ""
echo "=== 3. Cold --version Startup Latency (20 runs, 2 warmup) ==="
bun -e '
import { spawnSync } from "node:child_process";

function measure(label: string, cmd: string, args: string[], runs = 20) {
  for (let w = 0; w < 2; w += 1) {
    const r = spawnSync(cmd, args, { stdio: "ignore" });
    if (r.status !== 0) throw new Error(`${label} failed with status ${r.status}`);
  }
  const timesMs: number[] = [];
  for (let i = 0; i < runs; i += 1) {
    const t0 = Bun.nanoseconds();
    const r = spawnSync(cmd, args, { stdio: "ignore" });
    const dt = (Bun.nanoseconds() - t0) / 1e6;
    if (r.status !== 0) throw new Error(`${label} failed with status ${r.status}`);
    timesMs.push(dt);
  }
  timesMs.sort((a, b) => a - b);
  const median = (timesMs[Math.floor((runs - 1) / 2)] + timesMs[Math.ceil((runs - 1) / 2)]) / 2;
  const min = timesMs[0];
  const max = timesMs[timesMs.length - 1];
  console.log(`  ${label.padEnd(40)} median=${median.toFixed(2).padStart(6)} ms  min=${min.toFixed(2).padStart(6)} ms  max=${max.toFixed(2).padStart(6)} ms`);
}

measure("TypeScript (bun ts-bench.ts --version)", "bun", [process.argv[1], "--version"]);
measure("Rust CLI (lusor --version)", process.argv[2], ["--version"]);
measure("Rust minimal (lusor-rust-bench --version)", process.argv[3], ["--version"]);
measure("Blood CLI (lusor-blood --version)", process.argv[4], ["--version"]);
' "$SCRIPT_DIR/ts-bench.ts" "$RUST_CLI_BIN" "$RUST_BENCH_BIN" "$BLOOD_BIN"

echo ""
echo "=== 4. In-Process XML Parse + Format Throughput ==="
bun -e '
import { spawnSync } from "node:child_process";
import { statSync } from "node:fs";

const tsScript = process.argv[1];
const rustBin = process.argv[2];
const bloodBin = process.argv[3];
const fixtureDir = process.argv[4];

const cases: [string, string, number][] = [
  ["small_settings.xml", "default", 500],
  ["small_settings.xml", "compact", 500],
  ["medium_feed.xml", "default", 200],
  ["medium_feed.xml", "compact", 200],
  ["large_catalog.xml", "default", 100],
  ["large_catalog.xml", "compact", 100],
];

function runJson(cmd: string, args: string[]) {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed: ${r.stderr || r.stdout}`);
  return JSON.parse(r.stdout.trim());
}

for (const [fx, mode, iters] of cases) {
  const path = `${fixtureDir}/${fx}`;
  const xmlBytes = statSync(path).size;
  const ts = runJson("bun", [tsScript, "--file", path, "--format", mode, "--bench-iters", String(iters)]);
  const rs = runJson(rustBin, ["--file", path, "--format", mode, "--bench-iters", String(iters)]);
  const bl = runJson(bloodBin, ["format", "--file", path, "--format", mode, "--bench-iters", String(iters)]);

  if (ts.node_count !== rs.node_count || ts.node_count !== bl.node_count ||
      ts.element_count !== rs.element_count || ts.element_count !== bl.element_count ||
      ts.total_bytes !== rs.total_bytes || ts.total_bytes !== bl.total_bytes) {
    throw new Error(`Count mismatch on ${fx} (${mode}): ts=${JSON.stringify(ts)} rs=${JSON.stringify(rs)} bl=${JSON.stringify(bl)}`);
  }

  const tsRate = Math.round(1e6 / ts.per_iter_us);
  const rsRate = Math.round(1e6 / rs.per_iter_us);
  const blRate = Math.round(1e6 / bl.per_iter_us);
  console.log(
    `  ${fx} (${mode}, ${xmlBytes} B XML, ${bl.node_count} vis nodes, ${bl.element_count} interactive, ${iters} iters):`
  );
  console.log(
    `    TS (Bun):  ${ts.per_iter_us.toFixed(1).padStart(7)} us/iter  (${String(tsRate).padStart(7)} screens/s)`
  );
  console.log(
    `    Rust:      ${rs.per_iter_us.toFixed(1).padStart(7)} us/iter  (${String(rsRate).padStart(7)} screens/s)`
  );
  console.log(
    `    Blood:     ${bl.per_iter_us.toFixed(1).padStart(7)} us/iter  (${String(blRate).padStart(7)} screens/s)`
  );
}
' "$SCRIPT_DIR/ts-bench.ts" "$RUST_BENCH_BIN" "$BLOOD_BIN" "$SCRIPT_DIR/fixtures"

echo ""
echo "=== 5. End-to-End Single-Shot CLI Parse + Format (medium_feed.xml default, 20 runs) ==="
bun -e '
import { spawnSync } from "node:child_process";

function measure(label: string, cmd: string, args: string[], runs = 20) {
  for (let w = 0; w < 2; w += 1) {
    const r = spawnSync(cmd, args, { stdio: "ignore" });
    if (r.status !== 0) throw new Error(`${label} failed with status ${r.status}`);
  }
  const timesMs: number[] = [];
  for (let i = 0; i < runs; i += 1) {
    const t0 = Bun.nanoseconds();
    const r = spawnSync(cmd, args, { stdio: "ignore" });
    const dt = (Bun.nanoseconds() - t0) / 1e6;
    if (r.status !== 0) throw new Error(`${label} failed with status ${r.status}`);
    timesMs.push(dt);
  }
  timesMs.sort((a, b) => a - b);
  const median = (timesMs[Math.floor((runs - 1) / 2)] + timesMs[Math.ceil((runs - 1) / 2)]) / 2;
  const min = timesMs[0];
  const max = timesMs[timesMs.length - 1];
  console.log(`  ${label.padEnd(42)} median=${median.toFixed(2).padStart(6)} ms  min=${min.toFixed(2).padStart(6)} ms  max=${max.toFixed(2).padStart(6)} ms`);
}

const fx = `${process.argv[4]}/medium_feed.xml`;
measure("TypeScript (bun ts-bench.ts --file ...)", "bun", [process.argv[1], "--file", fx, "--format", "default"]);
measure("Rust (lusor-rust-bench --file ...)", process.argv[2], ["--file", fx, "--format", "default"]);
measure("Blood (lusor-blood format --file ...)", process.argv[3], ["format", "--file", fx, "--format", "default"]);
' "$SCRIPT_DIR/ts-bench.ts" "$RUST_BENCH_BIN" "$BLOOD_BIN" "$SCRIPT_DIR/fixtures"
