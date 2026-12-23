import { delimiter } from "node:path";

export const FOLLOWED_SHELL_VARS = ["LUSOR_API_KEY", "LUSOR_API_URL", "LUSOR_CLI_BIN", "PATH"] as const;

export type FollowedShellVar = (typeof FOLLOWED_SHELL_VARS)[number];

export type CloudConfigSource = "saved" | "shell" | "env" | "none";

export type StoredCloudConfig = {
  readonly secretToken: string | null;
  readonly baseUrl: string | null;
};

export interface PublicCloudConfig {
  readonly configured: boolean;
  readonly source: CloudConfigSource;
  readonly baseUrl: string;
}

export const EMPTY_CLOUD_CONFIG: StoredCloudConfig = {
  secretToken: null,
  baseUrl: null,
};

export const URL_CHANGE_REQUIRES_API_KEY_MESSAGE = "Enter the API key to save or change the API URL.";

export class CloudConfigValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CloudConfigValidationError";
  }
}

const FOLLOWED_SET: ReadonlySet<string> = new Set(FOLLOWED_SHELL_VARS);
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export function nonEmptyValue(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

export function isFollowedShellVar(name: string): name is FollowedShellVar {
  return FOLLOWED_SET.has(name);
}

export function mergePathStrings(...paths: readonly (string | undefined)[]): string | undefined {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const raw of paths) {
    if (!raw) continue;
    for (const part of raw.split(delimiter)) {
      if (!part || seen.has(part)) continue;
      seen.add(part);
      ordered.push(part);
    }
  }
  return ordered.length > 0 ? ordered.join(delimiter) : undefined;
}

export function validateCloudBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("API URL must be a valid https:// URL or a loopback http:// URL.");
  }
  if (parsed.username !== "" || parsed.password !== "") {
    throw new Error("API URL must not include embedded credentials.");
  }
  if (parsed.search !== "" || trimmed.includes("?") || parsed.hash !== "" || trimmed.includes("#")) {
    throw new Error("API URL must not include a query string or fragment.");
  }
  const hostname = parsed.hostname.toLowerCase();
  const allowedProtocol =
    parsed.protocol === "https:" || (parsed.protocol === "http:" && LOOPBACK_HOSTS.has(hostname));
  if (!allowedProtocol) {
    throw new Error("API URL must use https:// (or http:// for localhost / 127.0.0.1 / [::1]).");
  }
  return parsed.toString().replace(/\/+$/, "");
}

export interface ShellEnvStore {
  changed(name: string, value: string | undefined): void;
  notFollowed(names: readonly string[]): void;
  snapshot(): Readonly<Partial<Record<FollowedShellVar, string>>>;
  revision(): number;
  subscribe(listener: () => void): () => void;
}

