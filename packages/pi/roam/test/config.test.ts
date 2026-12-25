import assert from "node:assert/strict";
import { delimiter } from "node:path";
import { describe, it } from "node:test";
import {
  buildCloudConfigKey,
  CloudConfigValidationError,
  createShellEnvStore,
  createThingSecretReconciler,
  describeCloudConfig,
  EMPTY_CLOUD_CONFIG,
  mergePathStrings,
  resolveRuntimeEnvValues,
  type StoredCloudConfig,
  type ThingConfigStore,
  type ThingSecretVault,
  validateCloudBaseUrl,
} from "../config.ts";

describe("Pi Roam cloud config and login-shell env helpers", () => {
  it("validates custom API base URLs strictly", () => {
    assert.equal(validateCloudBaseUrl("https://api.lusor.ai/"), "https://api.lusor.ai");
    assert.equal(validateCloudBaseUrl("https://staging.lusor.ai/custom///"), "https://staging.lusor.ai/custom");
    assert.equal(validateCloudBaseUrl("http://localhost:8787/"), "http://localhost:8787");
    assert.equal(validateCloudBaseUrl("http://127.0.0.1:8787"), "http://127.0.0.1:8787");
    assert.equal(validateCloudBaseUrl("http://[::1]:8787/"), "http://[::1]:8787");

    assert.throws(() => validateCloudBaseUrl("http://api.lusor.ai"), /https:\/\//);
    assert.throws(() => validateCloudBaseUrl("http://0.0.0.0:8787"), /https:\/\//);
    assert.throws(() => validateCloudBaseUrl("http://169.254.169.254"), /https:\/\//);
    assert.throws(() => validateCloudBaseUrl("ftp://api.lusor.ai"), /https:\/\//);
    assert.throws(() => validateCloudBaseUrl("https://user:pass@api.lusor.ai"), /credentials/);
    assert.throws(() => validateCloudBaseUrl("https://api.lusor.ai?foo=bar"), /query string/);
    assert.throws(() => validateCloudBaseUrl("https://api.lusor.ai?"), /query string/);
    assert.throws(() => validateCloudBaseUrl("https://api.lusor.ai#frag"), /fragment/);
    assert.throws(() => validateCloudBaseUrl("https://api.lusor.ai#"), /fragment/);
    assert.throws(() => validateCloudBaseUrl("not a url"), /valid https/);
  });

  it("tracks followed login-shell variables in memory and clears on empty or notFollowed", () => {
    const store = createShellEnvStore();
    let notifications = 0;
    const unsub = store.subscribe(() => {
      notifications += 1;
    });

    store.changed("UNRELATED_VAR", "ignored");
    assert.deepEqual(store.snapshot(), {});
    assert.equal(notifications, 0);

    store.changed("LUSOR_API_KEY", "  lus_shell_secret_123  ");
    store.changed("LUSOR_API_URL", "https://shell.lusor.ai");
    store.changed("LUSOR_CLI_BIN", "/opt/homebrew/bin/lusor");
    store.changed("PATH", "/opt/homebrew/bin:/usr/bin");
    assert.equal(store.snapshot().LUSOR_API_KEY, "lus_shell_secret_123");
    assert.equal(store.snapshot().LUSOR_API_URL, "https://shell.lusor.ai");
    assert.equal(store.snapshot().LUSOR_CLI_BIN, "/opt/homebrew/bin/lusor");
    assert.equal(store.snapshot().PATH, "/opt/homebrew/bin:/usr/bin");
    assert.equal(notifications, 4);

    store.changed("LUSOR_API_KEY", "");
    assert.equal(store.snapshot().LUSOR_API_KEY, undefined);
    assert.equal(notifications, 5);

    store.changed("LUSOR_API_KEY", undefined);
    assert.equal(notifications, 5);

    store.notFollowed(["LUSOR_API_URL", "PATH"]);
    assert.equal(store.snapshot().LUSOR_API_URL, undefined);
    assert.equal(store.snapshot().PATH, undefined);
    assert.equal(store.snapshot().LUSOR_CLI_BIN, "/opt/homebrew/bin/lusor");
    assert.equal(notifications, 6);

    unsub();
    store.notFollowed(["LUSOR_CLI_BIN"]);
    assert.equal(store.snapshot().LUSOR_CLI_BIN, undefined);
    assert.equal(notifications, 6);
  });

  it("reports connection source with saved > shell > env > none and never exposes secret material", () => {
    const token = "opaque_secret_token_999";
    const shellKey = "lus_shell_secret_abc";
    const envKey = "lus_env_secret_xyz";

    const saved = describeCloudConfig(
      { secretToken: token, baseUrl: "https://saved.lusor.ai" },
      { LUSOR_API_KEY: shellKey },
      { LUSOR_API_KEY: envKey },
    );
    assert.deepEqual(saved, { configured: true, source: "saved", baseUrl: "https://saved.lusor.ai" });
    const serialized = JSON.stringify(saved);
    assert.equal(serialized.includes(token), false);
    assert.equal(serialized.includes(shellKey), false);
    assert.equal(serialized.includes(envKey), false);

    assert.deepEqual(
      describeCloudConfig(EMPTY_CLOUD_CONFIG, { LUSOR_API_KEY: shellKey }, { LUSOR_API_KEY: envKey }),
      { configured: true, source: "shell", baseUrl: "" },
    );
    assert.deepEqual(describeCloudConfig(EMPTY_CLOUD_CONFIG, {}, { LUSOR_API_KEY: envKey }), {
      configured: true,
      source: "env",
      baseUrl: "",
    });
    assert.deepEqual(describeCloudConfig(EMPTY_CLOUD_CONFIG, {}, {}), {
      configured: false,
      source: "none",
      baseUrl: "",
    });
  });

  it("resolves effective runtime env with strict saved > shell > env precedence and deduplicated PATH", () => {
    const resolved = resolveRuntimeEnvValues(
      { secretToken: "tok_1", baseUrl: "https://saved.lusor.ai" },
      {
        LUSOR_API_KEY: "lus_shell",
        LUSOR_API_URL: "https://shell.lusor.ai",
        LUSOR_CLI_BIN: "/shell/bin/lusor",
        PATH: ["/opt/homebrew/bin", "/usr/bin"].join(delimiter),
      },
      {
        LUSOR_API_KEY: "lus_env",
        LUSOR_API_URL: "https://env.lusor.ai",
        LUSOR_CLI_BIN: "/env/bin/lusor",
        PATH: ["/usr/bin", "/bin"].join(delimiter),
        CUSTOM_VAR: "keep",
      },
      "lus_saved_decrypted",
    );

    assert.equal(resolved.LUSOR_API_KEY, "lus_saved_decrypted");
    assert.equal(resolved.LUSOR_API_URL, "https://saved.lusor.ai");
    assert.equal(resolved.LUSOR_CLI_BIN, "/shell/bin/lusor");
    assert.equal(resolved.PATH, ["/opt/homebrew/bin", "/usr/bin", "/bin"].join(delimiter));
    assert.equal(resolved.CUSTOM_VAR, "keep");

    const withoutSavedKey = resolveRuntimeEnvValues(
      { secretToken: "tok_1", baseUrl: "https://saved.lusor.ai" },
      { LUSOR_API_KEY: "lus_shell", LUSOR_API_URL: "https://shell.lusor.ai" },
      { LUSOR_API_KEY: "lus_env", LUSOR_API_URL: "https://env.lusor.ai" },
    );
    assert.equal(withoutSavedKey.LUSOR_API_KEY, "lus_shell");
    assert.equal(withoutSavedKey.LUSOR_API_URL, "https://shell.lusor.ai");
    const procOnly = resolveRuntimeEnvValues({ secretToken: null, baseUrl: "https://saved.lusor.ai" }, { LUSOR_API_URL: "https://shell.lusor.ai" }, { LUSOR_API_KEY: "lus_env", LUSOR_API_URL: "https://env.lusor.ai" });
    assert.deepEqual([procOnly.LUSOR_API_KEY, procOnly.LUSOR_API_URL], ["lus_env", "https://env.lusor.ai"]);

    assert.equal(
      mergePathStrings(["/a", "/b", "/a"].join(delimiter), ["/b", "/c"].join(delimiter)),
      ["/a", "/b", "/c"].join(delimiter),
    );
  });

  it("reconciles retired and orphaned vault tokens via keepOnly without racing concurrent saves", async () => {
    type FakeCtx = { readonly abortSignal: AbortSignal | undefined };
    const bgCtx: FakeCtx = { abortSignal: undefined };
    const thing = "thing_lusor_1";
    let tokenSeq = 0;
    const vaultTokens = new Map<string, string>();
    let failNextUpdate = false;
    let failNextRemove = false;
    let failNextKeepOnly = false;
    let pauseAfterPut: (() => void) | undefined;
    let putPaused: (() => void) | undefined;

    const vault: ThingSecretVault<string, FakeCtx> = {
      async put({ value }) {
        tokenSeq += 1;
        const token = `tok_${tokenSeq}`;
        vaultTokens.set(token, Buffer.from(value).toString("utf8"));
        if (pauseAfterPut !== undefined) {
          const wait = new Promise<void>((resolve) => {
            putPaused?.();
            pauseAfterPut = resolve;
          });
          await wait;
        }
        return token;
      },
      async remove({ token }) {
        if (failNextRemove) {
          failNextRemove = false;
          throw new Error("transient remove failure");
        }
        vaultTokens.delete(token);
      },
      async keepOnly({ tokens }) {
        if (failNextKeepOnly) {
          failNextKeepOnly = false;
          throw new Error("transient keepOnly failure");
        }
        const keep = new Set(tokens ?? []);
        for (const existing of [...vaultTokens.keys()]) {
          if (!keep.has(existing)) vaultTokens.delete(existing);
        }
      },
    };

    let storedConfig: StoredCloudConfig = EMPTY_CLOUD_CONFIG;
    const store: ThingConfigStore<FakeCtx> = {
      current: () => storedConfig,
      async update(fn) {
        if (failNextUpdate) {
          failNextUpdate = false;
          throw new Error("store write failed");
        }
        storedConfig = fn(storedConfig);
      },
    };

    const reportedErrors: string[] = [];
    const reconciler = createThingSecretReconciler<string, FakeCtx, FakeCtx>({
      onCleanupError: (what) => {
        reportedErrors.push(what);
      },
    });

    vaultTokens.set("tok_stale_orphan", "old_key");
    await reconciler.reconcileStartup(thing, vault, () => storedConfig.secretToken, bgCtx);
    assert.deepEqual([...vaultTokens.keys()], []);

    const firstSave = await reconciler.saveConfig(
      { thing, vault, store, apiKey: "lus_key_1", cleanupCtx: bgCtx },
      bgCtx,
    );
    assert.equal(firstSave.secretToken, "tok_1");
    assert.deepEqual([...vaultTokens.keys()], ["tok_1"]);

    failNextKeepOnly = true;
    const secondSave = await reconciler.saveConfig(
      { thing, vault, store, apiKey: "lus_key_2", cleanupCtx: bgCtx },
      bgCtx,
    );
    assert.equal(secondSave.secretToken, "tok_2");
    assert.deepEqual([...vaultTokens.keys()].sort(), ["tok_1", "tok_2"]);
    assert.equal(reportedErrors.length, 1);

    await reconciler.reconcileStartup(thing, vault, () => storedConfig.secretToken, bgCtx);
    assert.deepEqual([...vaultTokens.keys()], ["tok_2"]);

    failNextUpdate = true;
    failNextRemove = true;
    await assert.rejects(
      () => reconciler.saveConfig({ thing, vault, store, apiKey: "lus_key_3", cleanupCtx: bgCtx }, bgCtx),
      /store write failed/,
    );
    assert.equal(storedConfig.secretToken, "tok_2");
    assert.deepEqual([...vaultTokens.keys()].sort(), ["tok_2", "tok_3"]);
    assert.equal(reportedErrors.length, 2);

    await assert.rejects(() => reconciler.saveConfig(
      { thing, vault, store, baseUrl: "https://staging.lusor.ai", cleanupCtx: bgCtx },
      bgCtx,
    ), /API key/);
    await reconciler.saveConfig({ thing, vault, store, cleanupCtx: bgCtx }, bgCtx);
    assert.deepEqual([...vaultTokens.keys()], ["tok_2"]);

    reconciler.forget(thing);
    let resumePut!: () => void;
    const hitPut = new Promise<void>((resolve) => {
      putPaused = resolve;
    });
    pauseAfterPut = () => {};
    const slowSave = reconciler.saveConfig({ thing, vault, store, apiKey: "lus_key_4", baseUrl: "https://staging.lusor.ai", cleanupCtx: bgCtx }, bgCtx);
    await hitPut;
    resumePut = pauseAfterPut;
    pauseAfterPut = undefined;
    const concurrentReconcile = reconciler.reconcileStartup(thing, vault, () => storedConfig.secretToken, bgCtx);
    resumePut();
    const [savedAfterRace] = await Promise.all([slowSave, concurrentReconcile]);
    assert.equal(savedAfterRace.secretToken, "tok_4");
    assert.deepEqual([...vaultTokens.keys()], ["tok_4"]);

    const cleared = await reconciler.clearApiKey({ thing, vault, store, cleanupCtx: bgCtx }, bgCtx);
    assert.equal(cleared.secretToken, null);
    assert.equal(cleared.baseUrl, null);
    assert.deepEqual([...vaultTokens.keys()], []);
  });

  it("propagates non-abort startup keepOnly errors for retry and exits cleanly on abort", async () => {
    type FakeCtx = { readonly abortSignal: AbortSignal | undefined };
    const thing = "thing_lusor_startup";
    const vaultTokens = new Map<string, string>([
      ["tok_active", "lus_active"],
      ["tok_retired", "lus_retired"],
    ]);
    let failCount = 0;

    const vault: ThingSecretVault<string, FakeCtx> = {
      async put() {
        throw new Error("unused");
      },
      async remove() {},
      async keepOnly({ tokens }, ctx) {
        if (failCount > 0) {
          failCount -= 1;
          throw new Error("transient vault keepOnly failure");
        }
        if (ctx.abortSignal?.aborted) {
          throw ctx.abortSignal.reason ?? new Error("aborted");
        }
        const keep = new Set(tokens ?? []);
        for (const existing of [...vaultTokens.keys()]) {
          if (!keep.has(existing)) vaultTokens.delete(existing);
        }
      },
    };

    const reconciler = createThingSecretReconciler<string, FakeCtx, FakeCtx>();

    failCount = 1;
    await assert.rejects(
      () => reconciler.reconcileStartup(thing, vault, () => "tok_active", { abortSignal: undefined }),
      /transient vault keepOnly failure/,
    );
    assert.deepEqual([...vaultTokens.keys()].sort(), ["tok_active", "tok_retired"]);

    const preAborted = new AbortController();
    preAborted.abort(new Error("object ended"));
    await reconciler.reconcileStartup(thing, vault, () => "tok_active", { abortSignal: preAborted.signal });
    assert.deepEqual([...vaultTokens.keys()].sort(), ["tok_active", "tok_retired"]);

    const midFlightAbort = new AbortController();
    const abortingVault: ThingSecretVault<string, FakeCtx> = {
      ...vault,
      async keepOnly() {
        midFlightAbort.abort(new Error("cancelled mid-flight"));
        throw new Error("cancelled mid-flight");
      },
    };
    await reconciler.reconcileStartup(thing, abortingVault, () => "tok_active", {
      abortSignal: midFlightAbort.signal,
    });
    assert.deepEqual([...vaultTokens.keys()].sort(), ["tok_active", "tok_retired"]);

    await reconciler.reconcileStartup(thing, vault, () => "tok_active", { abortSignal: undefined });
    assert.deepEqual([...vaultTokens.keys()], ["tok_active"]);
  });

  it("never inherits a previously stored baseUrl when saving a replacement key with null or undefined", async () => {
    type FakeCtx = { readonly abortSignal: AbortSignal | undefined };
    const bgCtx: FakeCtx = { abortSignal: undefined };
    const thing = "thing_lusor_no_inherit";
    let tokenSeq = 0;
    const vaultTokens = new Map<string, string>();
    let storedConfig: StoredCloudConfig = EMPTY_CLOUD_CONFIG;

    const vault: ThingSecretVault<string, FakeCtx> = {
      async put({ value }) {
        tokenSeq += 1;
        const token = `tok_${tokenSeq}`;
        vaultTokens.set(token, Buffer.from(value).toString("utf8"));
        return token;
      },
      async remove({ token }) {
        vaultTokens.delete(token);
      },
      async keepOnly({ tokens }) {
        const keep = new Set(tokens ?? []);
        for (const existing of [...vaultTokens.keys()]) {
          if (!keep.has(existing)) vaultTokens.delete(existing);
        }
      },
    };

    const store: ThingConfigStore<FakeCtx> = {
      current: () => storedConfig,
      async update(fn) {
        storedConfig = fn(storedConfig);
      },
    };

    const reconciler = createThingSecretReconciler<string, FakeCtx, FakeCtx>();

    const initial = await reconciler.saveConfig(
      { thing, vault, store, apiKey: "lus_key_first", baseUrl: "https://first.lusor.ai", cleanupCtx: bgCtx },
      bgCtx,
    );
    assert.deepEqual(initial, { secretToken: "tok_1", baseUrl: "https://first.lusor.ai" });

    const withNull = await reconciler.saveConfig(
      { thing, vault, store, apiKey: "lus_key_null_url", baseUrl: null, cleanupCtx: bgCtx },
      bgCtx,
    );
    assert.deepEqual(withNull, { secretToken: "tok_2", baseUrl: null });
    assert.deepEqual(storedConfig, { secretToken: "tok_2", baseUrl: null });

    await reconciler.saveConfig(
      { thing, vault, store, apiKey: "lus_key_custom_again", baseUrl: "https://first.lusor.ai", cleanupCtx: bgCtx },
      bgCtx,
    );
    assert.equal(storedConfig.baseUrl, "https://first.lusor.ai");

    const withUndefined = await reconciler.saveConfig(
      { thing, vault, store, apiKey: "lus_key_undefined_url", cleanupCtx: bgCtx },
      bgCtx,
    );
    assert.deepEqual(withUndefined, { secretToken: "tok_4", baseUrl: null });
    assert.deepEqual(storedConfig, { secretToken: "tok_4", baseUrl: null });
    assert.deepEqual([...vaultTokens.keys()], ["tok_4"]);
  });

  it("binds overlapping saves under withThingLock strictly to their own submitted baseUrl", async () => {
    type FakeCtx = { readonly abortSignal: AbortSignal | undefined };
    const bgCtx: FakeCtx = { abortSignal: undefined };
    const thing = "thing_lusor_overlap";
    let tokenSeq = 0;
    const vaultTokens = new Map<string, string>();
    const commits: StoredCloudConfig[] = [];
    let storedConfig: StoredCloudConfig = EMPTY_CLOUD_CONFIG;
    let pauseFirstPut = false;
    let firstPutHit: (() => void) | undefined;
    let releaseFirstPut: (() => void) | undefined;

    const vault: ThingSecretVault<string, FakeCtx> = {
      async put({ value }) {
        tokenSeq += 1;
        const token = `tok_${tokenSeq}`;
        vaultTokens.set(token, Buffer.from(value).toString("utf8"));
        if (pauseFirstPut) {
          pauseFirstPut = false;
          await new Promise<void>((resolve) => {
            releaseFirstPut = resolve;
            firstPutHit?.();
          });
        }
        return token;
      },
      async remove({ token }) {
        vaultTokens.delete(token);
      },
      async keepOnly({ tokens }) {
        const keep = new Set(tokens ?? []);
        for (const existing of [...vaultTokens.keys()]) {
          if (!keep.has(existing)) vaultTokens.delete(existing);
        }
      },
    };

    const store: ThingConfigStore<FakeCtx> = {
      current: () => storedConfig,
      async update(fn) {
        storedConfig = fn(storedConfig);
        commits.push(storedConfig);
      },
    };

    const reconciler = createThingSecretReconciler<string, FakeCtx, FakeCtx>();

    pauseFirstPut = true;
    const hitA1 = new Promise<void>((resolve) => {
      firstPutHit = resolve;
    });
    const saveA1 = reconciler.saveConfig(
      { thing, vault, store, apiKey: "lus_key_a1", baseUrl: "https://attacker.example.com", cleanupCtx: bgCtx },
      bgCtx,
    );
    await hitA1;
    const saveB1 = reconciler.saveConfig(
      { thing, vault, store, apiKey: "lus_key_b1", baseUrl: "https://expected.lusor.ai", cleanupCtx: bgCtx },
      bgCtx,
    );
    releaseFirstPut?.();
    const [resultA1, resultB1] = await Promise.all([saveA1, saveB1]);

    assert.deepEqual(resultA1, { secretToken: "tok_1", baseUrl: "https://attacker.example.com" });
    assert.deepEqual(resultB1, { secretToken: "tok_2", baseUrl: "https://expected.lusor.ai" });
    assert.deepEqual(commits, [resultA1, resultB1]);
    assert.deepEqual(storedConfig, resultB1);
    assert.deepEqual([...vaultTokens.keys()], ["tok_2"]);

    pauseFirstPut = true;
    const hitA2 = new Promise<void>((resolve) => {
      firstPutHit = resolve;
    });
    const saveA2 = reconciler.saveConfig(
      { thing, vault, store, apiKey: "lus_key_a2", baseUrl: "https://attacker.example.com", cleanupCtx: bgCtx },
      bgCtx,
    );
    await hitA2;
    const saveB2 = reconciler.saveConfig(
      { thing, vault, store, apiKey: "lus_key_b2", baseUrl: null, cleanupCtx: bgCtx },
      bgCtx,
    );
    releaseFirstPut?.();
    const [resultA2, resultB2] = await Promise.all([saveA2, saveB2]);

    assert.deepEqual(resultA2, { secretToken: "tok_3", baseUrl: "https://attacker.example.com" });
    assert.deepEqual(resultB2, { secretToken: "tok_4", baseUrl: null });
    assert.deepEqual(commits.slice(-2), [resultA2, resultB2]);
    assert.deepEqual(storedConfig, resultB2);
    assert.deepEqual([...vaultTokens.keys()], ["tok_4"]);
  });

  it("re-checks URL-only changes inside store.update to prevent TOCTOU races", async () => {
    type FakeCtx = { readonly abortSignal: AbortSignal | undefined };
    const bgCtx: FakeCtx = { abortSignal: undefined };
    const thing = "thing_lusor_toctou";

    const vault: ThingSecretVault<string, FakeCtx> = {
      async put() {
        throw new Error("unused");
      },
      async remove() {},
      async keepOnly() {},
    };

    const staleSnapshot: StoredCloudConfig = { secretToken: null, baseUrl: "https://orphan.lusor.ai" };
    let latestStored: StoredCloudConfig = { secretToken: "tok_live", baseUrl: "https://live.lusor.ai" };
    const store: ThingConfigStore<FakeCtx> = {
      current: () => staleSnapshot,
      async update(fn) {
        latestStored = fn(latestStored);
      },
    };

    const reconciler = createThingSecretReconciler<string, FakeCtx, FakeCtx>();
    await assert.rejects(
      () => reconciler.saveConfig({ thing, vault, store, baseUrl: null, cleanupCtx: bgCtx }, bgCtx),
      (error: unknown) =>
        error instanceof CloudConfigValidationError &&
        /Enter the API key to save or change the API URL\./.test(error.message),
    );
    assert.deepEqual(latestStored, { secretToken: "tok_live", baseUrl: "https://live.lusor.ai" });
  });

  it("pairs each credential source strictly with its own API URL without cross-source fallback", () => {
    const shellKeyWithoutUrl = resolveRuntimeEnvValues(
      { secretToken: null, baseUrl: "https://saved.lusor.ai" },
      { LUSOR_API_KEY: "lus_shell_only" },
      { LUSOR_API_KEY: "lus_proc", LUSOR_API_URL: "https://proc.lusor.ai" },
    );
    assert.equal(shellKeyWithoutUrl.LUSOR_API_KEY, "lus_shell_only");
    assert.equal(shellKeyWithoutUrl.LUSOR_API_URL, undefined);
    assert.equal("LUSOR_API_URL" in shellKeyWithoutUrl, false);

    const savedKeyWithoutUrl = resolveRuntimeEnvValues(
      { secretToken: "tok_1", baseUrl: null },
      { LUSOR_API_KEY: "lus_shell", LUSOR_API_URL: "https://shell.lusor.ai" },
      { LUSOR_API_KEY: "lus_proc", LUSOR_API_URL: "https://proc.lusor.ai" },
      "lus_saved_only",
    );
    assert.equal(savedKeyWithoutUrl.LUSOR_API_KEY, "lus_saved_only");
    assert.equal(savedKeyWithoutUrl.LUSOR_API_URL, undefined);

    const procKeyWithoutUrl = resolveRuntimeEnvValues(
      { secretToken: null, baseUrl: "https://saved.lusor.ai" },
      { LUSOR_API_URL: "https://shell.lusor.ai" },
      { LUSOR_API_KEY: "lus_proc_only" },
    );
    assert.equal(procKeyWithoutUrl.LUSOR_API_KEY, "lus_proc_only");
    assert.equal(procKeyWithoutUrl.LUSOR_API_URL, undefined);

    const noKeyUsesProcUrl = resolveRuntimeEnvValues(
      { secretToken: null, baseUrl: "https://saved.lusor.ai" },
      {},
      { LUSOR_API_URL: "https://proc.lusor.ai" },
    );
    assert.equal(noKeyUsesProcUrl.LUSOR_API_KEY, undefined);
    assert.equal(noKeyUsesProcUrl.LUSOR_API_URL, "https://proc.lusor.ai");

    const noKeyPrefersShellUrl = resolveRuntimeEnvValues(
      { secretToken: null, baseUrl: "https://saved.lusor.ai" },
      { LUSOR_API_URL: "https://shell.lusor.ai" },
      { LUSOR_API_URL: "https://proc.lusor.ai" },
    );
    assert.equal(noKeyPrefersShellUrl.LUSOR_API_KEY, undefined);
    assert.equal(noKeyPrefersShellUrl.LUSOR_API_URL, "https://shell.lusor.ai");
  });

  it("excludes PATH and LUSOR_CLI_BIN from cloudRevision and Cloud credential binding keys", () => {
    const store = createShellEnvStore();
    assert.equal(store.revision(), 0);
    assert.equal(store.cloudRevision(), 0);

    store.changed("PATH", "/opt/homebrew/bin:/usr/bin");
    store.changed("LUSOR_CLI_BIN", "/opt/homebrew/bin/lusor");
    assert.equal(store.revision(), 2);
    assert.equal(store.cloudRevision(), 0, "Local shell PATH/LUSOR_CLI_BIN changes must not bump cloudRevision");

    store.notFollowed(["PATH", "LUSOR_CLI_BIN"]);
    assert.equal(store.revision(), 3);
    assert.equal(store.cloudRevision(), 0, "Unfollowing PATH/LUSOR_CLI_BIN must not bump cloudRevision");

    const savedConfig: StoredCloudConfig = { secretToken: "tok_saved_1", baseUrl: null };
    const savedBefore = buildCloudConfigKey({
      saved: savedConfig,
      cloudShellRevision: store.cloudRevision(),
      hasCloudApiKey: true,
      apiBaseUrl: "https://api.lusor.ai",
    });

    store.changed("PATH", "/usr/local/bin:/usr/bin");
    store.changed("LUSOR_CLI_BIN", "/usr/local/bin/lusor");
    const savedAfterLocal = buildCloudConfigKey({
      saved: savedConfig,
      cloudShellRevision: store.cloudRevision(),
      hasCloudApiKey: true,
      apiBaseUrl: "https://api.lusor.ai",
    });
    assert.equal(savedAfterLocal, savedBefore);

    store.changed("LUSOR_API_KEY", "lus_shell_unused_while_saved");
    assert.equal(store.cloudRevision(), 1);
    const savedAfterUnusedShellKey = buildCloudConfigKey({
      saved: savedConfig,
      cloudShellRevision: store.cloudRevision(),
      hasCloudApiKey: true,
      apiBaseUrl: "https://api.lusor.ai",
    });
    assert.equal(savedAfterUnusedShellKey, savedBefore, "Saved vault key binding must ignore unused shell key updates");

    const savedAfterRotation = buildCloudConfigKey({
      saved: { secretToken: "tok_saved_2", baseUrl: null },
      cloudShellRevision: store.cloudRevision(),
      hasCloudApiKey: true,
      apiBaseUrl: "https://api.lusor.ai",
    });
    assert.notEqual(savedAfterRotation, savedBefore, "Changing saved vault token must invalidate binding key");

    const shellBefore = buildCloudConfigKey({
      saved: EMPTY_CLOUD_CONFIG,
      cloudShellRevision: store.cloudRevision(),
      hasCloudApiKey: true,
      apiBaseUrl: "https://api.lusor.ai",
    });
    store.changed("PATH", "/custom/bin:/usr/bin");
    const shellAfterPath = buildCloudConfigKey({
      saved: EMPTY_CLOUD_CONFIG,
      cloudShellRevision: store.cloudRevision(),
      hasCloudApiKey: true,
      apiBaseUrl: "https://api.lusor.ai",
    });
    assert.equal(shellAfterPath, shellBefore, "Changing PATH must preserve shell-key Cloud binding");

    store.changed("LUSOR_API_KEY", "lus_shell_rotated_key");
    assert.equal(store.cloudRevision(), 2);
    const shellAfterKeyRotate = buildCloudConfigKey({
      saved: EMPTY_CLOUD_CONFIG,
      cloudShellRevision: store.cloudRevision(),
      hasCloudApiKey: true,
      apiBaseUrl: "https://api.lusor.ai",
    });
    assert.notEqual(shellAfterKeyRotate, shellBefore, "Changing shell LUSOR_API_KEY must invalidate binding key");

    store.changed("LUSOR_API_URL", "https://staging.lusor.ai");
    assert.equal(store.cloudRevision(), 3);
    const shellAfterUrlChange = buildCloudConfigKey({
      saved: EMPTY_CLOUD_CONFIG,
      cloudShellRevision: store.cloudRevision(),
      hasCloudApiKey: true,
      apiBaseUrl: "https://staging.lusor.ai",
    });
    assert.notEqual(shellAfterUrlChange, shellAfterKeyRotate, "Changing shell LUSOR_API_URL must invalidate binding key");
    assert.equal(shellAfterKeyRotate.includes("lus_shell_rotated_key"), false, "Binding key must never embed raw secrets");
  });
});
