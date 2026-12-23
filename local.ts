import { execFile } from "node:child_process";
import { accessSync, constants, existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, dirname, join, resolve } from "node:path";
import { mergePathStrings } from "./config.ts";
import { isRecord } from "./format.ts";
import type { Mode } from "./types.ts";

export interface LocalTarget {
  mode?: Mode;
  wda_url?: string;
  device?: string;
  id?: string;
}

export interface CliCommand {
  file: string;
  args: string[];
  explicit: boolean;
}

export interface LocalRunResult {
  body: unknown;
  failed: boolean;
}

export type LocalRunner = (args: string[], signal?: AbortSignal) => Promise<LocalRunResult>;

const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;
const SEMVER_RE = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/;

const DEFAULT_CLI_MISSING =
  "Local mode runs the lusor CLI on this computer, and `lusor` was not found on PATH or in standard macOS/Linux user bin directories. " +
  "For local phones, install it with `npm install -g lusor-ai` or set LUSOR_CLI_BIN to the path of the lusor executable or dist/cli.js. " +
  "For Lusor Cloud phones, add a Lusor API key in Pi Roam Settings -> Lusor Phone Use (or export LUSOR_API_KEY).";
const EXPLICIT_CLI_MISSING =
  "The configured LUSOR_CLI_BIN path was not found or is not a file. " +
  "Check that LUSOR_CLI_BIN points to an existing lusor executable or dist/cli.js file, or unset LUSOR_CLI_BIN to use lusor from PATH.";
const EXPLICIT_CLI_PERMISSION_DENIED =
  "The configured LUSOR_CLI_BIN path could not be run (permission denied). " +
  "Check read permissions for a JS entry file or execute permissions for a binary (for example with `chmod +x`), or unset LUSOR_CLI_BIN to use lusor from PATH.";
const DEFAULT_CLI_PERMISSION_DENIED =
  "The lusor CLI on PATH could not be run (permission denied). " +
  "Check read permissions for a JS entry file or execute permissions for a binary (for example with `chmod +x`), or set LUSOR_CLI_BIN to a runnable lusor executable or dist/cli.js.";

const MISSING_ADB_REFUSAL = /^device_route_unavailable:\s+adb devices(?:\s+-l)? could not run:\s+spawn adb(?:\.exe)? ENOENT\b/i;
const MISSING_ADB_GUIDANCE =
  "device_route_unavailable: Android adb was not found on PATH. " +
  "Install Android SDK Platform-Tools or add adb to PATH (works with Wi-Fi Wireless Debugging / adb connect, USB adb, and Android Emulators), then verify with `adb devices -l`. " +
  "For an iPhone or iOS Simulator, start the Lusor WebDriverAgent runner (over an isolated tunnel, USB iproxy, or Simulator) and pass wda_url or set LUSOR_WDA_URL.";

export function formatLocalRefusal(refusal: string): string {
  return MISSING_ADB_REFUSAL.test(refusal.trim()) ? MISSING_ADB_GUIDANCE : refusal;
}

export function formatCliLaunchError(code: unknown, explicitCliBin: boolean): string | undefined {
  if (code === "ENOENT" || code === "ENOTDIR") {
    return explicitCliBin ? EXPLICIT_CLI_MISSING : DEFAULT_CLI_MISSING;
  }
  if (code === "EACCES" || code === "EPERM") {
    return explicitCliBin ? EXPLICIT_CLI_PERMISSION_DENIED : DEFAULT_CLI_PERMISSION_DENIED;
  }
  return undefined;
}

function errorCode(error: unknown): unknown {
  return isRecord(error) ? error.code : undefined;
}

function parseVersionTuple(name: string): readonly [number, number, number] | undefined {
  const match = SEMVER_RE.exec(name);
  if (!match) return undefined;
  return [Number(match[1]), Number(match[2] ?? "0"), Number(match[3] ?? "0")];
}

function compareVersionDesc(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  if (a[0] !== b[0]) return b[0] - a[0];
  if (a[1] !== b[1]) return b[1] - a[1];
  return b[2] - a[2];
}