export function createShellEnvStore(): ShellEnvStore {
  // INVARIANT: Values live in server memory only; never log, serialize, or expose them outside server code.
  const values = new Map<FollowedShellVar, string>();
  const listeners = new Set<() => void>();
  let rev = 0;

  const notify = (): void => {
    rev += 1;
    for (const listener of listeners) listener();
  };

  return {
    changed(name, value) {
      if (!isFollowedShellVar(name)) return;
      const normalized = value === undefined ? undefined : name === "PATH" ? (value.length > 0 ? value : undefined) : nonEmptyValue(value);
      const prev = values.get(name);
      if (normalized === undefined) {
        if (prev === undefined) return;
        values.delete(name);
        notify();
        return;
      }
      if (prev === normalized) return;
      values.set(name, normalized);
      notify();
    },
    notFollowed(names) {
      let updated = false;
      for (const name of names) {
        if (!isFollowedShellVar(name)) continue;
        if (values.delete(name)) updated = true;
      }
      if (updated) notify();
    },
    snapshot() {
      const out: Partial<Record<FollowedShellVar, string>> = {};
      for (const [key, value] of values) out[key] = value;
      return out;
    },
    revision() {
      return rev;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function describeCloudConfig(
  saved: StoredCloudConfig,
  shell: Readonly<Partial<Record<FollowedShellVar, string>>>,
  procEnv: Readonly<Record<string, string | undefined>>,
): PublicCloudConfig {
  let source: CloudConfigSource = "none";
  if (nonEmptyValue(saved.secretToken)) {
    source = "saved";
  } else if (nonEmptyValue(shell.LUSOR_API_KEY)) {
    source = "shell";
  } else if (nonEmptyValue(procEnv.LUSOR_API_KEY)) {
    source = "env";
  }
  return {
    configured: source !== "none",
    source,
    baseUrl: source === "saved" ? (saved.baseUrl ?? "") : "",
  };
}

export function resolveRuntimeEnvValues(
  saved: StoredCloudConfig,
  shell: Readonly<Partial<Record<FollowedShellVar, string>>>,
  procEnv: Readonly<Record<string, string | undefined>>,
  savedApiKey?: string,
): Record<string, string | undefined> {
  const [savedKey, shellKey, procKey] = [nonEmptyValue(savedApiKey), nonEmptyValue(shell.LUSOR_API_KEY), nonEmptyValue(procEnv.LUSOR_API_KEY)];
  const apiKey = savedKey ?? shellKey ?? procKey;
  const baseUrl = savedKey ? nonEmptyValue(saved.baseUrl) : shellKey ? nonEmptyValue(shell.LUSOR_API_URL) : procKey ? nonEmptyValue(procEnv.LUSOR_API_URL) : (nonEmptyValue(shell.LUSOR_API_URL) ?? nonEmptyValue(procEnv.LUSOR_API_URL));
  const cliBin = nonEmptyValue(shell.LUSOR_CLI_BIN) ?? nonEmptyValue(procEnv.LUSOR_CLI_BIN);
  const mergedPath = mergePathStrings(shell.PATH, procEnv.PATH);

  const out: Record<string, string | undefined> = { ...procEnv };
  if (apiKey !== undefined) out.LUSOR_API_KEY = apiKey;
  else delete out.LUSOR_API_KEY;
  if (baseUrl !== undefined) out.LUSOR_API_URL = baseUrl;
  else delete out.LUSOR_API_URL;
  if (cliBin !== undefined) out.LUSOR_CLI_BIN = cliBin;
  else delete out.LUSOR_CLI_BIN;
  if (mergedPath !== undefined) out.PATH = mergedPath;
  return out;
}

const CLOUD_CREDENTIAL_ENV_RE = /^LUSOR_(?:API_KEY|API_URL|.*_(?:KEY|TOKEN|SECRET))$/i;

export function stripCloudCredentialsFromEnv(
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(env)) {
    if (CLOUD_CREDENTIAL_ENV_RE.test(key)) continue;
    out[key] = value;
  }
  return out;
}

export interface ThingSecretVault<TThing extends string, TCleanupCtx> {
  put(args: { readonly thing: TThing; readonly value: Uint8Array }, ctx: TCleanupCtx): Promise<string>;
  remove(args: { readonly thing: TThing; readonly token: string }, ctx: TCleanupCtx): Promise<unknown>;
  keepOnly(args: { readonly thing: TThing; readonly tokens?: readonly string[] }, ctx: TCleanupCtx): Promise<unknown>;
}

export interface ThingConfigStore<TCtx> {
  current(): StoredCloudConfig;
  update(fn: (current: StoredCloudConfig) => StoredCloudConfig, ctx: TCtx): Promise<unknown>;
}

export interface ThingSecretReconcilerOptions<TCleanupCtx> {
  readonly onCleanupError?: (what: string, error: unknown, ctx: TCleanupCtx) => void;
}

export interface ThingSecretReconciler<
  TThing extends string,
  TCtx extends TCleanupCtx,
  TCleanupCtx extends { readonly abortSignal: AbortSignal | undefined },
> {
  reconcileStartup(
    thing: TThing,
    vault: ThingSecretVault<TThing, TCleanupCtx>,
    readCurrentToken: () => string | null,
    ctx: TCleanupCtx,
  ): Promise<void>;
  saveConfig(
    args: {
      readonly thing: TThing;
      readonly vault: ThingSecretVault<TThing, TCleanupCtx>;
      readonly store: ThingConfigStore<TCtx>;
      readonly apiKey?: string;
      readonly baseUrl?: string | null;
      readonly cleanupCtx: TCleanupCtx;
    },
    ctx: TCtx,
  ): Promise<StoredCloudConfig>;
  clearApiKey(
    args: {
      readonly thing: TThing;
      readonly vault: ThingSecretVault<TThing, TCleanupCtx>;
      readonly store: ThingConfigStore<TCtx>;
      readonly cleanupCtx: TCleanupCtx;
    },
    ctx: TCtx,
  ): Promise<StoredCloudConfig>;
  forget(thing: TThing): void;
}

export function createThingSecretReconciler<
  TThing extends string,
  TCtx extends TCleanupCtx,
  TCleanupCtx extends { readonly abortSignal: AbortSignal | undefined },
>(
  options: ThingSecretReconcilerOptions<TCleanupCtx> = {},
): ThingSecretReconciler<TThing, TCtx, TCleanupCtx> {
  // INVARIANT: Serialize put, store.update, and keepOnly per thing so cleanup never deletes an in-flight put token.
  const locks = new Map<TThing, Promise<void>>();
  const lastCommittedTokens = new Map<TThing, string | null>();
  const reconciled = new Set<TThing>();

  async function withThingLock<T>(thing: TThing, fn: () => Promise<T>): Promise<T> {
    const previous = locks.get(thing) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => gate);
    locks.set(thing, tail);
    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (locks.get(thing) === tail) {
        locks.delete(thing);
      }
    }
  }

  async function keepOnlyToken(
    thing: TThing,
    vault: ThingSecretVault<TThing, TCleanupCtx>,
    token: string | null,
    ctx: TCleanupCtx,
  ): Promise<void> {
    const active = nonEmptyValue(token);
    await vault.keepOnly({ thing, tokens: active ? [active] : [] }, ctx);
    reconciled.add(thing);
  }

  async function bestEffortKeepOnly(
    thing: TThing,
    vault: ThingSecretVault<TThing, TCleanupCtx>,
    token: string | null,
    cleanupCtx: TCleanupCtx,
  ): Promise<void> {
    try {
      await keepOnlyToken(thing, vault, token, cleanupCtx);
    } catch (cleanupError) {
      reconciled.delete(thing);
      options.onCleanupError?.(
        `lusor: retired secrets for ${thing} remain until next reconciliation`,
        cleanupError,
        cleanupCtx,
      );
    }
  }

  return {
    async reconcileStartup(thing, vault, readCurrentToken, ctx) {
      if (reconciled.has(thing) || ctx.abortSignal?.aborted) return;
      await withThingLock(thing, async () => {
        if (reconciled.has(thing) || ctx.abortSignal?.aborted) return;
        const token = lastCommittedTokens.has(thing) ? (lastCommittedTokens.get(thing) ?? null) : readCurrentToken();
        try {
          await keepOnlyToken(thing, vault, token, ctx);
        } catch (error) {
          if (ctx.abortSignal?.aborted) return;
          throw error;
        }
      });
    },

    saveConfig({ thing, vault, store, apiKey, baseUrl, cleanupCtx }, ctx) {
      return withThingLock(thing, async () => {
        ctx.abortSignal?.throwIfAborted();
        if (apiKey !== undefined) {
          const secretBytes = Buffer.from(apiKey, "utf8");
          let newToken: string;
          try {
            newToken = await vault.put({ thing, value: secretBytes }, ctx);
          } finally {
            secretBytes.fill(0);
          }

          let written: StoredCloudConfig = store.current();
          try {
            await store.update(() => {
              written = {
                secretToken: newToken,
                baseUrl: baseUrl ?? null,
              };
              return written;
            }, ctx);
          } catch (error) {
            reconciled.delete(thing);
            try {
              await vault.remove({ thing, token: newToken }, cleanupCtx);
            } catch (cleanupError) {
              options.onCleanupError?.(`lusor: failed to remove orphaned secret for ${thing}`, cleanupError, cleanupCtx);
            }
            throw error;
          }

          lastCommittedTokens.set(thing, written.secretToken);
          reconciled.delete(thing);
          await bestEffortKeepOnly(thing, vault, written.secretToken, cleanupCtx);
          return written;
        }

        if (baseUrl !== undefined) {
          let written: StoredCloudConfig = store.current();
          if (baseUrl !== written.baseUrl && (written.secretToken !== null || baseUrl !== null)) {
            throw new CloudConfigValidationError(URL_CHANGE_REQUIRES_API_KEY_MESSAGE);
          }
          await store.update((current) => {
            if (baseUrl !== current.baseUrl && (current.secretToken !== null || baseUrl !== null)) {
              throw new CloudConfigValidationError(URL_CHANGE_REQUIRES_API_KEY_MESSAGE);
            }
            written = {
              secretToken: current.secretToken,
              baseUrl,
            };
            return written;
          }, ctx);
          lastCommittedTokens.set(thing, written.secretToken);
          await bestEffortKeepOnly(thing, vault, written.secretToken, cleanupCtx);
          return written;
        }

        const current = store.current();
        if (!reconciled.has(thing)) {
          const token = lastCommittedTokens.has(thing) ? (lastCommittedTokens.get(thing) ?? null) : current.secretToken;
          await bestEffortKeepOnly(thing, vault, token, cleanupCtx);
        }
        return current;
      });
    },

    clearApiKey({ thing, vault, store, cleanupCtx }, ctx) {
      return withThingLock(thing, async () => {
        ctx.abortSignal?.throwIfAborted();
        let written: StoredCloudConfig = store.current();
        await store.update((current) => {
          written = {
            secretToken: null,
            baseUrl: null,
          };
          return written;
        }, ctx);
        lastCommittedTokens.set(thing, null);
        reconciled.delete(thing);
        await bestEffortKeepOnly(thing, vault, null, cleanupCtx);
        return written;
      });
    },

    forget(thing) {
      reconciled.delete(thing);
      lastCommittedTokens.delete(thing);
    },
  };
}
