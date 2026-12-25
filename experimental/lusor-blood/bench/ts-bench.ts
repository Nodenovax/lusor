import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { formatElements, type Verbosity } from "../../../packages/format/src/index.ts";
import { parseUiautomatorXml } from "../../../packages/local/src/drivers/uiautomator.ts";

const args = process.argv.slice(2);
if (args.includes("--version") || args.includes("-V")) {
  console.log("lusor-ts-bench 0.2.8");
  process.exit(0);
}

let filePath = "";
let fmt: Verbosity = "default";
let width = 1080;
let height = 2400;
let benchIters = 0;

for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (a === "--file" && args[i + 1]) {
    filePath = args[++i];
  } else if (a === "--format" && args[i + 1]) {
    const v = args[++i];
    if (v === "compact" || v === "full" || v === "default") fmt = v;
  } else if (a === "--width" && args[i + 1]) {
    width = Number(args[++i]);
  } else if (a === "--height" && args[i + 1]) {
    height = Number(args[++i]);
  } else if (a === "--bench-iters" && args[i + 1]) {
    benchIters = Number(args[++i]);
  }
}

if (!filePath) {
  console.error("Usage: bun ts-bench.ts --file <path> [--format default|compact|full] [--bench-iters <n>]");
  process.exit(2);
}

const xml = readFileSync(resolve(filePath), "utf8");
const screen = { width, height };

if (benchIters > 0) {
  for (let w = 0; w < 3; w += 1) {
    const n0 = parseUiautomatorXml(xml, screen);
    formatElements(n0, { verbosity: fmt });
  }
  const start = Bun.nanoseconds();
  let lastNodes = 0;
  let lastElements = 0;
  let lastBytes = 0;
  let totalBytes = 0;
  for (let iter = 0; iter < benchIters; iter += 1) {
    const nodes = parseUiautomatorXml(xml, screen);
    lastNodes = nodes.length;
    const res = formatElements(nodes, { verbosity: fmt });
    lastElements = res.element_count;
    lastBytes = Buffer.byteLength(res.elements, "utf8");
    totalBytes += lastBytes;
  }
  const elapsedNs = Bun.nanoseconds() - start;
  const perIterUs = elapsedNs / (benchIters * 1000);
  console.log(
    JSON.stringify({
      iterations: benchIters,
      elapsed_ns: elapsedNs,
      per_iter_us: Number(perIterUs.toFixed(3)),
      node_count: lastNodes,
      element_count: lastElements,
      output_bytes: lastBytes,
      total_bytes: totalBytes,
    }),
  );
  process.exit(0);
}

const nodes = parseUiautomatorXml(xml, screen);
const res = formatElements(nodes, { verbosity: fmt });
process.stdout.write(`${res.elements}\n`);