function nvmNodeBins(homeDir: string): string[] {
  if (!homeDir) return [];
  const nvmDir = join(homeDir, ".nvm", "versions", "node");
  let entries: string[];
  try {
    entries = readdirSync(nvmDir);
  } catch {
    return [];
  }
  const parsed: { readonly entry: string; readonly binDir: string; readonly version: readonly [number, number, number] }[] = [];
  for (const entry of entries) {
    const version = parseVersionTuple(entry);
    if (!version) continue;
    const binDir = join(nvmDir, entry, "bin");
    try {
      if (statSync(binDir).isDirectory()) parsed.push({ entry, binDir, version });
    } catch {
      continue;
    }
  }
  parsed.sort((a, b) => compareVersionDesc(a.version, b.version) || b.entry.localeCompare(a.entry));
  return parsed.map((item) => item.binDir);
}

export function standardUserBinDirs(homeDir: string = homedir()): string[] {
  const dirs = ["/opt/homebrew/bin", "/opt/homebrew/sbin", "/usr/local/bin"];
  if (homeDir) {
    dirs.push(
      join(homeDir, ".npm-global", "bin"),
      join(homeDir, ".bun", "bin"),
      join(homeDir, ".local", "bin"),
      join(homeDir, ".volta", "bin"),
      join(homeDir, ".asdf", "shims"),
      ...nvmNodeBins(homeDir),
    );
  }
  return dirs;
}

export function buildLocalExecEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
  homeDir: string = homedir(),
): Record<string, string | undefined> {
  const standardPath = standardUserBinDirs(homeDir).join(delimiter);
  const mergedPath = mergePathStrings(env.PATH, standardPath);
  return {
    ...env,
    ...(mergedPath !== undefined ? { PATH: mergedPath } : {}),
  };
}

export function buildCliChildEnv(
  cli: CliCommand,
  execEnv: Readonly<Record<string, string | undefined>>,
  homeDir: string = homedir(),
): Record<string, string | undefined> {
  if (cli.args.length === 0 && (cli.file.includes("/") || cli.file.includes("\\"))) {
    const cliDir = resolve(dirname(cli.file));
    const matchingNvmDir = nvmNodeBins(homeDir).find((dir) => resolve(dir) === cliDir);
    if (matchingNvmDir !== undefined) {
      const prioritizedPath = mergePathStrings(matchingNvmDir, execEnv.PATH);
      return {
        ...execEnv,
        ...(prioritizedPath !== undefined ? { PATH: prioritizedPath } : {}),
      };
    }
  }
  return { ...execEnv };
}

function isRunnableFile(candidate: string): boolean {
  try {
    if (!statSync(candidate).isFile()) return false;
    accessSync(candidate, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function findExecutableOnPath(binary: string, pathEnv: string | undefined): string | undefined {
  if (!pathEnv || binary.includes("/") || binary.includes("\\")) return undefined;
  for (const dir of pathEnv.split(delimiter)) {
    if (!dir) continue;
    const candidate = join(dir, binary);
    if (isRunnableFile(candidate)) return candidate;
  }
  return undefined;
}

function hasNonExecutableOnPath(binary: string, pathEnv: string | undefined): boolean {
  if (!pathEnv || binary.includes("/") || binary.includes("\\")) return false;
  for (const dir of pathEnv.split(delimiter)) {
    if (!dir) continue;
    const candidate = join(dir, binary);
    try {
      if (!statSync(candidate).isFile()) continue;
      accessSync(candidate, constants.X_OK);
    } catch (error) {
      const code = errorCode(error);
      if (code === "EACCES" || code === "EPERM") return true;
    }
  }
  return false;
}

export function isLocal(
  target: LocalTarget,
  env: Readonly<Record<string, string | undefined>> = process.env,
  hasCloudApiKey?: boolean,
): boolean {
  const localOnly =
    target.wda_url !== undefined ||
    target.id?.startsWith("local-") === true ||
    /^https?:\/\//i.test(target.device ?? "");
  if (target.mode === "cloud" && localOnly) {
    throw new Error('wda_url, a local- id, and a device address belong to a phone on this computer: use mode "local".');
  }
  if (target.mode) return target.mode === "local";
  const cloudConfigured = hasCloudApiKey ?? Boolean(env.LUSOR_API_KEY?.trim());
  return localOnly || !cloudConfigured;
}

export function cloudOnly(tool: string, mode: Mode | undefined): void {
  if (mode === "local") {
    throw new Error(
      `${tool} runs on Lusor Cloud only. To drive a phone on this computer, use devices, interact, scrape, crawl, or agent with mode "local".`,
    );
  }
}

export function targetArgs(target: LocalTarget): string[] {
  return [
    ...(target.device ? [`--device=${target.device}`] : []),
    ...(target.wda_url ? [`--wda-url=${target.wda_url}`] : []),
  ];
}

export function resolveLocalCli(
  env: Readonly<Record<string, string | undefined>> = process.env,
  homeDir: string = homedir(),
  siblingCli?: string,
): CliCommand {
  const named = env.LUSOR_CLI_BIN?.trim();
  const explicit = Boolean(named);
  let resolvedPath: string;
  if (named) {
    resolvedPath = named;
  } else if (siblingCli && existsSync(siblingCli)) {
    resolvedPath = siblingCli;
  } else {
    const execEnv = buildLocalExecEnv(env, homeDir);
    resolvedPath = findExecutableOnPath("lusor", execEnv.PATH) ?? "lusor";
  }
  if (!/\.[cm]?js$/i.test(resolvedPath)) return { file: resolvedPath, args: [], explicit };
  try {
    if (!statSync(resolvedPath).isFile()) {
      throw new Error(explicit ? EXPLICIT_CLI_MISSING : DEFAULT_CLI_MISSING);
    }
    accessSync(resolvedPath, constants.R_OK);
  } catch (error) {
    const launchError = formatCliLaunchError(errorCode(error), explicit);
    if (launchError) throw new Error(launchError);
    throw error;
  }
  const runtime = /^(node|bun)(\.exe)?$/i.test(basename(process.execPath)) ? process.execPath : "node";
  return { file: runtime, args: [resolvedPath], explicit };
}

export function resolveCliCommand(
  env: Readonly<Record<string, string | undefined>> = process.env,
  siblingCli?: string,
  homeDir: string = homedir(),
): CliCommand {
  return resolveLocalCli(env, homeDir, siblingCli);
}

function parseStdout(stdout: string): unknown {
  try {
    return JSON.parse(stdout);
  } catch {
    return undefined;
  }
}

export function runLusor(
  args: string[],
  signal?: AbortSignal,
  env: Readonly<Record<string, string | undefined>> = process.env,
  homeDir: string = homedir(),
): Promise<LocalRunResult> {
  const execEnv = buildLocalExecEnv(env, homeDir);
  let cli: CliCommand;
  try {
    cli = resolveLocalCli(execEnv, homeDir);
  } catch (error) {
    return Promise.reject(error);
  }
  const childEnv = buildCliChildEnv(cli, execEnv, homeDir);
  return new Promise((resolve, reject) => {
    execFile(cli.file, [...cli.args, ...args], { signal, maxBuffer: MAX_OUTPUT_BYTES, env: childEnv }, (error, stdout, stderr) => {
      if (signal?.aborted) return reject(new Error("The local run was stopped."));
      const rawCode: unknown = error?.code;
      const effectiveCode =
        rawCode === "ENOENT" && cli.args.length === 0 && hasNonExecutableOnPath(cli.file, childEnv.PATH) ? "EACCES" : rawCode;
      const launchError = formatCliLaunchError(effectiveCode, cli.explicit);
      if (launchError) return reject(new Error(launchError));
      const body = parseStdout(stdout);
      const exitCode = typeof rawCode === "number" ? rawCode : error ? 1 : 0;
      if (body === undefined) {
        const tail = stderr.trim().split("\n").slice(-5).join("\n");
        return reject(new Error(`lusor ${args[0] ?? ""} gave no result (exit ${exitCode})${tail ? `:\n${tail}` : ""}`));
      }
      const refusal = isRecord(body) ? body.error : undefined;
      if (exitCode === 2) {
        return reject(new Error(typeof refusal === "string" ? formatLocalRefusal(refusal) : `lusor ${args[0] ?? ""} refused the request`));
      }
      resolve({ body, failed: exitCode !== 0 });
    });
  });
}
