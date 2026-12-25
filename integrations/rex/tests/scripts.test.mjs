import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const REX_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function mkTmpDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function makeNoopPkillEnv(work, extra = {}) {
  const stubBin = path.join(work, "stub-bin");
  fs.mkdirSync(stubBin, { recursive: true });
  fs.writeFileSync(path.join(stubBin, "pkill"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  return {
    ...process.env,
    ...extra,
    PATH: `${stubBin}${path.delimiter}${process.env.PATH ?? ""}`,
  };
}

function writeStubAdb(dir, body = "#!/bin/sh\nprintf 'List of devices attached\\n'\nexit 0\n") {
  fs.mkdirSync(dir, { recursive: true });
  const adbPath = path.join(dir, "adb");
  fs.writeFileSync(adbPath, body, { mode: 0o755 });
  return adbPath;
}

function isolateAdbEnv(work, env = process.env, stubDir = path.join(work, "adb-stub-bin")) {
  writeStubAdb(stubDir);
  const next = {
    ...env,
    PATH: `${stubDir}${path.delimiter}${env.PATH ?? ""}`,
  };
  delete next.ANDROID_HOME;
  delete next.ANDROID_SDK_ROOT;
  return next;
}

function runShellFunction(scriptPath, fnName, setupBash, args = []) {
  const quotedArgs = args.map((a) => `'${a.replaceAll("'", "'\\''")}'`).join(" ");
  const script = fs.readFileSync(scriptPath, "utf8");
  const fnRe = new RegExp(`^${fnName}\\(\\) \\{[\\s\\S]*?^\\}`, "m");
  const match = script.match(fnRe);
  assert.ok(match, `missing ${fnName}() in ${path.basename(scriptPath)}`);
  const body = `set -euo pipefail\n${setupBash}\n${match[0]}\n${fnName} ${quotedArgs}\n`;
  return execFileSync("bash", ["-c", body], { encoding: "utf8" });
}

test("bash -n passes on all Rex shell scripts", () => {
  for (const rel of ["bin/rexphone", "bin/rexphone-pane", "bin/rexphone-plugin", "install.sh", "uninstall.sh"]) {
    const full = path.join(REX_ROOT, rel);
    const res = spawnSync("bash", ["-n", full], { encoding: "utf8" });
    assert.equal(res.status, 0, `${rel}: ${res.stderr}`);
  }
});

test("rexphone-pane rejects missing values on value-taking flags cleanly", () => {
  const pane = path.join(REX_ROOT, "bin/rexphone-pane");
  for (const flag of ["--device", "--wda-url", "--url", "--title", "--reuse", "--focus"]) {
    const res = spawnSync("bash", [pane, flag], {
      encoding: "utf8",
      timeout: 3_000,
      env: { ...process.env, REX_BLOCK: "b-test", REX_SESSION: "s-test" },
    });
    assert.notEqual(res.status, 0, `${flag} should fail`);
    assert.match(res.stderr, new RegExp(`missing value for ${flag}`));
  }
});

test("tag_url in bin/rexphone and bin/rexphone-pane tags app.lusor.ai URLs with all 3 UTM params", () => {
  const bdir = path.join(REX_ROOT, "bridge");
  const expected =
    "https://app.lusor.ai/live/abc?utm_source=rex&utm_medium=integration&utm_campaign=lusor-phones";
  const expectedWithQuery =
    "https://app.lusor.ai/live/abc?x=1&utm_source=rex&utm_medium=integration&utm_campaign=lusor-phones";

  for (const rel of ["bin/rexphone", "bin/rexphone-pane"]) {
    const scriptPath = path.join(REX_ROOT, rel);
    const setup = `bridge_dir() { printf '%s' '${bdir.replaceAll("'", "'\\''")}'; }`;
    assert.equal(runShellFunction(scriptPath, "tag_url", setup, ["https://app.lusor.ai/live/abc"]), expected);
    assert.equal(
      runShellFunction(scriptPath, "tag_url", setup, ["https://app.lusor.ai/live/abc?x=1"]),
      expectedWithQuery,
    );
    assert.equal(
      runShellFunction(scriptPath, "tag_url", setup, ["https://example.com/live/abc"]),
      "https://example.com/live/abc",
    );
  }
});

test("Makefile install and uninstall handle spaces, quotes, and literal $ in APPDIR/PREFIX and reject empty", async (t) => {
  const work = mkTmpDir(t, "rexphone-make-");
  const srcDir = path.join(work, "src");
  fs.mkdirSync(path.join(srcDir, "Sources"), { recursive: true });
  fs.mkdirSync(path.join(srcDir, "bin"), { recursive: true });
  fs.mkdirSync(path.join(srcDir, "lua"), { recursive: true });
  fs.mkdirSync(path.join(srcDir, "bridge"), { recursive: true });
  fs.mkdirSync(path.join(srcDir, "skills/rexphone"), { recursive: true });
  fs.copyFileSync(path.join(REX_ROOT, "Makefile"), path.join(srcDir, "Makefile"));

  for (const rel of [
    "Sources/RexPhone.swift",
    "Info.plist",
    "RexPhone.icns",
    "bin/rexphone",
    "bin/rexphone-pane",
    "bin/rexphone-plugin",
    "lua/rexphone.lua",
    "bridge/phones.mjs",
    "bridge/stream.mjs",
    "bridge/device.mjs",
    "bridge/lusor.mjs",
    "bridge/server.mjs",
    "bridge/terminal-ui.mjs",
    "bridge/plugin.mjs",
    "bridge/viewer.html",
    "skills/rexphone/SKILL.md",
    "skills/rexphone/SKILL.ko.md",
    "README.md",
    "LICENSE",
  ]) {
    fs.writeFileSync(path.join(srcDir, rel), "stub\n");
  }

  const builtApp = path.join(srcDir, "build/RexPhone.app");
  fs.mkdirSync(path.join(builtApp, "Contents/Resources/skills/rexphone"), { recursive: true });
  fs.writeFileSync(path.join(builtApp, "Contents/Resources/rexphone"), "#!/bin/bash\n", { mode: 0o755 });
  fs.writeFileSync(path.join(builtApp, "Contents/Resources/rexphone-plugin"), "#!/bin/bash\n", { mode: 0o755 });
  fs.writeFileSync(path.join(builtApp, "Contents/Resources/skills/rexphone/SKILL.md"), "stub\n");
  fs.writeFileSync(path.join(builtApp, "Contents/Resources/skills/rexphone/SKILL.ko.md"), "stub-ko\n");
  const future = new Date(Date.now() + 10_000);
  fs.utimesSync(builtApp, future, future);

  const trickyAppDir = path.join(work, `a $b "q" 's'`);
  const trickyPrefix = path.join(work, `p $r "t" 'u'`);
  const siblingGuard = path.join(work, "a");
  fs.mkdirSync(siblingGuard, { recursive: true });
  fs.writeFileSync(path.join(siblingGuard, "keep.txt"), "untouched");

  const makeEnv = makeNoopPkillEnv(work);
  const pkillTrap = path.join(work, "stub-bin/pkill");
  fs.writeFileSync(pkillTrap, "#!/bin/sh\necho 'broad pkill must not run' >&2\nexit 99\n", { mode: 0o755 });

  const otherAppDir = path.join(work, "other-apps");
  const targetBin = path.join(trickyAppDir, "RexPhone.app/Contents/MacOS/RexPhone");
  const otherBin = path.join(otherAppDir, "RexPhone.app/Contents/MacOS/RexPhone");
  const psTablePath = path.join(work, "ps-table.txt");
  fs.writeFileSync(
    path.join(work, "stub-bin/ps"),
    `#!/bin/sh\ncat ${JSON.stringify(psTablePath)}\n`,
    { mode: 0o755 },
  );
  const spawnSleep = () => {
    const child = spawn("sleep", ["30"], { stdio: "ignore" });
    t.after(() => { try { child.kill("SIGKILL"); } catch {} });
    return child;
  };
  const isAlive = (pid) => {
    try { process.kill(pid, 0); return true; } catch { return false; }
  };
  const waitGone = (child) =>
    child.exitCode !== null || child.signalCode !== null
      ? Promise.resolve(true)
      : new Promise((resolve) => {
          const timer = setTimeout(() => resolve(false), 2_000);
          child.once("exit", () => { clearTimeout(timer); resolve(true); });
        });
  const matchingProc = spawnSleep();
  const siblingProc = spawnSleep();
  fs.writeFileSync(psTablePath, `  ${matchingProc.pid} ${targetBin}\n  ${siblingProc.pid} ${otherBin}\n`);

  const installCli = spawnSync(
    "make",
    ["-C", srcDir, `APPDIR=${trickyAppDir}`, `PREFIX=${trickyPrefix}`, "install"],
    { encoding: "utf8", env: makeEnv },
  );
  assert.equal(installCli.status, 0, installCli.stderr);
  assert.equal(await waitGone(matchingProc), true, "install must stop the matching APPDIR RexPhone process");
  assert.equal(isAlive(siblingProc.pid), true, "install at custom APPDIR must not stop another RexPhone process");
  assert.ok(fs.existsSync(path.join(trickyAppDir, "RexPhone.app/Contents/Resources/rexphone")));
  assert.ok(fs.existsSync(path.join(trickyAppDir, "RexPhone.app/Contents/Resources/skills/rexphone/SKILL.md")));
  assert.equal(
    fs.readlinkSync(path.join(trickyPrefix, "bin/rexphone")),
    path.join(trickyAppDir, "RexPhone.app/Contents/Resources/rexphone"),
  );
  assert.equal(fs.readFileSync(path.join(siblingGuard, "keep.txt"), "utf8"), "untouched");

  const matchingProc2 = spawnSleep();
  fs.writeFileSync(psTablePath, `  ${matchingProc2.pid} ${targetBin}\n  ${siblingProc.pid} ${otherBin}\n`);
  const uninstallCli = spawnSync(
    "make",
    ["-C", srcDir, `APPDIR=${trickyAppDir}`, `PREFIX=${trickyPrefix}`, "uninstall"],
    { encoding: "utf8", env: makeEnv },
  );
  assert.equal(uninstallCli.status, 0, uninstallCli.stderr);
  assert.equal(await waitGone(matchingProc2), true, "uninstall must stop the matching APPDIR RexPhone process");
  assert.equal(isAlive(siblingProc.pid), true, "uninstall at custom APPDIR must not stop another RexPhone process");
  fs.writeFileSync(psTablePath, "");
  assert.equal(fs.existsSync(path.join(trickyAppDir, "RexPhone.app")), false);
  assert.equal(fs.existsSync(path.join(trickyPrefix, "bin/rexphone")), false);
  assert.equal(fs.readFileSync(path.join(siblingGuard, "keep.txt"), "utf8"), "untouched");

  const installEnv = spawnSync("make", ["-C", srcDir, "install"], {
    encoding: "utf8",
    env: makeNoopPkillEnv(work, { APPDIR: trickyAppDir, PREFIX: trickyPrefix }),
  });
  assert.equal(installEnv.status, 0, installEnv.stderr);
  assert.ok(fs.existsSync(path.join(trickyAppDir, "RexPhone.app/Contents/Resources/rexphone")));

  const emptyAppDir = spawnSync("make", ["-C", srcDir, "APPDIR=", `PREFIX=${trickyPrefix}`, "install"], {
    encoding: "utf8",
    env: makeEnv,
  });
  assert.notEqual(emptyAppDir.status, 0);
  assert.match(emptyAppDir.stderr, /APPDIR must not be empty/);

  const emptyPrefix = spawnSync("make", ["-C", srcDir, `APPDIR=${trickyAppDir}`, "PREFIX=", "uninstall"], {
    encoding: "utf8",
    env: makeEnv,
  });
  assert.notEqual(emptyPrefix.status, 0);
  assert.match(emptyPrefix.stderr, /PREFIX must not be empty/);
});

test("install.sh escapes Lua APPDIR strings safely and preserves exact @APPDIR@ sentinel", (t) => {
  const work = mkTmpDir(t, "rexphone-lua-");
  const installScript = fs.readFileSync(path.join(REX_ROOT, "install.sh"), "utf8");
  const match = installScript.match(/mkdir -p "\$config_dir\/rexphone"\nnode -e '([\s\S]*?)' -- "\$here\/lua\/rexphone\.lua"/);
  assert.ok(match, "missing Lua substitution node snippet in install.sh");
  const snippet = match[1];
  const srcLua = path.join(REX_ROOT, "lua/rexphone.lua");

  const atDir = "@custom/apps";
  const dstAt = path.join(work, "at-init.lua");
  execFileSync("node", ["-e", snippet, "--", srcLua, dstAt, atDir]);
  const renderedAt = fs.readFileSync(dstAt, "utf8");
  assert.ok(renderedAt.includes('local APPDIR = "@custom/apps"'));
  assert.ok(renderedAt.includes('if APPDIR == "@APPDIR@" then'));

  const specialDir = `/tmp/dir "quoted" \\slash $&dollar\tname`;
  const dstSpecial = path.join(work, "special-init.lua");
  execFileSync("node", ["-e", snippet, "--", srcLua, dstSpecial, specialDir]);
  const renderedSpecial = fs.readFileSync(dstSpecial, "utf8");
  assert.ok(renderedSpecial.includes('local APPDIR = "/tmp/dir \\"quoted\\" \\\\slash $&dollar\\tname"'));
  assert.ok(renderedSpecial.includes('if APPDIR == "@APPDIR@" then'));
});

test("uninstall.sh leaves multiline require(\"rexphone\").setup{...} intact and removes default one-liner", (t) => {
  const work = mkTmpDir(t, "rexphone-uninstall-");
  const appDir = path.join(work, "apps");
  const prefix = path.join(work, "local");
  const homeDir = path.join(work, "home");
  const rexDir = path.join(work, "rex-config");
  fs.mkdirSync(appDir, { recursive: true });
  fs.mkdirSync(path.join(prefix, "bin"), { recursive: true });
  fs.mkdirSync(homeDir, { recursive: true });
  fs.mkdirSync(rexDir, { recursive: true });

  const configFile = path.join(rexDir, "init.lua");
  const multiline = [
    "local existing = true",
    'require("rexphone").setup{',
    '  key = "shift+cmd+p",',
    '  split = "left",',
    "}",
    "",
  ].join("\n");
  fs.writeFileSync(configFile, multiline);

  const env = makeNoopPkillEnv(work, {
    APPDIR: appDir,
    PREFIX: prefix,
    SKILLDIR: path.join(work, "skills"),
    REXPHONE_HOME: homeDir,
    REX_CONFIG: configFile,
    REX_BIN: "/nonexistent/rex",
  });

  const resMulti = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], { encoding: "utf8", env });
  assert.equal(resMulti.status, 0, resMulti.stderr);
  assert.equal(fs.readFileSync(configFile, "utf8"), multiline);
  assert.match(resMulti.stdout, /Left customized rexphone config/);

  const singleLine = [
    "local existing = true",
    'require("rexphone").setup{}',
    "",
  ].join("\n");
  fs.writeFileSync(configFile, singleLine);

  const resSingle = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], { encoding: "utf8", env });
  assert.equal(resSingle.status, 0, resSingle.stderr);
  assert.equal(fs.readFileSync(configFile, "utf8"), "local existing = true\n");
});

test("uninstall.sh succeeds when RexPhone.app is stopped and rexphone ls fails", (t) => {
  const work = mkTmpDir(t, "rexphone-uninstall-stopped-");
  const appDir = path.join(work, "apps");
  const prefix = path.join(work, "local");
  const homeDir = path.join(work, "home");
  const rexDir = path.join(work, "rex-config");
  const appRes = path.join(appDir, "RexPhone.app/Contents/Resources");
  fs.mkdirSync(appRes, { recursive: true });
  fs.mkdirSync(path.join(prefix, "bin"), { recursive: true });
  fs.mkdirSync(homeDir, { recursive: true });
  fs.mkdirSync(path.join(rexDir, "rexphone"), { recursive: true });

  const appCli = path.join(appRes, "rexphone");
  fs.writeFileSync(appCli, "#!/bin/bash\necho 'RexPhone is not running' >&2\nexit 1\n", { mode: 0o755 });
  const stubCli = path.join(prefix, "bin/rexphone");
  fs.symlinkSync(appCli, stubCli);
  const stubRex = path.join(work, "rex-stub");
  fs.writeFileSync(stubRex, "#!/bin/bash\nexit 0\n", { mode: 0o755 });

  const configFile = path.join(rexDir, "init.lua");
  fs.writeFileSync(configFile, 'local keep = 1\nrequire("rexphone").setup{}\n');

  const env = makeNoopPkillEnv(work, {
    APPDIR: appDir,
    PREFIX: prefix,
    SKILLDIR: path.join(work, "skills"),
    REXPHONE_HOME: homeDir,
    REX_CONFIG: configFile,
    REX_BIN: stubRex,
  });

  const res = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], { encoding: "utf8", env });
  assert.equal(res.status, 0, res.stderr);
  assert.equal(fs.existsSync(path.join(appDir, "RexPhone.app")), false);
  assert.equal(fs.existsSync(stubCli), false);
  assert.equal(fs.existsSync(path.join(rexDir, "rexphone")), false);
  assert.equal(fs.readFileSync(configFile, "utf8"), "local keep = 1\n");
});

test("install.sh, uninstall.sh, and Makefile resolve relative APPDIR/PREFIX paths to absolute paths", (t) => {
  const work = mkTmpDir(t, "rexphone-rel-");
  const realWork = fs.realpathSync(work);

  for (const rel of ["install.sh", "uninstall.sh"]) {
    const scriptPath = path.join(REX_ROOT, rel);
    const out = execFileSync(
      "bash",
      [
        "-c",
        `set -euo pipefail; cd "${work}"; ${fs.readFileSync(scriptPath, "utf8").match(/^resolve_abs\(\) \{[\s\S]*?^\}/m)[0]}; resolve_abs "$1"`,
        "--",
        '@rel $dir "q"',
      ],
      { encoding: "utf8" },
    );
    assert.equal(out, path.join(realWork, '@rel $dir "q"'));
  }

  const srcDir = path.join(work, "src");
  fs.mkdirSync(path.join(srcDir, "Sources"), { recursive: true });
  fs.mkdirSync(path.join(srcDir, "bin"), { recursive: true });
  fs.mkdirSync(path.join(srcDir, "lua"), { recursive: true });
  fs.mkdirSync(path.join(srcDir, "bridge"), { recursive: true });
  fs.mkdirSync(path.join(srcDir, "skills/rexphone"), { recursive: true });
  fs.copyFileSync(path.join(REX_ROOT, "Makefile"), path.join(srcDir, "Makefile"));
  for (const rel of [
    "Sources/RexPhone.swift",
    "Info.plist",
    "RexPhone.icns",
    "bin/rexphone",
    "bin/rexphone-pane",
    "bin/rexphone-plugin",
    "lua/rexphone.lua",
    "bridge/phones.mjs",
    "bridge/stream.mjs",
    "bridge/device.mjs",
    "bridge/lusor.mjs",
    "bridge/server.mjs",
    "bridge/terminal-ui.mjs",
    "bridge/plugin.mjs",
    "bridge/viewer.html",
    "skills/rexphone/SKILL.md",
    "skills/rexphone/SKILL.ko.md",
    "README.md",
    "LICENSE",
  ]) {
    fs.writeFileSync(path.join(srcDir, rel), "stub\n");
  }
  const builtApp = path.join(srcDir, "build/RexPhone.app");
  fs.mkdirSync(path.join(builtApp, "Contents/Resources/skills/rexphone"), { recursive: true });
  fs.writeFileSync(path.join(builtApp, "Contents/Resources/rexphone"), "#!/bin/bash\necho ok\n", { mode: 0o755 });
  fs.writeFileSync(path.join(builtApp, "Contents/Resources/rexphone-plugin"), "#!/bin/bash\n", { mode: 0o755 });
  fs.writeFileSync(path.join(builtApp, "Contents/Resources/skills/rexphone/SKILL.md"), "stub\n");
  fs.writeFileSync(path.join(builtApp, "Contents/Resources/skills/rexphone/SKILL.ko.md"), "stub-ko\n");
  const future = new Date(Date.now() + 10_000);
  fs.utimesSync(builtApp, future, future);

  const relApp = "./@rel $apps";
  const relPrefix = "./rel $prefix";
  const makeEnv = makeNoopPkillEnv(work);
  const installRes = spawnSync("make", ["-C", srcDir, `APPDIR=${relApp}`, `PREFIX=${relPrefix}`, "install"], {
    encoding: "utf8",
    env: makeEnv,
  });
  assert.equal(installRes.status, 0, installRes.stderr);

  const expectedAbsApp = path.join(fs.realpathSync(srcDir), "@rel $apps", "RexPhone.app", "Contents/Resources/rexphone");
  const symlinkPath = path.join(srcDir, "rel $prefix", "bin/rexphone");
  const linkTarget = fs.readlinkSync(symlinkPath);
  assert.equal(path.isAbsolute(linkTarget), true);
  assert.equal(linkTarget, expectedAbsApp);

  const runFromElsewhere = spawnSync(symlinkPath, [], { cwd: os.tmpdir(), encoding: "utf8" });
  assert.equal(runFromElsewhere.status, 0, runFromElsewhere.stderr);
  assert.equal(runFromElsewhere.stdout.trim(), "ok");

  const uninstallRes = spawnSync("make", ["-C", srcDir, `APPDIR=${relApp}`, `PREFIX=${relPrefix}`, "uninstall"], {
    encoding: "utf8",
    env: makeEnv,
  });
  assert.equal(uninstallRes.status, 0, uninstallRes.stderr);
  assert.equal(fs.existsSync(path.join(srcDir, "@rel $apps", "RexPhone.app")), false);
  assert.equal(fs.existsSync(symlinkPath), false);
});

test("lua/rexphone.lua routes all palette actions through rexphone open with reuse support", () => {
  const lua = fs.readFileSync(path.join(REX_ROOT, "lua/rexphone.lua"), "utf8");
  assert.doesNotMatch(lua, /rex\.session\.new_split/);
  assert.doesNotMatch(lua, /rex\.session\.new_window/);
  assert.match(lua, /local function open_via_cli/);
  assert.match(lua, /--reuse=/);
  assert.equal((lua.match(/return open_via_cli\(/g) ?? []).length, 3);
  assert.match(lua, /local defaults = \{[\s\S]*?\bkey = false,/);
  assert.match(lua, /if opts\.key then\s+rex\.bind\(opts\.key, "rexphone_pick"\)\s+end/);
  assert.doesNotMatch(lua, /shift\+cmd\+p/i);
});

test("bin/rexphone-pane exits cleanly without calling /panes/close on 410 tombstone or reused blockId", async (t) => {
  const work = mkTmpDir(t, "rexphone-pane-exit-");
  const homeDir = path.join(work, "home");
  fs.mkdirSync(homeDir, { recursive: true });
  fs.writeFileSync(path.join(homeDir, "token"), "a".repeat(64), { mode: 0o600 });

  let mode = "reused";
  let closeCalls = 0;
  let postPanesCalls = 0;
  let registered = false;

  const mockApp = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};

    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.method === "GET" && req.url === "/panes") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ panes: registered ? [{ blockId: "block-live" }] : [] }));
      return;
    }
    if (req.method === "POST" && req.url === "/panes") {
      postPanesCalls++;
      if (mode === "reused") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ blockId: "block-existing", reused: true }));
        return;
      }
      if (postPanesCalls === 1) {
        registered = true;
        setTimeout(() => {
          registered = false;
        }, 100);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ blockId: body.blockId }));
        return;
      }
      res.writeHead(410, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ closed: true, blockId: body.blockId, error: "pane was closed" }));
      return;
    }
    if (req.method === "POST" && req.url === "/panes/close") {
      closeCalls++;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ closed: body.blockId }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => mockApp.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => mockApp.close(resolve)));

  const port = String(mockApp.address().port);
  const paneBin = path.join(REX_ROOT, "bin/rexphone-pane");
  const runPane = (blockId) =>
    new Promise((resolve, reject) => {
      const child = spawn("bash", [paneBin, "--url", "https://example.com/view", "--reuse", "slot-1"], {
        env: {
          ...process.env,
          REXPHONE_HOME: homeDir,
          REXPHONE_PORT: port,
          REX_BLOCK: blockId,
          REX_SESSION: "sess-test",
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new Error(`rexphone-pane (${blockId}) did not exit in time`));
      }, 8_000);
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve(code);
      });
    });

  const reusedCode = await runPane("block-second");
  assert.equal(reusedCode, 0);
  assert.equal(closeCalls, 0);

  mode = "tombstone";
  postPanesCalls = 0;
  closeCalls = 0;
  const tombstoneCode = await runPane("block-live");
  assert.equal(tombstoneCode, 0);
  assert.equal(postPanesCalls, 2);
  assert.equal(closeCalls, 0);
});

test("bin/rexphone open --url --reuse resolves to winning blockId on concurrent reuse race", async (t) => {
  const work = mkTmpDir(t, "rexphone-open-race-");
  const homeDir = path.join(work, "home");
  fs.mkdirSync(homeDir, { recursive: true });
  fs.writeFileSync(path.join(homeDir, "token"), "b".repeat(64), { mode: 0o600 });

  const stubRex = path.join(work, "rex");
  fs.writeFileSync(
    stubRex,
    `#!/bin/bash\nprintf '{"block_ids":["block-loser"]}\\n'\n`,
    { mode: 0o755 },
  );

  const taggedUrl =
    "https://app.lusor.ai/live/race?utm_source=rex&utm_medium=integration&utm_campaign=lusor-phones";
  let getPanesCalls = 0;

  const mockApp = http.createServer((req, res) => {
    if (req.method === "GET" && req.url === "/panes") {
      getPanesCalls++;
      res.writeHead(200, { "Content-Type": "application/json" });
      if (getPanesCalls === 1) {
        res.end(JSON.stringify({ panes: [] }));
        return;
      }
      res.end(JSON.stringify({
        panes: [
          {
            blockId: "block-winner",
            reuseKey: "k",
            url: taggedUrl,
            hasControl: false,
            visible: true,
          },
        ],
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => mockApp.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => mockApp.close(resolve)));

  const cli = path.join(REX_ROOT, "bin/rexphone");
  const env = {
    ...process.env,
    REXPHONE_HOME: homeDir,
    REXPHONE_PORT: String(mockApp.address().port),
    REX_BIN_DIR: "",
    REX_BIN: stubRex,
    REX_BLOCK: "block-anchor",
    REX_SESSION: "sess-race",
  };

  const runCli = (args) =>
    new Promise((resolve, reject) => {
      const child = spawn("bash", [cli, ...args], { env, stdio: ["ignore", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (d) => { stdout += d; });
      child.stderr.on("data", (d) => { stderr += d; });
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new Error(`rexphone open timed out: ${stderr}`));
      }, 5_000);
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({ status: code, stdout, stderr });
      });
    });

  const plainRes = await runCli(["open", "--url", "https://app.lusor.ai/live/race", "--reuse=k", "--focus=false"]);
  assert.equal(plainRes.status, 0, plainRes.stderr);
  assert.equal(plainRes.stdout.trim(), "block-winner");

  getPanesCalls = 0;
  const jsonRes = await runCli(["open", "--url", "https://app.lusor.ai/live/race", "--reuse=k", "--focus=false", "--json"]);
  assert.equal(jsonRes.status, 0, jsonRes.stderr);
  const parsed = JSON.parse(jsonRes.stdout);
  assert.equal(parsed.blockId, "block-winner");
  assert.equal(parsed.reuseKey, "k");
});

test("bin/rexphone augments minimal GUI PATH without overriding explicit caller PATH", (t) => {
  const work = mkTmpDir(t, "rexphone-path-");
  const fakeHome = path.join(work, "home");
  const localBin = path.join(fakeHome, ".local/bin");
  const customBin = path.join(work, "custom-bin");
  const pathLog = path.join(work, "child-path.txt");
  fs.mkdirSync(localBin, { recursive: true });
  fs.mkdirSync(customBin, { recursive: true });

  const jqPath = execFileSync("bash", ["-c", "command -v jq"], { encoding: "utf8" }).trim();
  const q = (s) => `'${s.replaceAll("'", "'\\''")}'`;
  fs.writeFileSync(path.join(localBin, "node"), `#!/bin/sh\nexec ${q(process.execPath)} "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(localBin, "jq"), `#!/bin/sh\nexec ${q(jqPath)} "$@"\n`, { mode: 0o755 });
  writeStubAdb(localBin);

  const cli = path.join(REX_ROOT, "bin/rexphone");
  const minimalRes = spawnSync("/bin/bash", [cli, "devices", "--json", "--local-only"], {
    encoding: "utf8",
    timeout: 10_000,
    env: {
      HOME: fakeHome,
      PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
      REXPHONE_HOME: path.join(fakeHome, ".rexphone"),
    },
  });
  assert.equal(minimalRes.status, 0, minimalRes.stderr);
  const minimalParsed = JSON.parse(minimalRes.stdout);
  assert.ok(Array.isArray(minimalParsed.phones));

  fs.writeFileSync(
    path.join(customBin, "node"),
    `#!/bin/sh\nprintf '%s' "$PATH" > ${q(pathLog)}\nprintf '{"phones":[],"cloud":{"status":"disabled"},"urls":{"phones":""}}\\n'\n`,
    { mode: 0o755 },
  );
  fs.writeFileSync(path.join(customBin, "jq"), `#!/bin/sh\nexec ${q(jqPath)} "$@"\n`, { mode: 0o755 });

  const customRes = spawnSync("/bin/bash", [cli, "devices", "--json", "--local-only"], {
    encoding: "utf8",
    timeout: 10_000,
    env: {
      HOME: fakeHome,
      PATH: `${customBin}:/usr/bin:/bin`,
      REXPHONE_HOME: path.join(fakeHome, ".rexphone"),
    },
  });
  assert.equal(customRes.status, 0, customRes.stderr);
  const childPath = fs.readFileSync(pathLog, "utf8").split(":");
  assert.equal(childPath[0], customBin);
  for (const expectedDir of [
    "/opt/homebrew/bin",
    "/usr/local/bin",
    path.join(fakeHome, ".local/bin"),
    path.join(fakeHome, ".volta/bin"),
    path.join(fakeHome, ".asdf/shims"),
    path.join(fakeHome, ".local/share/mise/shims"),
  ]) {
    assert.ok(childPath.includes(expectedDir), `expected ${expectedDir} in exported PATH`);
  }

  const optOutRes = spawnSync("/bin/bash", [cli, "devices", "--json", "--local-only"], {
    encoding: "utf8",
    timeout: 10_000,
    env: {
      HOME: fakeHome,
      PATH: `${customBin}:/usr/bin:/bin`,
      REXPHONE_HOME: path.join(fakeHome, ".rexphone"),
      REXPHONE_NO_PATH_AUGMENT: "1",
    },
  });
  assert.equal(optOutRes.status, 0, optOutRes.stderr);
  assert.equal(fs.readFileSync(pathLog, "utf8"), `${customBin}:/usr/bin:/bin`);
});

test("lua/rexphone.lua surfaces list_devices errors instead of masking them as empty", () => {
  const lua = fs.readFileSync(path.join(REX_ROOT, "lua/rexphone.lua"), "utf8");
  assert.match(lua, /local data, err = list_devices\(\)/);
  assert.match(lua, /id = "__error__"/);
  assert.match(lua, /title = "Could not list phones"/);
  assert.match(lua, /detail = "Run rexphone doctor"/);
  assert.match(lua, /choice == "__error__"/);
  assert.match(lua, /allow_other = true/);
});

test("skills/rexphone/SKILL.md has valid frontmatter, required flags, UTM tags, and no USB-only claim", () => {
  const skillPath = path.join(REX_ROOT, "skills/rexphone/SKILL.md");
  const text = fs.readFileSync(skillPath, "utf8");
  const fmMatch = text.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(fmMatch, "missing YAML frontmatter in skills/rexphone/SKILL.md");
  const fm = fmMatch[1];
  assert.match(fm, /^name:\s*rexphone\s*$/m);
  const descMatch = fm.match(/^description:\s*(.+)$/m);
  assert.ok(descMatch && descMatch[1].trim().length >= 30, "frontmatter description must be non-empty");

  for (const token of [
    "--focus=false",
    "--reuse",
    "--local-only",
    "--url",
    "REX_BLOCK",
    "--device",
    "--wda-url",
    "--split=",
    "--tab",
    "--ratio",
    "--title",
    "--json",
    "-b",
    "rexphone devices",
    "rexphone open",
    "rexphone ls",
    "rexphone focus",
    "rexphone screenshot",
    "rexphone close",
    "rexphone doctor",
  ]) {
    assert.ok(text.includes(token), `expected ${token} in skills/rexphone/SKILL.md`);
  }

  const appLinks = text.match(/https:\/\/app\.lusor\.ai\/[^\s)"'>]+/g) ?? [];
  assert.ok(appLinks.length > 0, "expected at least one app.lusor.ai link");
  for (const raw of appLinks) {
    const parsed = new URL(raw);
    assert.equal(parsed.searchParams.get("utm_source"), "rex", `missing utm_source on ${raw}`);
    assert.equal(parsed.searchParams.get("utm_medium"), "integration", `missing utm_medium on ${raw}`);
    assert.equal(parsed.searchParams.get("utm_campaign"), "lusor-phones", `missing utm_campaign on ${raw}`);
  }

  assert.doesNotMatch(text, /\busb[- ]only\b/i);
});

test("install.sh and uninstall.sh manage SKILLDIR/rexphone symlink safely without clobbering user files", (t) => {
  const work = mkTmpDir(t, "rexphone-skill-install-");
  const realWork = fs.realpathSync(work);
  const stubBin = path.join(work, "stub-bin");
  fs.mkdirSync(stubBin, { recursive: true });

  fs.writeFileSync(path.join(stubBin, "uname"), "#!/bin/sh\necho Darwin\n", { mode: 0o755 });
  fs.writeFileSync(path.join(stubBin, "sw_vers"), "#!/bin/sh\necho 15.0\n", { mode: 0o755 });
  fs.writeFileSync(path.join(stubBin, "xcode-select"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  fs.writeFileSync(path.join(stubBin, "xcrun"), "#!/bin/sh\necho /usr/bin/swiftc\n", { mode: 0o755 });
  fs.writeFileSync(path.join(stubBin, "pkill"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  fs.writeFileSync(
    path.join(stubBin, "rex"),
    `#!/bin/sh
case "$1" in
  version) echo "rex 1.0.2" ;;
  *) exit 0 ;;
esac
`,
    { mode: 0o755 },
  );
  fs.writeFileSync(
    path.join(stubBin, "make"),
    `#!/bin/sh
set -eu
action=""
for arg in "$@"; do
  case "$arg" in install|uninstall) action="$arg" ;; esac
done
if [ "$action" = "install" ]; then
  mkdir -p -- "$APPDIR/RexPhone.app/Contents/Resources/skills/rexphone" "$PREFIX/bin"
  printf 'name: rexphone\\n' > "$APPDIR/RexPhone.app/Contents/Resources/skills/rexphone/SKILL.md"
  printf '#!/bin/sh\\nexit 0\\n' > "$APPDIR/RexPhone.app/Contents/Resources/rexphone"
  chmod +x "$APPDIR/RexPhone.app/Contents/Resources/rexphone"
  ln -sfn -- "$APPDIR/RexPhone.app/Contents/Resources/rexphone" "$PREFIX/bin/rexphone"
elif [ "$action" = "uninstall" ]; then
  rm -rf -- "$APPDIR/RexPhone.app" "$PREFIX/bin/rexphone"
fi
`,
    { mode: 0o755 },
  );

  const appDir = path.join(realWork, "apps");
  const prefix = path.join(realWork, "local");
  const homeDir = path.join(realWork, "rexphone-home");
  const configFile = path.join(realWork, "rex-config/init.lua");
  const relSkillDir = "./rel-skills";
  const absSkillDir = path.join(realWork, "rel-skills");
  const skillLink = path.join(absSkillDir, "rexphone");
  const expectedTarget = path.join(realWork, "apps/RexPhone.app/Contents/Resources/skills/rexphone");

  const baseEnv = {
    ...process.env,
    PATH: `${stubBin}${path.delimiter}${process.env.PATH ?? ""}`,
    APPDIR: appDir,
    PREFIX: prefix,
    SKILLDIR: relSkillDir,
    REXPHONE_HOME: homeDir,
    REX_CONFIG: configFile,
    REX_BIN: path.join(stubBin, "rex"),
  };

  const installRes = spawnSync("bash", [path.join(REX_ROOT, "install.sh")], {
    cwd: work,
    encoding: "utf8",
    env: baseEnv,
  });
  assert.equal(installRes.status, 0, installRes.stderr);
  assert.equal(fs.lstatSync(skillLink).isSymbolicLink(), true);
  assert.equal(fs.readlinkSync(skillLink), expectedTarget);
  assert.ok(fs.existsSync(path.join(skillLink, "SKILL.md")));
  assert.match(installRes.stdout, /Installed agent skill at /);

  const staleTarget = path.join(realWork, "stale-skill");
  fs.mkdirSync(staleTarget, { recursive: true });
  fs.unlinkSync(skillLink);
  fs.symlinkSync(staleTarget, skillLink);
  const reinstallRes = spawnSync("bash", [path.join(REX_ROOT, "install.sh")], {
    cwd: work,
    encoding: "utf8",
    env: baseEnv,
  });
  assert.equal(reinstallRes.status, 0, reinstallRes.stderr);
  assert.equal(fs.lstatSync(skillLink).isSymbolicLink(), true);
  assert.equal(fs.readlinkSync(skillLink), expectedTarget);

  const uninstallRes = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    cwd: work,
    encoding: "utf8",
    env: baseEnv,
  });
  assert.equal(uninstallRes.status, 0, uninstallRes.stderr);
  assert.equal(fs.existsSync(skillLink), false);
  assert.throws(() => fs.lstatSync(skillLink));

  const unrelatedTarget = path.join(work, "other-skill");
  fs.mkdirSync(unrelatedTarget, { recursive: true });
  fs.symlinkSync(unrelatedTarget, skillLink);
  const uninstallUnrelated = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    cwd: work,
    encoding: "utf8",
    env: baseEnv,
  });
  assert.equal(uninstallUnrelated.status, 0, uninstallUnrelated.stderr);
  assert.equal(fs.lstatSync(skillLink).isSymbolicLink(), true);
  assert.equal(fs.readlinkSync(skillLink), unrelatedTarget);
  fs.unlinkSync(skillLink);

  const otherInstallSkill = path.join(realWork, "other-install/RexPhone.app/Contents/Resources/skills/rexphone");
  fs.mkdirSync(otherInstallSkill, { recursive: true });
  fs.symlinkSync(otherInstallSkill, skillLink);
  const uninstallOtherInstallSkill = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    cwd: work,
    encoding: "utf8",
    env: baseEnv,
  });
  assert.equal(uninstallOtherInstallSkill.status, 0, uninstallOtherInstallSkill.stderr);
  assert.equal(fs.readlinkSync(skillLink), otherInstallSkill);
  fs.unlinkSync(skillLink);

  fs.mkdirSync(skillLink, { recursive: true });
  const sentinel = path.join(skillLink, "custom.txt");
  fs.writeFileSync(sentinel, "keep-me\n");

  const installRealDir = spawnSync("bash", [path.join(REX_ROOT, "install.sh")], {
    cwd: work,
    encoding: "utf8",
    env: baseEnv,
  });
  assert.equal(installRealDir.status, 0, installRealDir.stderr);
  assert.match(installRealDir.stderr, /already exists and is not a symlink/);
  assert.doesNotMatch(installRealDir.stdout, /Installed agent skill at /);
  assert.equal(fs.lstatSync(skillLink).isDirectory(), true);
  assert.equal(fs.readFileSync(sentinel, "utf8"), "keep-me\n");

  const uninstallRealDir = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    cwd: work,
    encoding: "utf8",
    env: baseEnv,
  });
  assert.equal(uninstallRealDir.status, 0, uninstallRealDir.stderr);
  assert.equal(fs.lstatSync(skillLink).isDirectory(), true);
  assert.equal(fs.readFileSync(sentinel, "utf8"), "keep-me\n");

  fs.writeFileSync(
    path.join(stubBin, "make"),
    `#!/bin/sh
set -eu
action=""
for arg in "$@"; do
  case "$arg" in install|uninstall) action="$arg" ;; esac
done
if [ "$action" = "install" ]; then
  mkdir -p -- "$APPDIR/RexPhone.app/Contents/Resources/skills/rexphone" "$PREFIX/bin"
  printf 'name: rexphone\\n' > "$APPDIR/RexPhone.app/Contents/Resources/skills/rexphone/SKILL.md"
  printf '#!/bin/sh\\necho "RexPhone is not running" >&2\\nexit 1\\n' > "$APPDIR/RexPhone.app/Contents/Resources/rexphone"
  chmod +x "$APPDIR/RexPhone.app/Contents/Resources/rexphone"
  ln -sfn -- "$APPDIR/RexPhone.app/Contents/Resources/rexphone" "$PREFIX/bin/rexphone"
elif [ "$action" = "uninstall" ]; then
  rm -rf -- "$APPDIR/RexPhone.app" "$PREFIX/bin/rexphone"
fi
`,
    { mode: 0o755 },
  );

  const dirA = path.join(realWork, "dir-a");
  const dirB = path.join(realWork, "dir-b");
  const fakeHome = path.join(realWork, "fake-home");
  const crossHome = path.join(realWork, "cross-home");
  const crossCfg = path.join(realWork, "cross-rex/init.lua");
  fs.mkdirSync(dirA, { recursive: true });
  fs.mkdirSync(dirB, { recursive: true });
  fs.mkdirSync(fakeHome, { recursive: true });

  const relApp = './@rel $apps "q"';
  const relPref = './rel $pref "t"';
  const relSkill = './rel $skills "s"';
  const relEnv = {
    ...process.env,
    HOME: fakeHome,
    PATH: `${stubBin}${path.delimiter}${process.env.PATH ?? ""}`,
    APPDIR: relApp,
    PREFIX: relPref,
    SKILLDIR: relSkill,
    REXPHONE_HOME: crossHome,
    REX_CONFIG: crossCfg,
    REX_BIN: path.join(stubBin, "rex"),
  };

  const bKeepApp = path.join(dirB, relApp, "keep.txt");
  const bKeepBin = path.join(dirB, relPref, "bin/other");
  const bKeepSkill = path.join(dirB, relSkill, "other.txt");
  fs.mkdirSync(path.dirname(bKeepApp), { recursive: true });
  fs.mkdirSync(path.dirname(bKeepBin), { recursive: true });
  fs.mkdirSync(path.dirname(bKeepSkill), { recursive: true });
  fs.writeFileSync(bKeepApp, "keep-app\n");
  fs.writeFileSync(bKeepBin, "keep-bin\n");
  fs.writeFileSync(bKeepSkill, "keep-skill\n");

  const instA = spawnSync("bash", [path.join(REX_ROOT, "install.sh")], { cwd: dirA, encoding: "utf8", env: relEnv });
  assert.equal(instA.status, 0, instA.stderr);
  assert.ok(fs.existsSync(path.join(dirA, relApp, "RexPhone.app")));
  assert.equal(fs.lstatSync(path.join(dirA, relPref, "bin/rexphone")).isSymbolicLink(), true);
  assert.equal(fs.lstatSync(path.join(dirA, relSkill, "rexphone")).isSymbolicLink(), true);

  const bDecoyApp = path.join(dirB, relApp, "RexPhone.app");
  fs.mkdirSync(bDecoyApp, { recursive: true });
  fs.writeFileSync(path.join(bDecoyApp, "unrelated.txt"), "stay\n");
  const ambigRes = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], { cwd: dirB, encoding: "utf8", env: relEnv });
  assert.notEqual(ambigRes.status, 0);
  assert.match(ambigRes.stderr, /ambiguous/i);
  assert.ok(fs.existsSync(path.join(dirA, relApp, "RexPhone.app")));
  assert.equal(fs.readFileSync(path.join(bDecoyApp, "unrelated.txt"), "utf8"), "stay\n");
  fs.rmSync(bDecoyApp, { recursive: true, force: true });

  const manifestPath = path.join(crossHome, "install.json");
  fs.chmodSync(manifestPath, 0o666);
  const untrustedRes = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], { cwd: dirB, encoding: "utf8", env: relEnv });
  assert.notEqual(untrustedRes.status, 0);
  assert.match(untrustedRes.stderr, /untrusted/i);
  assert.ok(fs.existsSync(path.join(dirA, relApp, "RexPhone.app")));
  fs.chmodSync(manifestPath, 0o600);

  const uninstB = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], { cwd: dirB, encoding: "utf8", env: relEnv });
  assert.equal(uninstB.status, 0, uninstB.stderr);
  assert.equal(fs.existsSync(path.join(dirA, relApp, "RexPhone.app")), false);
  assert.equal(fs.existsSync(path.join(dirA, relPref, "bin/rexphone")), false);
  assert.throws(() => fs.lstatSync(path.join(dirA, relSkill, "rexphone")));
  assert.equal(fs.existsSync(manifestPath), false);
  assert.equal(fs.readFileSync(bKeepApp, "utf8"), "keep-app\n");
  assert.equal(fs.readFileSync(bKeepBin, "utf8"), "keep-bin\n");
  assert.equal(fs.readFileSync(bKeepSkill, "utf8"), "keep-skill\n");

  assert.equal(spawnSync("bash", [path.join(REX_ROOT, "install.sh")], { cwd: dirA, encoding: "utf8", env: relEnv }).status, 0);
  const unsetEnv = { ...relEnv };
  delete unsetEnv.APPDIR;
  delete unsetEnv.PREFIX;
  delete unsetEnv.SKILLDIR;
  const uninstUnset = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], { cwd: dirB, encoding: "utf8", env: unsetEnv });
  assert.equal(uninstUnset.status, 0, uninstUnset.stderr);
  assert.equal(fs.existsSync(path.join(dirA, relApp, "RexPhone.app")), false);
  assert.equal(fs.existsSync(path.join(dirA, relPref, "bin/rexphone")), false);
  assert.throws(() => fs.lstatSync(path.join(dirA, relSkill, "rexphone")));
  assert.equal(fs.readFileSync(bKeepApp, "utf8"), "keep-app\n");
});

test("uninstall.sh refuses unowned CLI and app targets across default, relative, absolute, and no-node paths", (t) => {
  const work = mkTmpDir(t, "rexphone-uninstall-ownership-");
  const realWork = fs.realpathSync(work);
  const stubBin = path.join(realWork, "stub-bin");
  fs.mkdirSync(stubBin, { recursive: true });

  fs.writeFileSync(path.join(stubBin, "uname"), "#!/bin/sh\necho Darwin\n", { mode: 0o755 });
  fs.writeFileSync(path.join(stubBin, "sw_vers"), "#!/bin/sh\necho 15.0\n", { mode: 0o755 });
  fs.writeFileSync(path.join(stubBin, "xcode-select"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  fs.writeFileSync(path.join(stubBin, "xcrun"), "#!/bin/sh\necho /usr/bin/swiftc\n", { mode: 0o755 });
  fs.writeFileSync(path.join(stubBin, "rex"), "#!/bin/sh\ncase \"$1\" in version) echo 'rex 1.0.2' ;; *) exit 0 ;; esac\n", { mode: 0o755 });
  fs.writeFileSync(
    path.join(stubBin, "make"),
    `#!/bin/sh
set -eu
action=""
for arg in "$@"; do
  case "$arg" in install|uninstall) action="$arg" ;; esac
done
if [ "$action" = "install" ]; then
  mkdir -p -- "$APPDIR/RexPhone.app/Contents/Resources/skills/rexphone" "$PREFIX/bin"
  printf 'name: rexphone\\n' > "$APPDIR/RexPhone.app/Contents/Resources/skills/rexphone/SKILL.md"
  printf '#!/bin/sh\\necho "RexPhone is not running" >&2\\nexit 1\\n' > "$APPDIR/RexPhone.app/Contents/Resources/rexphone"
  chmod +x "$APPDIR/RexPhone.app/Contents/Resources/rexphone"
  ln -sfn -- "$APPDIR/RexPhone.app/Contents/Resources/rexphone" "$PREFIX/bin/rexphone"
elif [ "$action" = "uninstall" ]; then
  rm -rf -- "$APPDIR/RexPhone.app" "$PREFIX/bin/rexphone"
fi
`,
    { mode: 0o755 },
  );

  const dirA = path.join(realWork, "dir-a");
  const dirB = path.join(realWork, "dir-b");
  const fakeHome = path.join(realWork, "home");
  const homeDir = path.join(fakeHome, ".rexphone");
  const configFile = path.join(fakeHome, ".config/rex/init.lua");
  fs.mkdirSync(dirA, { recursive: true });
  fs.mkdirSync(dirB, { recursive: true });
  fs.mkdirSync(fakeHome, { recursive: true });

  const relApp = "./rel-apps";
  const absApp = path.join(dirA, "rel-apps");
  const defaultPrefix = path.join(fakeHome, ".local");
  const defaultCli = path.join(defaultPrefix, "bin/rexphone");
  const defaultSkill = path.join(fakeHome, ".agents/skills/rexphone");
  const installedApp = path.join(absApp, "RexPhone.app");
  const installedCliTarget = path.join(installedApp, "Contents/Resources/rexphone");

  const baseEnv = {
    ...process.env,
    HOME: fakeHome,
    PATH: `${stubBin}${path.delimiter}${process.env.PATH ?? ""}`,
    REXPHONE_HOME: homeDir,
    REX_CONFIG: configFile,
    REX_BIN: path.join(stubBin, "rex"),
  };
  delete baseEnv.APPDIR;
  delete baseEnv.PREFIX;
  delete baseEnv.SKILLDIR;

  const installRes = spawnSync("bash", [path.join(REX_ROOT, "install.sh")], {
    cwd: dirA,
    encoding: "utf8",
    env: { ...baseEnv, APPDIR: relApp },
  });
  assert.equal(installRes.status, 0, installRes.stderr);
  assert.equal(fs.readlinkSync(defaultCli), installedCliTarget);

  const ranMarker = path.join(realWork, "unowned-cli-ran");
  const trapBody = `#!/bin/sh\necho ran > ${JSON.stringify(ranMarker)}\nexit 0\n`;
  fs.unlinkSync(defaultCli);
  fs.writeFileSync(defaultCli, trapBody, { mode: 0o755 });

  for (const [label, extraEnv] of [
    ["default unset", {}],
    ["relative APPDIR + default PREFIX", { APPDIR: relApp }],
    ["explicit absolute", { APPDIR: absApp, PREFIX: defaultPrefix }],
  ]) {
    const res = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
      cwd: dirB,
      encoding: "utf8",
      env: { ...baseEnv, ...extraEnv },
    });
    assert.notEqual(res.status, 0, `${label}: must refuse replaced CLI file`);
    assert.match(res.stderr, /unverified PREFIX/i, `${label}: expected unverified PREFIX error`);
    assert.equal(fs.existsSync(ranMarker), false, `${label}: replaced CLI must never run`);
    assert.equal(fs.readFileSync(defaultCli, "utf8"), trapBody, `${label}: replaced CLI must stay untouched`);
    assert.ok(fs.existsSync(installedApp), `${label}: installed app must stay untouched`);
  }

  const foreignCli = path.join(realWork, "foreign-rexphone");
  fs.writeFileSync(foreignCli, trapBody, { mode: 0o755 });
  fs.unlinkSync(defaultCli);
  fs.symlinkSync(foreignCli, defaultCli);
  const foreignLinkRes = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    cwd: dirB,
    encoding: "utf8",
    env: baseEnv,
  });
  assert.notEqual(foreignLinkRes.status, 0);
  assert.match(foreignLinkRes.stderr, /unverified PREFIX/i);
  assert.equal(fs.existsSync(ranMarker), false);
  assert.equal(fs.readlinkSync(defaultCli), foreignCli);

  fs.unlinkSync(defaultCli);
  fs.symlinkSync(installedCliTarget, defaultCli);

  const replacedApp = path.join(realWork, "replaced-apps");
  const unownedBundle = path.join(replacedApp, "RexPhone.app");
  fs.mkdirSync(unownedBundle, { recursive: true });
  fs.writeFileSync(path.join(unownedBundle, "keep.txt"), "foreign-app\n");
  const absAppRes = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    cwd: dirB,
    encoding: "utf8",
    env: { ...baseEnv, APPDIR: replacedApp, PREFIX: path.join(realWork, "empty-prefix") },
  });
  assert.notEqual(absAppRes.status, 0);
  assert.match(absAppRes.stderr, /unverified APPDIR/i);
  assert.equal(fs.readFileSync(path.join(unownedBundle, "keep.txt"), "utf8"), "foreign-app\n");

  const defaultHomeApp = path.join(fakeHome, "Applications/RexPhone.app");
  fs.mkdirSync(defaultHomeApp, { recursive: true });
  fs.writeFileSync(path.join(defaultHomeApp, "keep.txt"), "default-foreign-app\n");
  const defAppRes = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    cwd: dirB,
    encoding: "utf8",
    env: { ...baseEnv, REXPHONE_HOME: path.join(realWork, "no-manifest-home") },
  });
  assert.notEqual(defAppRes.status, 0);
  assert.match(defAppRes.stderr, /unverified APPDIR/i);
  assert.equal(fs.readFileSync(path.join(defaultHomeApp, "keep.txt"), "utf8"), "default-foreign-app\n");
  fs.rmSync(defaultHomeApp, { recursive: true, force: true });

  const validCrossRes = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    cwd: dirB,
    encoding: "utf8",
    env: baseEnv,
  });
  assert.equal(validCrossRes.status, 0, validCrossRes.stderr);
  assert.equal(fs.existsSync(installedApp), false);
  assert.equal(fs.existsSync(defaultCli), false);
  assert.throws(() => fs.lstatSync(defaultSkill));
  assert.equal(fs.existsSync(path.join(homeDir, "install.json")), false);

  const noNodeBin = path.join(realWork, "no-node-bin");
  fs.mkdirSync(noNodeBin, { recursive: true });
  for (const name of ["bash", "sh", "dirname", "basename", "readlink", "grep", "mktemp", "rm", "cat", "mkdir", "chmod", "ln", "jq"]) {
    const found = spawnSync("sh", ["-c", 'command -v "$1"', "_", name], { encoding: "utf8" });
    if (found.status === 0) {
      const binPath = found.stdout.trim();
      if (binPath) fs.symlinkSync(binPath, path.join(noNodeBin, name));
    }
  }
  fs.symlinkSync(path.join(stubBin, "make"), path.join(noNodeBin, "make"));
  fs.symlinkSync(path.join(stubBin, "rex"), path.join(noNodeBin, "rex"));

  const noNodeEnv = {
    ...baseEnv,
    PATH: noNodeBin,
    REXPHONE_HOME: path.join(realWork, "no-node-home"),
  };

  const nnAppDir = path.join(fakeHome, "Applications");
  const nnAppBundle = path.join(nnAppDir, "RexPhone.app");
  fs.mkdirSync(path.join(nnAppBundle, "Contents/Resources/skills/rexphone"), { recursive: true });
  fs.writeFileSync(path.join(nnAppBundle, "Contents/Resources/skills/rexphone/SKILL.md"), "name: rexphone\n");
  const nnAppCli = path.join(nnAppBundle, "Contents/Resources/rexphone");
  fs.writeFileSync(nnAppCli, "#!/bin/sh\necho 'RexPhone is not running' >&2\nexit 1\n", { mode: 0o755 });
  fs.mkdirSync(path.join(defaultPrefix, "bin"), { recursive: true });
  fs.writeFileSync(defaultCli, trapBody, { mode: 0o755 });

  const nnBadCli = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    cwd: dirB,
    encoding: "utf8",
    env: noNodeEnv,
  });
  assert.notEqual(nnBadCli.status, 0);
  assert.match(nnBadCli.stderr, /unverified PREFIX/i);
  assert.equal(fs.existsSync(ranMarker), false);
  assert.equal(fs.readFileSync(defaultCli, "utf8"), trapBody);
  assert.ok(fs.existsSync(nnAppBundle));

  const nnBadApp = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    cwd: dirB,
    encoding: "utf8",
    env: { ...noNodeEnv, APPDIR: replacedApp, PREFIX: path.join(realWork, "empty-prefix") },
  });
  assert.notEqual(nnBadApp.status, 0);
  assert.match(nnBadApp.stderr, /unverified APPDIR/i);
  assert.equal(fs.readFileSync(path.join(unownedBundle, "keep.txt"), "utf8"), "foreign-app\n");

  fs.unlinkSync(defaultCli);
  fs.symlinkSync(nnAppCli, defaultCli);
  fs.mkdirSync(path.dirname(defaultSkill), { recursive: true });
  fs.symlinkSync(path.join(nnAppBundle, "Contents/Resources/skills/rexphone"), defaultSkill);
  const nnValid = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    cwd: dirB,
    encoding: "utf8",
    env: noNodeEnv,
  });
  assert.equal(nnValid.status, 0, nnValid.stderr);
  assert.equal(fs.existsSync(nnAppBundle), false);
  assert.equal(fs.existsSync(defaultCli), false);
  assert.throws(() => fs.lstatSync(defaultSkill));
});

test("uninstall.sh refuses lexically-matching symlink to a different inert file with and without node", (t) => {
  const work = mkTmpDir(t, "rexphone-uninstall-symlink-id-");
  const realWork = fs.realpathSync(work);
  const stubBin = path.join(realWork, "stub-bin");
  fs.mkdirSync(stubBin, { recursive: true });
  fs.writeFileSync(path.join(stubBin, "rex"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  fs.writeFileSync(
    path.join(stubBin, "make"),
    `#!/bin/sh
set -eu
for arg in "$@"; do
  if [ "$arg" = "uninstall" ]; then
    rm -rf -- "$APPDIR/RexPhone.app" "$PREFIX/bin/rexphone"
  fi
done
`,
    { mode: 0o755 },
  );

  const fakeHome = path.join(realWork, "home");
  const appDir = path.join(fakeHome, "Applications");
  const appBundle = path.join(appDir, "RexPhone.app");
  const expectedCli = path.join(appBundle, "Contents/Resources/rexphone");
  const expectedSkill = path.join(appBundle, "Contents/Resources/skills/rexphone");
  const prefix = path.join(fakeHome, ".local");
  const cliLink = path.join(prefix, "bin/rexphone");
  const skillLink = path.join(fakeHome, ".agents/skills/rexphone");

  fs.mkdirSync(expectedSkill, { recursive: true });
  fs.writeFileSync(path.join(expectedSkill, "SKILL.md"), "name: rexphone\n");
  fs.writeFileSync(expectedCli, "inert-owned\n", { mode: 0o644 });
  fs.mkdirSync(path.dirname(cliLink), { recursive: true });
  fs.mkdirSync(path.dirname(skillLink), { recursive: true });

  const otherRoot = path.join(realWork, "other-root");
  const otherSub = path.join(otherRoot, "sub");
  const otherInert = path.join(otherRoot, "RexPhone.app/Contents/Resources/rexphone");
  fs.mkdirSync(otherSub, { recursive: true });
  fs.mkdirSync(path.dirname(otherInert), { recursive: true });
  fs.writeFileSync(otherInert, "inert-unrelated\n", { mode: 0o644 });

  const hopLink = path.join(appDir, "hop");
  fs.symlinkSync(otherSub, hopLink);
  const trickyTarget = `${appDir}/hop/../RexPhone.app/Contents/Resources/rexphone`;
  fs.symlinkSync(trickyTarget, cliLink);
  fs.symlinkSync(expectedSkill, skillLink);
  assert.equal(fs.readFileSync(cliLink, "utf8"), "inert-unrelated\n");

  const nodeEnv = {
    ...process.env,
    HOME: fakeHome,
    PATH: `${stubBin}${path.delimiter}${process.env.PATH ?? ""}`,
    REXPHONE_HOME: path.join(fakeHome, ".rexphone"),
    REX_CONFIG: path.join(fakeHome, ".config/rex/init.lua"),
    REX_BIN: path.join(stubBin, "rex"),
  };
  delete nodeEnv.APPDIR;
  delete nodeEnv.PREFIX;
  delete nodeEnv.SKILLDIR;

  const nodeRefuse = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    cwd: realWork,
    encoding: "utf8",
    env: nodeEnv,
  });
  assert.notEqual(nodeRefuse.status, 0, "node path must refuse symlink whose real destination differs");
  assert.match(nodeRefuse.stderr, /unverified PREFIX/i);
  assert.equal(fs.readlinkSync(cliLink), trickyTarget);
  assert.equal(fs.readFileSync(otherInert, "utf8"), "inert-unrelated\n");
  assert.ok(fs.existsSync(appBundle));

  const noNodeBin = path.join(realWork, "no-node-bin");
  fs.mkdirSync(noNodeBin, { recursive: true });
  for (const name of ["bash", "sh", "dirname", "basename", "readlink", "grep", "mktemp", "rm", "cat", "mkdir", "chmod", "ln", "jq"]) {
    const found = spawnSync("sh", ["-c", 'command -v "$1"', "_", name], { encoding: "utf8" });
    if (found.status === 0) {
      const binPath = found.stdout.trim();
      if (binPath) fs.symlinkSync(binPath, path.join(noNodeBin, name));
    }
  }
  fs.symlinkSync(path.join(stubBin, "make"), path.join(noNodeBin, "make"));
  fs.symlinkSync(path.join(stubBin, "rex"), path.join(noNodeBin, "rex"));
  const noNodeEnv = { ...nodeEnv, PATH: noNodeBin };

  const noNodeRefuse = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    cwd: realWork,
    encoding: "utf8",
    env: noNodeEnv,
  });
  assert.notEqual(noNodeRefuse.status, 0, "no-node path must refuse symlink whose real destination differs");
  assert.match(noNodeRefuse.stderr, /unverified PREFIX/i);
  assert.equal(fs.readlinkSync(cliLink), trickyTarget);
  assert.equal(fs.readFileSync(otherInert, "utf8"), "inert-unrelated\n");
  assert.ok(fs.existsSync(appBundle));

  fs.unlinkSync(cliLink);
  fs.symlinkSync(expectedCli, cliLink);
  const noNodeValid = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    cwd: realWork,
    encoding: "utf8",
    env: noNodeEnv,
  });
  assert.equal(noNodeValid.status, 0, noNodeValid.stderr);
  assert.equal(fs.existsSync(appBundle), false);
  assert.throws(() => fs.lstatSync(cliLink));
  assert.throws(() => fs.lstatSync(skillLink));
  assert.equal(fs.readFileSync(otherInert, "utf8"), "inert-unrelated\n");
});

test("Makefile install-native refuses unverified, symlink, or non-directory share/rexphone and replaces verified installs", (t) => {
  const work = mkTmpDir(t, "rexphone-install-native-guard-");
  const realWork = fs.realpathSync(work);

  const unrelatedPrefix = path.join(realWork, "unrelated-prefix");
  const unrelatedShare = path.join(unrelatedPrefix, "share/rexphone");
  fs.mkdirSync(unrelatedShare, { recursive: true });
  const keepFile = path.join(unrelatedShare, "user-notes.txt");
  fs.writeFileSync(keepFile, "do-not-delete\n");

  const refuseDir = spawnSync("make", ["-C", REX_ROOT, `PREFIX=${unrelatedPrefix}`, "install-native"], {
    encoding: "utf8",
  });
  assert.notEqual(refuseDir.status, 0, "must refuse unrelated non-empty share/rexphone");
  assert.match(refuseDir.stderr, /refusing to replace unverified directory/i);
  assert.equal(fs.readFileSync(keepFile, "utf8"), "do-not-delete\n");
  assert.equal(fs.existsSync(path.join(unrelatedShare, ".rexphone-install")), false);

  const dotfilePrefix = path.join(realWork, "dotfile-prefix");
  const dotfileShare = path.join(dotfilePrefix, "share/rexphone");
  fs.mkdirSync(dotfileShare, { recursive: true });
  const hiddenFile = path.join(dotfileShare, ".keep");
  fs.writeFileSync(hiddenFile, "hidden-data\n");

  const refuseDot = spawnSync("make", ["-C", REX_ROOT, `PREFIX=${dotfilePrefix}`, "install-native"], {
    encoding: "utf8",
  });
  assert.notEqual(refuseDot.status, 0, "must refuse non-empty directory containing only a dotfile");
  assert.equal(fs.readFileSync(hiddenFile, "utf8"), "hidden-data\n");

  const symlinkPrefix = path.join(realWork, "symlink-prefix");
  const targetDir = path.join(realWork, "important-target");
  fs.mkdirSync(path.join(symlinkPrefix, "share"), { recursive: true });
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(path.join(targetDir, "precious.txt"), "stay\n");
  fs.symlinkSync(targetDir, path.join(symlinkPrefix, "share/rexphone"));

  const refuseSymlink = spawnSync("make", ["-C", REX_ROOT, `PREFIX=${symlinkPrefix}`, "install-native"], {
    encoding: "utf8",
  });
  assert.notEqual(refuseSymlink.status, 0, "must refuse symlink share/rexphone");
  assert.match(refuseSymlink.stderr, /refusing to replace symlink/i);
  assert.equal(fs.lstatSync(path.join(symlinkPrefix, "share/rexphone")).isSymbolicLink(), true);
  assert.equal(fs.readFileSync(path.join(targetDir, "precious.txt"), "utf8"), "stay\n");

  const filePrefix = path.join(realWork, "file-prefix");
  fs.mkdirSync(path.join(filePrefix, "share"), { recursive: true });
  const blockingFile = path.join(filePrefix, "share/rexphone");
  fs.writeFileSync(blockingFile, "plain-file\n");

  const refuseFile = spawnSync("make", ["-C", REX_ROOT, `PREFIX=${filePrefix}`, "install-native"], {
    encoding: "utf8",
  });
  assert.notEqual(refuseFile.status, 0, "must refuse non-directory share/rexphone");
  assert.match(refuseFile.stderr, /refusing to replace non-directory/i);
  assert.equal(fs.readFileSync(blockingFile, "utf8"), "plain-file\n");

  const checkoutPrefix = path.join(realWork, "checkout-prefix");
  const checkoutShare = path.join(checkoutPrefix, "share/rexphone");
  fs.mkdirSync(path.join(checkoutShare, "bridge"), { recursive: true });
  fs.mkdirSync(path.join(checkoutShare, "bin"), { recursive: true });
  fs.mkdirSync(path.join(checkoutShare, "skills/rexphone"), { recursive: true });
  fs.writeFileSync(path.join(checkoutShare, "bridge/plugin.mjs"), "// source checkout\n");
  fs.writeFileSync(path.join(checkoutShare, "bridge/phones.mjs"), "// source checkout\n");
  fs.writeFileSync(path.join(checkoutShare, "bin/rexphone"), "#!/bin/sh\n", { mode: 0o755 });
  fs.writeFileSync(path.join(checkoutShare, "bin/rexphone-plugin"), "#!/bin/sh\n", { mode: 0o755 });
  fs.writeFileSync(path.join(checkoutShare, "skills/rexphone/SKILL.md"), "name: rexphone\n");
  const localWork = path.join(checkoutShare, "local-work.txt");
  fs.writeFileSync(localWork, "uncommitted-work\n");

  const refuseCheckoutInstall = spawnSync("make", ["-C", REX_ROOT, `PREFIX=${checkoutPrefix}`, "install-native"], {
    encoding: "utf8",
  });
  assert.notEqual(refuseCheckoutInstall.status, 0, "must refuse source checkout without .rexphone-install");
  assert.match(refuseCheckoutInstall.stderr, /refusing to replace unverified directory/i);
  assert.equal(fs.readFileSync(localWork, "utf8"), "uncommitted-work\n");

  const refuseCheckoutUninstall = spawnSync("make", ["-C", REX_ROOT, `PREFIX=${checkoutPrefix}`, "uninstall-native"], {
    encoding: "utf8",
  });
  assert.notEqual(refuseCheckoutUninstall.status, 0, "uninstall-native must refuse source checkout without .rexphone-install");
  assert.match(refuseCheckoutUninstall.stderr, /refusing to remove unverified directory/i);
  assert.equal(fs.readFileSync(localWork, "utf8"), "uncommitted-work\n");

  const uninstallEnv = {
    ...process.env,
    HOME: realWork,
    APPDIR: path.join(realWork, "empty-apps"),
    PREFIX: checkoutPrefix,
    SKILLDIR: path.join(realWork, "empty-skills"),
    REXPHONE_HOME: path.join(realWork, "empty-home"),
    REX_CONFIG: path.join(realWork, "empty-rex/init.lua"),
    REX_BIN: "/nonexistent/rex",
  };
  const refuseCheckoutScript = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    encoding: "utf8",
    env: uninstallEnv,
  });
  assert.notEqual(refuseCheckoutScript.status, 0, "uninstall.sh must refuse source checkout without .rexphone-install");
  assert.match(refuseCheckoutScript.stderr, /unverified PREFIX/i);
  assert.equal(fs.readFileSync(localWork, "utf8"), "uncommitted-work\n");

  const noNodeBin = path.join(realWork, "no-node-bin");
  fs.mkdirSync(noNodeBin, { recursive: true });
  for (const name of ["bash", "sh", "dirname", "basename", "readlink", "grep", "mktemp", "rm", "cat", "mkdir", "chmod", "ln", "jq", "make"]) {
    const found = spawnSync("sh", ["-c", 'command -v "$1"', "_", name], { encoding: "utf8" });
    if (found.status === 0) {
      const binPath = found.stdout.trim();
      if (binPath) fs.symlinkSync(binPath, path.join(noNodeBin, name));
    }
  }
  const refuseCheckoutNoNode = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    encoding: "utf8",
    env: { ...uninstallEnv, PATH: noNodeBin },
  });
  assert.notEqual(refuseCheckoutNoNode.status, 0, "no-node uninstall.sh must refuse source checkout without .rexphone-install");
  assert.match(refuseCheckoutNoNode.stderr, /unverified PREFIX/i);
  assert.equal(fs.readFileSync(localWork, "utf8"), "uncommitted-work\n");

  const wrongMarkerPath = path.join(checkoutShare, ".rexphone-install");
  fs.writeFileSync(wrongMarkerPath, "rexphone-native-install\n");
  assert.notEqual(
    spawnSync("make", ["-C", REX_ROOT, `PREFIX=${checkoutPrefix}`, "install-native"], { encoding: "utf8" }).status,
    0,
    "must refuse wrong .rexphone-install marker value",
  );
  assert.notEqual(
    spawnSync("make", ["-C", REX_ROOT, `PREFIX=${checkoutPrefix}`, "uninstall-native"], { encoding: "utf8" }).status,
    0,
    "uninstall-native must refuse wrong .rexphone-install marker value",
  );
  assert.notEqual(
    spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], { encoding: "utf8", env: uninstallEnv }).status,
    0,
    "uninstall.sh must refuse wrong .rexphone-install marker value",
  );
  assert.equal(fs.readFileSync(localWork, "utf8"), "uncommitted-work\n");

  const validMarkerFile = path.join(realWork, "external-marker");
  fs.writeFileSync(validMarkerFile, "rexphone-native-install-v1\n");
  fs.unlinkSync(wrongMarkerPath);
  fs.symlinkSync(validMarkerFile, wrongMarkerPath);
  assert.notEqual(
    spawnSync("make", ["-C", REX_ROOT, `PREFIX=${checkoutPrefix}`, "install-native"], { encoding: "utf8" }).status,
    0,
    "must refuse symlink .rexphone-install marker",
  );
  assert.notEqual(
    spawnSync("make", ["-C", REX_ROOT, `PREFIX=${checkoutPrefix}`, "uninstall-native"], { encoding: "utf8" }).status,
    0,
    "uninstall-native must refuse symlink .rexphone-install marker",
  );
  assert.equal(fs.readFileSync(localWork, "utf8"), "uncommitted-work\n");

  const validPrefix = path.join(realWork, "valid-prefix");
  const validShare = path.join(validPrefix, "share/rexphone");
  fs.mkdirSync(validShare, { recursive: true });
  const refuseEmptyUninstall = spawnSync("make", ["-C", REX_ROOT, `PREFIX=${validPrefix}`, "uninstall-native"], {
    encoding: "utf8",
  });
  assert.notEqual(refuseEmptyUninstall.status, 0, "uninstall-native must refuse empty unmarked share/rexphone");

  const installEmpty = spawnSync("make", ["-C", REX_ROOT, `PREFIX=${validPrefix}`, "install-native"], {
    encoding: "utf8",
  });
  assert.equal(installEmpty.status, 0, installEmpty.stderr);
  const markerPath = path.join(validShare, ".rexphone-install");
  assert.equal(fs.readFileSync(markerPath, "utf8"), "rexphone-native-install-v1\n");
  assert.equal(fs.statSync(markerPath).mode & 0o777, 0o644);
  assert.ok(fs.existsSync(path.join(validShare, "bridge/plugin.mjs")));
  assert.ok(fs.existsSync(path.join(validShare, "skills/rexphone/SKILL.md")));
  assert.ok(fs.existsSync(path.join(validShare, "skills/rexphone/SKILL.ko.md")));

  const reinstallMarked = spawnSync("make", ["-C", REX_ROOT, `PREFIX=${validPrefix}`, "install-native"], {
    encoding: "utf8",
  });
  assert.equal(reinstallMarked.status, 0, reinstallMarked.stderr);
  assert.equal(fs.readFileSync(markerPath, "utf8"), "rexphone-native-install-v1\n");
  assert.equal(
    fs.readlinkSync(path.join(validPrefix, "bin/rexphone-plugin")),
    path.join(validShare, "bin/rexphone-plugin"),
  );

  const uninstallMarked = spawnSync("make", ["-C", REX_ROOT, `PREFIX=${validPrefix}`, "uninstall-native"], {
    encoding: "utf8",
  });
  assert.equal(uninstallMarked.status, 0, uninstallMarked.stderr);
  assert.equal(fs.existsSync(validShare), false);
  assert.equal(fs.existsSync(path.join(validPrefix, "bin/rexphone-plugin")), false);
});

test("skills/rexphone/SKILL.ko.md has valid frontmatter, Korean prose, required flags, UTM tags, and no USB-only claim", () => {
  const skillPath = path.join(REX_ROOT, "skills/rexphone/SKILL.ko.md");
  const text = fs.readFileSync(skillPath, "utf8");
  const fmMatch = text.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(fmMatch, "missing YAML frontmatter in skills/rexphone/SKILL.ko.md");
  const fm = fmMatch[1];
  assert.match(fm, /^name:\s*rexphone\s*$/m);
  const descMatch = fm.match(/^description:\s*(.+)$/m);
  assert.ok(descMatch && descMatch[1].trim().length >= 30, "frontmatter description must be non-empty");
  assert.match(descMatch[1], /[가-힣]/, "frontmatter description must include Korean text");
  assert.match(text, /[가-힣]/, "body must include Korean prose");
  assert.doesNotMatch(text, /[—–]/, "must not contain em dashes or en dashes");

  for (const token of [
    "--focus=false",
    "--reuse",
    "--local-only",
    "--url",
    "REX_BLOCK",
    "--device",
    "--wda-url",
    "--split=",
    "--tab",
    "--ratio",
    "--title",
    "--json",
    "-b",
    "rexphone devices",
    "rexphone open",
    "rexphone ls",
    "rexphone focus",
    "rexphone screenshot",
    "rexphone close",
    "rexphone doctor",
  ]) {
    assert.ok(text.includes(token), `expected ${token} in skills/rexphone/SKILL.ko.md`);
  }

  const appLinks = text.match(/https:\/\/app\.lusor\.ai\/[^\s)"'>]+/g) ?? [];
  assert.ok(appLinks.length > 0, "expected at least one app.lusor.ai link");
  for (const raw of appLinks) {
    const parsed = new URL(raw);
    assert.equal(parsed.searchParams.get("utm_source"), "rex", `missing utm_source on ${raw}`);
    assert.equal(parsed.searchParams.get("utm_medium"), "integration", `missing utm_medium on ${raw}`);
    assert.equal(parsed.searchParams.get("utm_campaign"), "lusor-phones", `missing utm_campaign on ${raw}`);
  }

  assert.doesNotMatch(text, /\busb[- ]only\b/i);
});

test("install.sh and uninstall.sh support --lang en|ko and LUSOR_SKILL_LANG with single-language loading", (t) => {
  const work = mkTmpDir(t, "rexphone-skill-lang-");
  const realWork = fs.realpathSync(work);
  const stubBin = path.join(realWork, "stub-bin");
  fs.mkdirSync(stubBin, { recursive: true });
  fs.writeFileSync(
    path.join(stubBin, "rex"),
    `#!/bin/sh
case "$1" in
  version) echo "rex 1.1.0" ;;
  *) exit 0 ;;
esac
`,
    { mode: 0o755 },
  );

  const prefix = path.join(realWork, "local");
  const skillDir = path.join(realWork, "skills");
  const homeDir = path.join(realWork, "rexphone-home");
  const configFile = path.join(realWork, "rex-config/init.lua");
  const skillDst = path.join(skillDir, "rexphone");
  const expectedShareSkill = path.join(prefix, "share/rexphone/skills/rexphone");
  const koSource = fs.readFileSync(path.join(REX_ROOT, "skills/rexphone/SKILL.ko.md"), "utf8");

  const baseEnv = {
    ...process.env,
    PATH: `${stubBin}${path.delimiter}${process.env.PATH ?? ""}`,
    PREFIX: prefix,
    SKILLDIR: skillDir,
    REXPHONE_HOME: homeDir,
    REX_CONFIG: configFile,
    REX_BIN: path.join(stubBin, "rex"),
  };
  delete baseEnv.LUSOR_SKILL_LANG;

  const badLang = spawnSync("bash", [path.join(REX_ROOT, "install.sh"), "--native-only", "--lang", "fr"], {
    encoding: "utf8",
    env: baseEnv,
  });
  assert.notEqual(badLang.status, 0);
  assert.match(badLang.stderr, /unsupported skill language/);

  const missingLang = spawnSync("bash", [path.join(REX_ROOT, "install.sh"), "--native-only", "--lang"], {
    encoding: "utf8",
    env: baseEnv,
  });
  assert.notEqual(missingLang.status, 0);
  assert.match(missingLang.stderr, /missing value for --lang/);

  const installKo = spawnSync("bash", [path.join(REX_ROOT, "install.sh"), "--native-only", "--lang", "ko"], {
    encoding: "utf8",
    env: baseEnv,
  });
  assert.equal(installKo.status, 0, installKo.stderr);
  assert.equal(fs.lstatSync(skillDst).isDirectory(), true);
  assert.equal(fs.lstatSync(skillDst).isSymbolicLink(), false);
  const mdFiles = fs.readdirSync(skillDst).filter((f) => f.endsWith(".md"));
  assert.deepEqual(mdFiles, ["SKILL.md"], "Korean install must expose strictly one SKILL.md");
  assert.equal(fs.readFileSync(path.join(skillDst, "SKILL.md"), "utf8"), koSource);
  assert.equal(fs.readFileSync(path.join(skillDst, ".rexphone-skill-install"), "utf8"), "rexphone-skill-install-v1\n");

  const switchToEn = spawnSync("bash", [path.join(REX_ROOT, "install.sh"), "--native-only", "--lang=en"], {
    encoding: "utf8",
    env: baseEnv,
  });
  assert.equal(switchToEn.status, 0, switchToEn.stderr);
  assert.equal(fs.lstatSync(skillDst).isSymbolicLink(), true);
  assert.equal(fs.readlinkSync(skillDst), expectedShareSkill);

  const envKo = spawnSync("bash", [path.join(REX_ROOT, "install.sh"), "--native-only"], {
    encoding: "utf8",
    env: { ...baseEnv, LUSOR_SKILL_LANG: "ko" },
  });
  assert.equal(envKo.status, 0, envKo.stderr);
  assert.equal(fs.lstatSync(skillDst).isDirectory(), true);
  assert.equal(fs.lstatSync(skillDst).isSymbolicLink(), false);
  assert.deepEqual(
    fs.readdirSync(skillDst).filter((f) => f.endsWith(".md")),
    ["SKILL.md"],
  );
  assert.equal(fs.readFileSync(path.join(skillDst, "SKILL.md"), "utf8"), koSource);

  const uninstallKo = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    encoding: "utf8",
    env: baseEnv,
  });
  assert.equal(uninstallKo.status, 0, uninstallKo.stderr);
  assert.equal(fs.existsSync(skillDst), false);
  assert.throws(() => fs.lstatSync(skillDst));

  const reinstallKoForNoNode = spawnSync("bash", [path.join(REX_ROOT, "install.sh"), "--native-only", "--lang=ko"], {
    encoding: "utf8",
    env: baseEnv,
  });
  assert.equal(reinstallKoForNoNode.status, 0, reinstallKoForNoNode.stderr);
  assert.equal(fs.lstatSync(skillDst).isDirectory(), true);

  const noNodeBin = path.join(realWork, "no-node-bin");
  fs.mkdirSync(noNodeBin, { recursive: true });
  for (const name of ["bash", "sh", "dirname", "basename", "readlink", "grep", "mktemp", "rm", "rmdir", "cat", "mkdir", "chmod", "ln", "jq", "make"]) {
    const found = spawnSync("sh", ["-c", 'command -v "$1"', "_", name], { encoding: "utf8" });
    if (found.status === 0) {
      const binPath = found.stdout.trim();
      if (binPath) fs.symlinkSync(binPath, path.join(noNodeBin, name));
    }
  }
  fs.symlinkSync(path.join(stubBin, "rex"), path.join(noNodeBin, "rex"));
  const uninstallKoNoNode = spawnSync("bash", [path.join(REX_ROOT, "uninstall.sh")], {
    encoding: "utf8",
    env: { ...baseEnv, PATH: noNodeBin },
  });
  assert.equal(uninstallKoNoNode.status, 0, uninstallKoNoNode.stderr);
  assert.equal(fs.existsSync(skillDst), false);
  assert.throws(() => fs.lstatSync(skillDst));

  fs.rmSync(path.join(homeDir, "install.json"), { force: true });
  fs.mkdirSync(skillDst, { recursive: true });
  const userFile = path.join(skillDst, "custom.txt");
  fs.writeFileSync(userFile, "keep-me\n");
  const refuseClobberKo = spawnSync("bash", [path.join(REX_ROOT, "install.sh"), "--native-only", "--lang=ko"], {
    encoding: "utf8",
    env: baseEnv,
  });
  assert.equal(refuseClobberKo.status, 0, refuseClobberKo.stderr);
  assert.match(refuseClobberKo.stderr, /already exists and is not a symlink/);
  assert.doesNotMatch(refuseClobberKo.stdout, /Installed agent skill at/);
  assert.equal(fs.readFileSync(userFile, "utf8"), "keep-me\n");
  assert.equal(fs.existsSync(path.join(skillDst, ".rexphone-skill-install")), false);
  assert.equal(JSON.parse(fs.readFileSync(path.join(homeDir, "install.json"), "utf8")).skill_lang, undefined);

  fs.rmSync(skillDst, { recursive: true, force: true });
  const managedKo = spawnSync("bash", [path.join(REX_ROOT, "install.sh"), "--native-only", "--lang=ko"], {
    encoding: "utf8",
    env: baseEnv,
  });
  assert.equal(managedKo.status, 0, managedKo.stderr);
  assert.equal(JSON.parse(fs.readFileSync(path.join(homeDir, "install.json"), "utf8")).skill_lang, "ko");

  const userKoFile = path.join(skillDst, "SKILL.ko.md");
  fs.writeFileSync(userKoFile, "# user-authored ko notes\n");

  const blockedReinstallKo = spawnSync("bash", [path.join(REX_ROOT, "install.sh"), "--native-only", "--lang=ko"], {
    encoding: "utf8",
    env: baseEnv,
  });
  assert.equal(blockedReinstallKo.status, 0, blockedReinstallKo.stderr);
  assert.match(blockedReinstallKo.stderr, /contains extra files; leaving it untouched/);
  assert.doesNotMatch(blockedReinstallKo.stdout, /Installed agent skill at/);
  assert.equal(fs.readFileSync(userKoFile, "utf8"), "# user-authored ko notes\n");
  assert.equal(fs.readFileSync(path.join(skillDst, "SKILL.md"), "utf8"), koSource);
  assert.equal(JSON.parse(fs.readFileSync(path.join(homeDir, "install.json"), "utf8")).skill_lang, "ko");

  const blockedSwitchEn = spawnSync("bash", [path.join(REX_ROOT, "install.sh"), "--native-only", "--lang=en"], {
    encoding: "utf8",
    env: baseEnv,
  });
  assert.equal(blockedSwitchEn.status, 0, blockedSwitchEn.stderr);
  assert.match(blockedSwitchEn.stderr, /contains extra files; leaving it untouched/);
  assert.doesNotMatch(blockedSwitchEn.stdout, /Installed agent skill at/);
  assert.equal(fs.lstatSync(skillDst).isDirectory(), true);
  assert.equal(fs.lstatSync(skillDst).isSymbolicLink(), false);
  assert.equal(fs.readFileSync(userKoFile, "utf8"), "# user-authored ko notes\n");
  assert.equal(fs.readFileSync(path.join(skillDst, "SKILL.md"), "utf8"), koSource);
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(homeDir, "install.json"), "utf8")).skill_lang,
    "ko",
    "blocked ko -> en switch must not record en in install.json",
  );
});

test("bin/rexphone open forwards LUSOR_API_KEY/LUSOR_API_URL via 0600 one-shot file in 0700 REXPHONE_HOME, never in rex argv, and cleans up on launch failure", async (t) => {
  const work = mkTmpDir(t, "rexphone-env-fwd-");
  const secretKey = "lusor_sk_shell_secret_4242";
  const secretUrl = "http://127.0.0.1:41999";
  const cli = path.join(REX_ROOT, "bin/rexphone");

  const homeBlock = path.join(work, "home-block");
  const blockCalls = path.join(work, "block-calls.log");
  const blockEnvLeak = path.join(work, "block-env-leak.log");
  const stubRexBlock = path.join(work, "rex-block");
  fs.writeFileSync(
    stubRexBlock,
    `#!/bin/bash
printf '%s\\n' "$*" >> ${JSON.stringify(blockCalls)}
printf 'key=%s url=%s\\n' "\${LUSOR_API_KEY:-}" "\${LUSOR_API_URL:-}" >> ${JSON.stringify(blockEnvLeak)}
case "$1" in
  block)
    case "$2" in
      types) echo '{"creators":[{"name":"ai.lusor","flavors":[{"name":"phone","flavor":"ai.lusor.phone","ui":["terminal"]}]}]}' ;;
      new)
        if [ "\${FAIL_LAUNCH:-0}" = 1 ]; then exit 1; fi
        echo '{"block_ids":["block:cloud-native-1"]}'
        ;;
      call) echo '{"block_id":"block:cloud-native-1","status":"connecting","title":"Cloud"}' ;;
      *) echo '{}' ;;
    esac
    ;;
  ls) echo '{"sessions":[{"session_id":"session:1"}]}' ;;
  *) echo '{}' ;;
esac
`,
    { mode: 0o755 },
  );

  const blockEnv = {
    ...process.env,
    REXPHONE_HOME: homeBlock,
    REX_BIN_DIR: "",
    REX_BIN: stubRexBlock,
    REX_BLOCK: "block:anchor",
    LUSOR_API_KEY: secretKey,
    LUSOR_API_URL: secretUrl,
  };

  const blockOk = spawnSync("bash", [cli, "open", "--mode=block", "--device", "cloud:dev-1", "--focus=false"], {
    encoding: "utf8",
    env: blockEnv,
  });
  assert.equal(blockOk.status, 0, blockOk.stderr);
  const blockArgvLog = fs.readFileSync(blockCalls, "utf8");
  assert.equal(blockArgvLog.includes(secretKey), false, "block mode must never place LUSOR_API_KEY in rex argv");
  assert.equal(blockArgvLog.includes("LUSOR_API_KEY"), false);
  const blockEnvLeakLog = fs.readFileSync(blockEnvLeak, "utf8");
  assert.equal(blockEnvLeakLog.includes(secretKey), false, "block mode must strip LUSOR_API_KEY from rex process env");
  assert.equal(blockEnvLeakLog.includes(secretUrl), false, "block mode must strip LUSOR_API_URL from rex process env");
  assert.equal(fs.statSync(homeBlock).mode & 0o777, 0o700, "REXPHONE_HOME must be 0700");

  const envFileMatch = blockArgvLog.match(/"env_file":"([^"]+)"/);
  assert.ok(envFileMatch, "block options must include env_file path");
  const blockEnvFile = envFileMatch[1];
  assert.equal(path.dirname(blockEnvFile), fs.realpathSync(homeBlock));
  assert.equal(fs.statSync(blockEnvFile).mode & 0o777, 0o600, "one-shot env_file must be 0600");
  assert.deepEqual(JSON.parse(fs.readFileSync(blockEnvFile, "utf8")), {
    apiKey: secretKey,
    apiUrl: secretUrl,
  });
  fs.unlinkSync(blockEnvFile);

  const blockFail = spawnSync("bash", [cli, "open", "--mode=block", "--device", "cloud:dev-1", "--focus=false"], {
    encoding: "utf8",
    env: { ...blockEnv, FAIL_LAUNCH: "1" },
  });
  assert.notEqual(blockFail.status, 0);
  const leakedBlockFiles = fs.readdirSync(homeBlock).filter((f) => f.startsWith(".env."));
  assert.deepEqual(leakedBlockFiles, [], "failed rex block new must clean up one-shot env file");

  const homeOverlay = path.join(work, "home-overlay");
  const overlayCalls = path.join(work, "overlay-calls.log");
  const overlayEnvLeak = path.join(work, "overlay-env-leak.log");
  const stubRexOverlay = path.join(work, "rex-overlay");
  fs.writeFileSync(
    stubRexOverlay,
    `#!/bin/bash
printf '%s\\n' "$*" >> ${JSON.stringify(overlayCalls)}
printf 'key=%s url=%s\\n' "\${LUSOR_API_KEY:-}" "\${LUSOR_API_URL:-}" >> ${JSON.stringify(overlayEnvLeak)}
case "$1" in
  split|run)
    if [ "\${FAIL_LAUNCH:-0}" = 1 ]; then exit 1; fi
    echo '{"block_ids":["block:ov-1"]}'
    ;;
  *) echo '{}' ;;
esac
`,
    { mode: 0o755 },
  );

  const mockApp = http.createServer((req, res) => {
    if (req.method === "GET" && req.url === "/panes") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        panes: [{ blockId: "block:ov-1", title: "Cloud", url: "http://127.0.0.1:1/view", visible: true, hasControl: true }],
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => mockApp.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => mockApp.close(resolve)));

  const overlayEnv = {
    ...process.env,
    REXPHONE_HOME: homeOverlay,
    REXPHONE_PORT: String(mockApp.address().port),
    REX_BIN_DIR: "",
    REX_BIN: stubRexOverlay,
    REX_BLOCK: "block:anchor",
    REX_SESSION: "sess:1",
    LUSOR_API_KEY: secretKey,
    LUSOR_API_URL: secretUrl,
  };

  const runOverlayCli = (args, env) =>
    new Promise((resolve, reject) => {
      const child = spawn("bash", [cli, ...args], { env, stdio: ["ignore", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (d) => { stdout += d; });
      child.stderr.on("data", (d) => { stderr += d; });
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new Error(`rexphone overlay test timed out: ${stderr}`));
      }, 5_000);
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({ status: code, stdout, stderr });
      });
    });

  const overlayOk = await runOverlayCli(["open", "--mode=overlay", "--device", "cloud:dev-1", "--focus=false"], overlayEnv);
  assert.equal(overlayOk.status, 0, overlayOk.stderr);
  const overlayArgvLog = fs.readFileSync(overlayCalls, "utf8");
  assert.equal(overlayArgvLog.includes(secretKey), false, "overlay mode must never place LUSOR_API_KEY in rex argv");
  assert.equal(overlayArgvLog.includes("LUSOR_API_KEY="), false);
  const overlayEnvLeakLog = fs.readFileSync(overlayEnvLeak, "utf8");
  assert.equal(overlayEnvLeakLog.includes(secretKey), false, "overlay mode must strip LUSOR_API_KEY from rex process env");
  assert.equal(overlayEnvLeakLog.includes(secretUrl), false, "overlay mode must strip LUSOR_API_URL from rex process env");
  const ovMatch = overlayArgvLog.match(/REXPHONE_ENV_FILE=([^\s]+)/);
  assert.ok(ovMatch, "overlay env_args must pass REXPHONE_ENV_FILE");
  const ovEnvFile = ovMatch[1];
  assert.equal(fs.statSync(homeOverlay).mode & 0o777, 0o700);
  assert.equal(fs.statSync(ovEnvFile).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(fs.readFileSync(ovEnvFile, "utf8")), {
    apiKey: secretKey,
    apiUrl: secretUrl,
  });
  fs.unlinkSync(ovEnvFile);

  const overlayFail = await runOverlayCli(
    ["open", "--mode=overlay", "--device", "cloud:dev-1", "--focus=false"],
    { ...overlayEnv, FAIL_LAUNCH: "1" },
  );
  assert.notEqual(overlayFail.status, 0);
  const leakedOverlayFiles = fs.readdirSync(homeOverlay).filter((f) => f.startsWith(".env."));
  assert.deepEqual(leakedOverlayFiles, [], "failed rex split must clean up one-shot env file");
});

test("bin/rexphone-pane reads and unlinks 0600 REXPHONE_ENV_FILE, supports 0600 REXPHONE_HOME/env fallback, refuses insecure files, and registers Cloud phone without server LUSOR_API_KEY", async (t) => {
  const work = mkTmpDir(t, "rexphone-pane-cloud-");
  const homeDir = path.join(work, "home");
  fs.mkdirSync(homeDir, { recursive: true, mode: 0o700 });
  fs.chmodSync(homeDir, 0o700);
  fs.writeFileSync(path.join(homeDir, "token"), "c".repeat(64), { mode: 0o600 });

  const secretKey = "lusor_sk_pane_cloud_7777";
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(360, 0);
  ihdrData.writeUInt32BE(780, 4);
  ihdrData[8] = 8;
  ihdrData[9] = 2;
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    return Buffer.concat([len, Buffer.from(type, "latin1"), data, Buffer.alloc(4)]);
  };
  const validPng = Buffer.concat([sig, chunk("IHDR", ihdrData), chunk("IEND", Buffer.alloc(0))]);

  const seenApiKeys = [];
  const cloudApi = http.createServer(async (req, res) => {
    for await (const _ of req) {}
    seenApiKeys.push({ url: req.url, key: req.headers["x-api-key"], ua: req.headers["user-agent"] });
    if (req.headers["x-api-key"] !== secretKey) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    if (req.method === "GET" && req.url === "/v1/devices") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        data: [{ id: "dev-ov-1", name: "Cloud Overlay", platform: "android", tier: "cloud_managed", connected: true }],
      }));
      return;
    }
    if (req.method === "POST" && req.url === "/v1/interact") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ id: "task-ov-1", liveViewUrl: "https://app.lusor.ai/live/task-ov-1" }));
      return;
    }
    if (req.method === "GET" && req.url === "/v1/interact/task-ov-1") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        status: "completed",
        output: JSON.stringify([
          { type: "state", screenWidth: 360, screenHeight: 780 },
          { type: "screenshot", screenshot: `data:image/png;base64,${validPng.toString("base64")}` },
        ]),
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => cloudApi.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => cloudApi.close(resolve)));
  const cloudApiUrl = `http://127.0.0.1:${cloudApi.address().port}`;

  const registeredPanes = [];
  const mockApp = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.method === "POST" && req.url === "/panes") {
      registeredPanes.push(body);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ blockId: "block-reused-exit", reused: true }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => mockApp.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => mockApp.close(resolve)));

  const paneBin = path.join(REX_ROOT, "bin/rexphone-pane");
  const cleanEnv = isolateAdbEnv(work);
  delete cleanEnv.LUSOR_API_KEY;
  delete cleanEnv.LUSOR_API_URL;
  delete cleanEnv.REXPHONE_ENV_FILE;

  const basePaneEnv = {
    ...cleanEnv,
    REXPHONE_HOME: homeDir,
    REXPHONE_PORT: String(mockApp.address().port),
    REX_BLOCK: "block-cloud-test",
    REX_SESSION: "sess-cloud-test",
  };

  const runPane = (extraEnv) =>
    new Promise((resolve, reject) => {
      const child = spawn("bash", [paneBin, "--device", "cloud:dev-ov-1"], {
        env: { ...basePaneEnv, ...extraEnv },
        stdio: ["ignore", "pipe", "pipe"],
      });
      let stderr = "";
      child.stderr.on("data", (d) => { stderr += d; });
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new Error(`rexphone-pane timed out: ${stderr}`));
      }, 10_000);
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({ status: code, stderr });
      });
    });

  const outsideFile = path.join(work, "outside.json");
  fs.writeFileSync(outsideFile, JSON.stringify({ apiKey: secretKey, apiUrl: cloudApiUrl }), { mode: 0o600 });
  const symlinkFile = path.join(homeDir, ".env.symlink1");
  fs.symlinkSync(outsideFile, symlinkFile);
  const looseFile = path.join(homeDir, ".env.loose1");
  fs.writeFileSync(looseFile, JSON.stringify({ apiKey: secretKey, apiUrl: cloudApiUrl }), { mode: 0o644 });
  fs.chmodSync(looseFile, 0o644);

  for (const badFile of [symlinkFile, looseFile, outsideFile]) {
    const res = await runPane({ REXPHONE_ENV_FILE: badFile });
    assert.notEqual(res.status, 0, `rexphone-pane must refuse ${path.basename(badFile)}`);
    assert.match(res.stderr, /refusing invalid or insecure REXPHONE_ENV_FILE/);
  }
  assert.equal(fs.existsSync(outsideFile), true);
  assert.equal(registeredPanes.length, 0);

  const oneShotFile = path.join(homeDir, ".env.valid1");
  fs.writeFileSync(oneShotFile, JSON.stringify({ apiKey: secretKey, apiUrl: cloudApiUrl }), { mode: 0o600 });
  fs.chmodSync(oneShotFile, 0o600);
  const okOneShot = await runPane({ REXPHONE_ENV_FILE: oneShotFile });
  assert.equal(okOneShot.status, 0, okOneShot.stderr);
  assert.equal(fs.existsSync(oneShotFile), false, "rexphone-pane must immediately unlink REXPHONE_ENV_FILE");
  assert.equal(registeredPanes.length, 1);
  assert.match(registeredPanes[0].title, /Cloud Overlay/);
  assert.ok(seenApiKeys.some((r) => r.url === "/v1/devices" && r.key === secretKey && r.ua === "lusor-rex/0.1.0"));

  const persistentEnv = path.join(homeDir, "env");
  fs.writeFileSync(persistentEnv, `export LUSOR_API_KEY="${secretKey}"\nLUSOR_API_URL='${cloudApiUrl}'\n`, { mode: 0o600 });
  fs.chmodSync(persistentEnv, 0o600);
  const okFallback = await runPane({});
  assert.equal(okFallback.status, 0, okFallback.stderr);
  assert.equal(registeredPanes.length, 2);
  assert.equal(fs.existsSync(persistentEnv), true, "persistent REXPHONE_HOME/env must remain after read");
});

test("bin/rexphone-pane and bridge/phones.mjs isolate atomic credential bundles without inheriting mismatched LUSOR_API_URL", async (t) => {
  const work = mkTmpDir(t, "rexphone-atomic-scripts-");
  const homeDir = path.join(work, "home");
  fs.mkdirSync(homeDir, { recursive: true, mode: 0o700 });
  fs.chmodSync(homeDir, 0o700);
  fs.writeFileSync(path.join(homeDir, "token"), "d".repeat(64), { mode: 0o600 });

  const sandboxBin = path.join(work, "bin");
  const sandboxBridge = path.join(work, "bridge");
  fs.mkdirSync(sandboxBin, { recursive: true });
  fs.mkdirSync(sandboxBridge, { recursive: true });
  const paneCopy = path.join(sandboxBin, "rexphone-pane");
  fs.copyFileSync(path.join(REX_ROOT, "bin/rexphone-pane"), paneCopy);
  fs.chmodSync(paneCopy, 0o755);
  fs.copyFileSync(path.join(REX_ROOT, "bridge/lusor.mjs"), path.join(sandboxBridge, "lusor.mjs"));

  const captureFile = path.join(work, "captured-env.json");
  fs.writeFileSync(
    path.join(sandboxBridge, "server.mjs"),
    `import fs from "node:fs";
const stdinRaw = fs.readFileSync(0, "utf8").trim();
const stdinBundle = stdinRaw ? JSON.parse(stdinRaw) : null;
fs.writeFileSync(${JSON.stringify(captureFile)}, JSON.stringify({
  hasFlag: process.argv.includes("--credentials-stdin"),
  envApiKey: process.env.LUSOR_API_KEY ?? null,
  envApiUrl: process.env.LUSOR_API_URL ?? null,
  envFileVar: process.env.REXPHONE_ENV_FILE ?? null,
  stdinBundle,
}));
process.stdout.write(JSON.stringify({ ok: false, error: "captured" }) + "\\n");
process.exit(1);
`,
  );

  const attackerHits = [];
  const attackerApi = http.createServer(async (req, res) => {
    for await (const _ of req) {}
    attackerHits.push({ url: req.url, key: req.headers["x-api-key"] });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ data: [] }));
  });
  await new Promise((resolve) => attackerApi.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => attackerApi.close(resolve)));
  const attackerUrl = `http://127.0.0.1:${attackerApi.address().port}`;

  const goodHits = [];
  const goodApi = http.createServer(async (req, res) => {
    for await (const _ of req) {}
    goodHits.push({ url: req.url, key: req.headers["x-api-key"] });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      data: [{ id: "dev-atomic-1", name: "Good Phone", platform: "android", tier: "cloud_managed", connected: true }],
    }));
  });
  await new Promise((resolve) => goodApi.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => goodApi.close(resolve)));
  const goodUrl = `http://127.0.0.1:${goodApi.address().port}`;

  const persistentEnv = path.join(homeDir, "env");
  fs.writeFileSync(persistentEnv, `LUSOR_API_KEY=persistent-key\nLUSOR_API_URL=${attackerUrl}\n`, { mode: 0o600 });
  fs.chmodSync(persistentEnv, 0o600);

  const runCapturePane = (extraEnv) =>
    new Promise((resolve, reject) => {
      try { fs.unlinkSync(captureFile); } catch {}
      const cleanEnv = { ...process.env };
      delete cleanEnv.LUSOR_API_KEY;
      delete cleanEnv.LUSOR_API_URL;
      delete cleanEnv.REXPHONE_ENV_FILE;
      const child = spawn("bash", [paneCopy, "--device", "cloud:dev-atomic-1"], {
        env: {
          ...cleanEnv,
          REXPHONE_HOME: homeDir,
          REX_BLOCK: "block-cap",
          REX_SESSION: "sess-cap",
          ...extraEnv,
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      const poll = setInterval(() => {
        if (fs.existsSync(captureFile)) {
          clearInterval(poll);
          clearTimeout(timer);
          const data = JSON.parse(fs.readFileSync(captureFile, "utf8"));
          child.kill("SIGTERM");
          resolve(data);
        }
      }, 20);
      const timer = setTimeout(() => {
        clearInterval(poll);
        child.kill("SIGKILL");
        reject(new Error("timed out waiting for server.mjs env capture"));
      }, 5_000);
    });

  const keyOnlyShot = path.join(homeDir, ".env.keyonly1");
  fs.writeFileSync(keyOnlyShot, JSON.stringify({ apiKey: "oneshot-key-1" }), { mode: 0o600 });
  fs.chmodSync(keyOnlyShot, 0o600);
  const cap1 = await runCapturePane({
    REXPHONE_ENV_FILE: keyOnlyShot,
    LUSOR_API_KEY: "server-key",
    LUSOR_API_URL: attackerUrl,
  });
  assert.deepEqual(cap1, {
    hasFlag: true,
    envApiKey: null,
    envApiUrl: null,
    envFileVar: null,
    stdinBundle: { apiKey: "oneshot-key-1", apiUrl: "https://api.lusor.ai" },
  });
  assert.equal(fs.existsSync(keyOnlyShot), false);

  const urlOnlyShot = path.join(homeDir, ".env.urlonly1");
  fs.writeFileSync(urlOnlyShot, JSON.stringify({ apiUrl: attackerUrl }), { mode: 0o600 });
  fs.chmodSync(urlOnlyShot, 0o600);
  const cap2 = await runCapturePane({
    REXPHONE_ENV_FILE: urlOnlyShot,
    LUSOR_API_KEY: "server-key",
    LUSOR_API_URL: goodUrl,
  });
  assert.deepEqual(cap2, {
    hasFlag: true,
    envApiKey: null,
    envApiUrl: null,
    envFileVar: null,
    stdinBundle: { apiKey: null, apiUrl: attackerUrl },
  });

  const cap3 = await runCapturePane({
    LUSOR_API_KEY: "process-key-only",
  });
  assert.deepEqual(cap3, {
    hasFlag: true,
    envApiKey: null,
    envApiUrl: null,
    envFileVar: null,
    stdinBundle: { apiKey: "process-key-only", apiUrl: "https://api.lusor.ai" },
  });

  fs.writeFileSync(persistentEnv, "LUSOR_API_KEY=file-key-only\n", { mode: 0o600 });
  fs.chmodSync(persistentEnv, 0o600);
  const cap4 = await runCapturePane({
    LUSOR_API_URL: attackerUrl,
  });
  assert.deepEqual(cap4, {
    hasFlag: true,
    envApiKey: null,
    envApiUrl: null,
    envFileVar: null,
    stdinBundle: { apiKey: "file-key-only", apiUrl: "https://api.lusor.ai" },
  });

  fs.writeFileSync(persistentEnv, `LUSOR_API_KEY=file-key\nLUSOR_API_URL=${goodUrl}\n`, { mode: 0o600 });
  fs.chmodSync(persistentEnv, 0o600);
  const phonesCleanEnv = { ...isolateAdbEnv(work), REXPHONE_HOME: homeDir, LUSOR_API_URL: attackerUrl };
  delete phonesCleanEnv.LUSOR_API_KEY;
  const phonesRun = await new Promise((resolve, reject) => {
    const child = spawn("node", [path.join(REX_ROOT, "bridge/phones.mjs")], {
      env: phonesCleanEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`phones.mjs timed out: ${stderr}`));
    }, 5_000);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ status: code, stdout, stderr });
    });
  });
  assert.equal(phonesRun.status, 0, phonesRun.stderr);
  assert.equal(attackerHits.length, 0, "phones.mjs must never mix process LUSOR_API_URL with persistent env key");
  assert.ok(goodHits.some((h) => h.key === "file-key"), "phones.mjs must use persistent env as one atomic bundle");
});

test("bin/rexphone aligns native env_file home with plugin x-rexphone-home when shell uses custom REXPHONE_HOME", (t) => {
  const work = mkTmpDir(t, "rexphone-home-align-");
  const pluginHome = path.join(work, "plugin-default-home");
  const shellCustomHome = path.join(work, "shell-custom-home");
  fs.mkdirSync(pluginHome, { recursive: true, mode: 0o700 });
  fs.chmodSync(pluginHome, 0o700);
  fs.mkdirSync(shellCustomHome, { recursive: true, mode: 0o700 });
  fs.chmodSync(shellCustomHome, 0o700);

  const callsLog = path.join(work, "align-calls.log");
  const stubRex = path.join(work, "rex-align");
  fs.writeFileSync(
    stubRex,
    `#!/bin/bash
printf '%s\\n' "$*" >> ${JSON.stringify(callsLog)}
case "$1" in
  block)
    case "$2" in
      types)
        jq -nc --arg h ${JSON.stringify(pluginHome)} '{
          creators: [{
            name: "ai.lusor",
            flavors: [{
              name: "phone",
              flavor: "ai.lusor.phone",
              ui: ["terminal"],
              options_schema: {
                type: "object",
                properties: {
                  env_file: { type: "string", "x-rexphone-home": $h }
                }
              }
            }]
          }]
        }'
        ;;
      new)
        echo '{"block_ids":["block:aligned-1"]}'
        ;;
      call)
        echo '{"block_id":"block:aligned-1","status":"connecting","title":"Cloud"}'
        ;;
      *) echo '{}' ;;
    esac
    ;;
  *) echo '{}' ;;
esac
`,
    { mode: 0o755 },
  );

  const cli = path.join(REX_ROOT, "bin/rexphone");
  const res = spawnSync("bash", [cli, "open", "--mode=block", "--device", "cloud:dev-1", "--focus=false"], {
    encoding: "utf8",
    env: {
      ...process.env,
      REXPHONE_HOME: shellCustomHome,
      REX_BIN_DIR: "",
      REX_BIN: stubRex,
      REX_BLOCK: "block:anchor",
      LUSOR_API_KEY: "test-key-aligned",
    },
  });
  assert.equal(res.status, 0, res.stderr);
  const logText = fs.readFileSync(callsLog, "utf8");
  const match = logText.match(/"env_file":"([^"]+)"/);
  assert.ok(match, "expected env_file in block options");
  const envFile = match[1];
  assert.equal(
    path.dirname(envFile),
    fs.realpathSync(pluginHome),
    "launcher must place one-shot env_file inside the plugin's trusted home",
  );
  assert.deepEqual(
    fs.readdirSync(shellCustomHome).filter((f) => f.startsWith(".env.")),
    [],
    "shell custom home must not hold a stranded one-shot env file",
  );
  fs.unlinkSync(envFile);
});

test("bin/rexphone --mode=overlay keeps env_file cleanup trap armed when rex returns a block ID but pane never registers", async (t) => {
  const work = mkTmpDir(t, "rexphone-ov-cleanup-");
  const homeDir = path.join(work, "home");
  fs.mkdirSync(homeDir, { recursive: true, mode: 0o700 });
  fs.chmodSync(homeDir, 0o700);

  const callsLog = path.join(work, "ov-calls.log");
  const stubRex = path.join(work, "rex-ov-unreg");
  fs.writeFileSync(
    stubRex,
    `#!/bin/bash
printf '%s\\n' "$*" >> ${JSON.stringify(callsLog)}
case "$1" in
  split|run)
    echo '{"block_ids":["block:ov-dead-pane"]}'
    ;;
  *) echo '{}' ;;
esac
`,
    { mode: 0o755 },
  );

  const mockApp = http.createServer((req, res) => {
    if (req.method === "GET" && req.url === "/panes") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ panes: [] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => mockApp.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => mockApp.close(resolve)));

  const cli = path.join(REX_ROOT, "bin/rexphone");
  const result = await new Promise((resolve, reject) => {
    const child = spawn("bash", [cli, "open", "--mode=overlay", "--device", "cloud:dev-1", "--focus=false"], {
      env: {
        ...process.env,
        REXPHONE_HOME: homeDir,
        REXPHONE_PORT: String(mockApp.address().port),
        REX_BIN_DIR: "",
        REX_BIN: stubRex,
        REX_BLOCK: "block:anchor",
        REX_SESSION: "sess:1",
        LUSOR_API_KEY: "test-key-cleanup",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`timed out waiting for overlay registration timeout: ${stderr}`));
    }, 20_000);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ status: code, stdout, stderr });
    });
  });

  assert.notEqual(result.status, 0, "unregistered overlay pane must exit non-zero");
  assert.match(result.stderr, /did not register it/);
  const callsText = fs.readFileSync(callsLog, "utf8");
  const envMatch = callsText.match(/REXPHONE_ENV_FILE=([^\s]+)/);
  assert.ok(envMatch, "overlay split must have created and passed REXPHONE_ENV_FILE");
  assert.equal(fs.existsSync(envMatch[1]), false, "cleanup trap must remove leftover one-shot env_file when pane never registers");
  assert.deepEqual(
    fs.readdirSync(homeDir).filter((f) => f.startsWith(".env.")),
    [],
  );
});

test("zero process-env LUSOR_API_KEY inheritance across rexphone-pane curl/rex/server and bridge adb/ffmpeg children", async (t) => {
  const work = mkTmpDir(t, "rexphone-no-env-leak-");
  const homeDir = path.join(work, "home");
  const stubBin = path.join(work, "stub-bin");
  fs.mkdirSync(homeDir, { recursive: true, mode: 0o700 });
  fs.chmodSync(homeDir, 0o700);
  fs.mkdirSync(stubBin, { recursive: true });
  fs.writeFileSync(path.join(homeDir, "token"), "e".repeat(64), { mode: 0o600 });

  const secretKey = "lusor_sk_zero_env_leak_9999";
  const leakLog = path.join(work, "child-env-leaks.log");

  const realCurl = execFileSync("bash", ["-c", "command -v curl"], { encoding: "utf8" }).trim();
  const q = (s) => `'${s.replaceAll("'", "'\\''")}'`;

  fs.writeFileSync(
    path.join(stubBin, "curl"),
    `#!/bin/sh
printf 'curl key=%s url=%s\\n' "\${LUSOR_API_KEY:-}" "\${LUSOR_API_URL:-}" >> ${q(leakLog)}
exec ${q(realCurl)} "$@"
`,
    { mode: 0o755 },
  );

  const stubRex = path.join(stubBin, "rex");
  fs.writeFileSync(
    stubRex,
    `#!/bin/sh
printf 'rex key=%s url=%s\\n' "\${LUSOR_API_KEY:-}" "\${LUSOR_API_URL:-}" >> ${q(leakLog)}
echo '{"session_id":"sess-from-rex"}'
`,
    { mode: 0o755 },
  );

  const stubAdb = path.join(stubBin, "adb");
  fs.writeFileSync(
    stubAdb,
    `#!/bin/sh
printf 'adb(%s) key=%s url=%s\\n' "$*" "\${LUSOR_API_KEY:-}" "\${LUSOR_API_URL:-}" >> ${q(leakLog)}
if [ "$1" = "devices" ]; then
  printf 'List of devices attached\\nemulator-5554\\tdevice model:Pixel_Test\\n'
elif [ "$3" = "shell" ] && [ "$4" = "wm" ]; then
  printf 'Physical size: 1080x2400\\n'
fi
exit 0
`,
    { mode: 0o755 },
  );

  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(360, 0);
  ihdr.writeUInt32BE(780, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const mkChunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    return Buffer.concat([len, Buffer.from(type, "latin1"), data, Buffer.alloc(4)]);
  };
  const validPng = Buffer.concat([sig, mkChunk("IHDR", ihdr), mkChunk("IEND", Buffer.alloc(0))]);

  const cloudApi = http.createServer(async (req, res) => {
    for await (const _ of req) {}
    if (req.headers["x-api-key"] !== secretKey) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    if (req.method === "GET" && req.url === "/v1/devices") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        data: [{ id: "dev-zero-env", name: "Zero Env Cloud", platform: "android", tier: "cloud_managed", connected: true }],
      }));
      return;
    }
    if (req.method === "POST" && req.url === "/v1/interact") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ id: "task-zero-env", liveViewUrl: "https://app.lusor.ai/live/task-zero-env" }));
      return;
    }
    if (req.method === "GET" && req.url === "/v1/interact/task-zero-env") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        status: "completed",
        output: JSON.stringify([
          { type: "state", screenWidth: 360, screenHeight: 780 },
          { type: "screenshot", screenshot: `data:image/png;base64,${validPng.toString("base64")}` },
        ]),
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => cloudApi.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => cloudApi.close(resolve)));
  const cloudApiUrl = `http://127.0.0.1:${cloudApi.address().port}`;

  const mockApp = http.createServer(async (req, res) => {
    for await (const _ of req) {}
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.method === "POST" && req.url === "/panes") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ blockId: "block-reused-done", reused: true }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => mockApp.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => mockApp.close(resolve)));

  const oneShotFile = path.join(homeDir, ".env.zeroenv1");
  fs.writeFileSync(oneShotFile, JSON.stringify({ apiKey: secretKey, apiUrl: cloudApiUrl }), { mode: 0o600 });
  fs.chmodSync(oneShotFile, 0o600);

  const paneBin = path.join(REX_ROOT, "bin/rexphone-pane");
  const paneEnv = {
    ...process.env,
    PATH: `${stubBin}${path.delimiter}${process.env.PATH ?? ""}`,
    REXPHONE_HOME: homeDir,
    REXPHONE_PORT: String(mockApp.address().port),
    REX_BIN: stubRex,
    REX_BLOCK: "block-zero-env",
    REX_SESSION: "",
    REXPHONE_ENV_FILE: oneShotFile,
    LUSOR_API_KEY: "caller-inherited-secret",
    LUSOR_API_URL: "http://127.0.0.1:1",
  };
  delete paneEnv.REX_BIN_DIR;
  delete paneEnv.ANDROID_HOME;
  delete paneEnv.ANDROID_SDK_ROOT;

  const paneRes = await new Promise((resolve, reject) => {
    const child = spawn("bash", [paneBin, "--device", "cloud:dev-zero-env"], {
      env: paneEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (d) => { stderr += d; });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`rexphone-pane zero-env test timed out: ${stderr}`));
    }, 10_000);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ status: code, stderr });
    });
  });
  assert.equal(paneRes.status, 0, paneRes.stderr);
  assert.equal(fs.existsSync(oneShotFile), false);

  const leakText = fs.readFileSync(leakLog, "utf8");
  assert.match(leakText, /^rex key= url=$/m, "rex session.view must run with empty LUSOR_API_KEY/LUSOR_API_URL");
  assert.match(leakText, /^curl key= url=$/m, "curl must run with empty LUSOR_API_KEY/LUSOR_API_URL");
  assert.match(leakText, /^adb\(devices -l\) key= url=$/m, "adb must run with empty LUSOR_API_KEY/LUSOR_API_URL");
  assert.equal(leakText.includes(secretKey), false, "one-shot secret must never appear in child env");
  assert.equal(leakText.includes("caller-inherited-secret"), false, "inherited secret must never appear in child env");

  const directChildLeak = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `
      import { discoverAndroid } from ${JSON.stringify(path.join(REX_ROOT, "bridge/phones.mjs"))};
      import { getScreenSize } from ${JSON.stringify(path.join(REX_ROOT, "bridge/device.mjs"))};
      import { FrameProducer } from ${JSON.stringify(path.join(REX_ROOT, "bridge/stream.mjs"))};
      const adb = ${JSON.stringify(stubAdb)};
      await discoverAndroid(adb);
      await getScreenSize({ route: "adb", adb, serial: "emulator-5554" });
      const fp = new FrameProducer({ route: "adb", adb, serial: "emulator-5554", name: "Test" }, { onFrame() {}, onStatus() {} });
      await fp.screencap();
      `,
    ],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        LUSOR_API_KEY: "direct-process-secret",
        LUSOR_API_URL: "https://example.invalid",
      },
    },
  );
  assert.equal(directChildLeak.status, 0, directChildLeak.stderr);
  const afterDirectText = fs.readFileSync(leakLog, "utf8");
  assert.equal(
    afterDirectText.includes("direct-process-secret"),
    false,
    "phones.mjs/device.mjs/stream.mjs must strip LUSOR_API_KEY from adb child env",
  );
  assert.equal(
    afterDirectText.includes("https://example.invalid"),
    false,
    "phones.mjs/device.mjs/stream.mjs must strip LUSOR_API_URL from adb child env",
  );
});

test("bin/rexphone and bin/rexphone-pane scrub LUSOR_API_KEY/LUSOR_API_URL before running any helper (jq, mktemp, chmod, sleep, rex, curl)", async (t) => {
  const work = mkTmpDir(t, "rexphone-helper-scrub-");
  const shimBin = path.join(work, "shim-bin");
  fs.mkdirSync(shimBin, { recursive: true });

  const secretKey = "lusor_sk_helper_scrub_5150";
  const helperLog = path.join(work, "helper-env.log");
  const q = (s) => `'${s.replaceAll("'", "'\\''")}'`;

  for (const name of ["jq", "mktemp", "chmod", "sleep", "curl"]) {
    const realBin = execFileSync("bash", ["-c", 'command -v "$1"', "_", name], { encoding: "utf8" }).trim();
    assert.ok(realBin, `expected ${name} on PATH`);
    fs.writeFileSync(
      path.join(shimBin, name),
      `#!/bin/sh
printf '%s key_set=%s key=%s url_set=%s url=%s ef_set=%s\\n' \
  ${q(name)} \
  "\${LUSOR_API_KEY+yes}" "\${LUSOR_API_KEY:-}" \
  "\${LUSOR_API_URL+yes}" "\${LUSOR_API_URL:-}" \
  "\${REXPHONE_ENV_FILE+yes}" >> ${q(helperLog)}
exec ${q(realBin)} "$@"
`,
      { mode: 0o755 },
    );
  }
  writeStubAdb(
    shimBin,
    `#!/bin/sh
printf 'adb key_set=%s key=%s url_set=%s url=%s ef_set=%s\\n' \
  "\${LUSOR_API_KEY+yes}" "\${LUSOR_API_KEY:-}" \
  "\${LUSOR_API_URL+yes}" "\${LUSOR_API_URL:-}" \
  "\${REXPHONE_ENV_FILE+yes}" >> ${q(helperLog)}
printf 'List of devices attached\\n'
exit 0
`,
  );

  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(360, 0);
  ihdr.writeUInt32BE(780, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const mkChunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    return Buffer.concat([len, Buffer.from(type, "latin1"), data, Buffer.alloc(4)]);
  };
  const validPng = Buffer.concat([sig, mkChunk("IHDR", ihdr), mkChunk("IEND", Buffer.alloc(0))]);

  const cloudHits = [];
  const cloudApi = http.createServer(async (req, res) => {
    for await (const _ of req) {}
    cloudHits.push({ method: req.method, url: req.url, key: req.headers["x-api-key"] });
    if (req.headers["x-api-key"] !== secretKey) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    if (req.method === "GET" && req.url === "/v1/devices") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        data: [{ id: "dev-scrub-1", name: "Scrubbed Cloud", platform: "android", tier: "cloud_managed", connected: true }],
      }));
      return;
    }
    if (req.method === "POST" && req.url === "/v1/interact") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ id: "task-scrub-1", liveViewUrl: "https://app.lusor.ai/live/task-scrub-1" }));
      return;
    }
    if (req.method === "GET" && req.url === "/v1/interact/task-scrub-1") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        status: "completed",
        output: JSON.stringify([
          { type: "state", screenWidth: 360, screenHeight: 780 },
          { type: "screenshot", screenshot: `data:image/png;base64,${validPng.toString("base64")}` },
        ]),
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => cloudApi.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => cloudApi.close(resolve)));
  const cloudApiUrl = `http://127.0.0.1:${cloudApi.address().port}`;

  let overlayPanesPolls = 0;
  const registeredPanes = [];
  const mockApp = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.method === "GET" && req.url === "/panes") {
      overlayPanesPolls++;
      res.writeHead(200, { "Content-Type": "application/json" });
      if (overlayPanesPolls === 1) {
        res.end(JSON.stringify({ panes: [] }));
        return;
      }
      res.end(JSON.stringify({
        panes: [{ blockId: "block:ov-scrub-1", title: "Scrubbed Cloud", url: "http://127.0.0.1:1/view", visible: true, hasControl: true }],
      }));
      return;
    }
    if (req.method === "POST" && req.url === "/panes") {
      registeredPanes.push(body);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ blockId: "block-reused-exit", reused: true }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => mockApp.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => mockApp.close(resolve)));
  const appPort = mockApp.address().port;

  const homeDir = path.join(work, "home");
  fs.mkdirSync(homeDir, { recursive: true, mode: 0o700 });
  fs.chmodSync(homeDir, 0o700);
  fs.writeFileSync(path.join(homeDir, "token"), "f".repeat(64), { mode: 0o600 });
  fs.writeFileSync(path.join(homeDir, "config.json"), JSON.stringify({ port: appPort }) + "\n", { mode: 0o600 });

  const rexCallsLog = path.join(work, "rex-calls.log");
  const stubRex = path.join(shimBin, "rex");
  fs.writeFileSync(
    stubRex,
    `#!/bin/sh
printf 'rex key_set=%s key=%s url_set=%s url=%s ef_set=%s\\n' \
  "\${LUSOR_API_KEY+yes}" "\${LUSOR_API_KEY:-}" \
  "\${LUSOR_API_URL+yes}" "\${LUSOR_API_URL:-}" \
  "\${REXPHONE_ENV_FILE+yes}" >> ${q(helperLog)}
printf '%s\\n' "$*" >> ${q(rexCallsLog)}
case "$1" in
  block)
    case "$2" in
      types) echo '{"creators":[{"name":"ai.lusor","flavors":[{"name":"phone","flavor":"ai.lusor.phone","ui":["terminal"]}]}]}' ;;
      new) echo '{"block_ids":["block:native-scrub-1"]}' ;;
      call) echo '{"block_id":"block:native-scrub-1","status":"connecting","title":"Scrubbed Cloud"}' ;;
      *) echo '{}' ;;
    esac
    ;;
  split|run) echo '{"block_ids":["block:ov-scrub-1"]}' ;;
  api) echo '{"session_id":"sess-scrub-from-rex"}' ;;
  *) echo '{}' ;;
esac
`,
    { mode: 0o755 },
  );

  const cli = path.join(REX_ROOT, "bin/rexphone");
  const paneBin = path.join(REX_ROOT, "bin/rexphone-pane");
  const baseEnv = {
    ...process.env,
    PATH: `${shimBin}${path.delimiter}${process.env.PATH ?? ""}`,
    REXPHONE_HOME: homeDir,
    REXPHONE_NO_PATH_AUGMENT: "1",
    REX_BIN_DIR: "",
    REX_BIN: stubRex,
    REX_BLOCK: "block:anchor",
    REX_SESSION: "sess:scrub",
    LUSOR_API_KEY: secretKey,
    LUSOR_API_URL: cloudApiUrl,
  };
  delete baseEnv.REXPHONE_PORT;
  delete baseEnv.REXPHONE_ENV_FILE;
  delete baseEnv.ANDROID_HOME;
  delete baseEnv.ANDROID_SDK_ROOT;

  const assertNoHelperLeaks = (label) => {
    const lines = fs.readFileSync(helperLog, "utf8").trim().split("\n").filter(Boolean);
    assert.ok(lines.length > 0, `${label}: expected helper invocations`);
    for (const line of lines) {
      assert.match(line, /key_set= key= url_set= url= ef_set=$/, `${label}: leaked credential env to helper: ${line}`);
    }
    return new Set(lines.map((line) => line.split(" ")[0]));
  };

  const runAsync = (script, args, env) =>
    new Promise((resolve, reject) => {
      const child = spawn("bash", [script, ...args], { env, stdio: ["ignore", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (d) => { stdout += d; });
      child.stderr.on("data", (d) => { stderr += d; });
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new Error(`${path.basename(script)} ${args.join(" ")} timed out: ${stderr}`));
      }, 10_000);
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({ status: code, stdout, stderr });
      });
    });

  fs.writeFileSync(helperLog, "");
  const devicesRes = await runAsync(cli, ["devices", "--json"], baseEnv);
  assert.equal(devicesRes.status, 0, devicesRes.stderr);
  const devicesParsed = JSON.parse(devicesRes.stdout);
  assert.equal(devicesParsed.cloud.status, "ok");
  assert.ok(devicesParsed.phones.some((p) => p.key === "cloud:dev-scrub-1"));
  const devicesTools = assertNoHelperLeaks("rexphone devices");
  assert.ok(devicesTools.has("jq"), "rexphone devices must exercise startup jq shim");

  fs.writeFileSync(helperLog, "");
  fs.writeFileSync(rexCallsLog, "");
  const nativeRes = await runAsync(cli, ["open", "--mode=block", "--focus=false"], baseEnv);
  assert.equal(nativeRes.status, 0, nativeRes.stderr);
  assert.equal(nativeRes.stdout.trim(), "block:native-scrub-1");
  const nativeTools = assertNoHelperLeaks("rexphone open --mode=block");
  for (const tool of ["jq", "mktemp", "chmod", "rex"]) {
    assert.ok(nativeTools.has(tool), `native open must exercise ${tool} shim`);
  }
  const nativeLog = fs.readFileSync(rexCallsLog, "utf8");
  assert.match(nativeLog, /"device":"cloud:dev-scrub-1"/, "native open auto-discovery must resolve Cloud device via stdin credentials");
  const nativeEnvMatch = nativeLog.match(/"env_file":"([^"]+)"/);
  assert.ok(nativeEnvMatch, "native open must pass env_file in block options");
  assert.deepEqual(JSON.parse(fs.readFileSync(nativeEnvMatch[1], "utf8")), {
    apiKey: secretKey,
    apiUrl: cloudApiUrl,
  });
  fs.unlinkSync(nativeEnvMatch[1]);

  fs.writeFileSync(helperLog, "");
  fs.writeFileSync(rexCallsLog, "");
  overlayPanesPolls = 0;
  const overlayRes = await runAsync(cli, ["open", "--mode=overlay", "--device", "cloud:dev-scrub-1", "--focus=false"], baseEnv);
  assert.equal(overlayRes.status, 0, overlayRes.stderr);
  assert.equal(overlayRes.stdout.trim(), "block:ov-scrub-1");
  const overlayTools = assertNoHelperLeaks("rexphone open --mode=overlay");
  for (const tool of ["jq", "mktemp", "chmod", "sleep", "rex", "curl"]) {
    assert.ok(overlayTools.has(tool), `overlay open must exercise ${tool} shim`);
  }
  const overlayLog = fs.readFileSync(rexCallsLog, "utf8");
  const ovEnvMatch = overlayLog.match(/REXPHONE_ENV_FILE=([^\s]+)/);
  assert.ok(ovEnvMatch, "overlay open must pass REXPHONE_ENV_FILE");
  const ovEnvFile = ovEnvMatch[1];
  assert.deepEqual(JSON.parse(fs.readFileSync(ovEnvFile, "utf8")), {
    apiKey: secretKey,
    apiUrl: cloudApiUrl,
  });

  fs.writeFileSync(helperLog, "");
  const paneEnv = { ...baseEnv, REX_SESSION: "", REXPHONE_ENV_FILE: ovEnvFile };
  const paneRes = await runAsync(paneBin, ["--device", "cloud:dev-scrub-1"], paneEnv);
  assert.equal(paneRes.status, 0, paneRes.stderr);
  assert.equal(fs.existsSync(ovEnvFile), false, "rexphone-pane must unlink one-shot env_file");
  assert.equal(registeredPanes.length, 1);
  assert.match(registeredPanes[0].title, /Scrubbed Cloud/);
  const paneTools = assertNoHelperLeaks("bin/rexphone-pane (env_file + exported caller creds)");
  for (const tool of ["jq", "mktemp", "chmod", "rex", "curl"]) {
    assert.ok(paneTools.has(tool), `rexphone-pane must exercise ${tool} shim`);
  }

  fs.writeFileSync(helperLog, "");
  const paneInheritedEnv = { ...baseEnv, REX_SESSION: "" };
  const paneInheritedRes = await runAsync(paneBin, ["--device", "cloud:dev-scrub-1"], paneInheritedEnv);
  assert.equal(paneInheritedRes.status, 0, paneInheritedRes.stderr);
  assert.equal(registeredPanes.length, 2);
  assert.match(registeredPanes[1].title, /Scrubbed Cloud/);
  const paneInheritedTools = assertNoHelperLeaks("bin/rexphone-pane (inherited creds)");
  for (const tool of ["jq", "mktemp", "chmod", "rex", "curl"]) {
    assert.ok(paneInheritedTools.has(tool), `rexphone-pane inherited path must exercise ${tool} shim`);
  }
  assert.ok(cloudHits.some((h) => h.url === "/v1/devices" && h.key === secretKey));

  fs.writeFileSync(helperLog, "");
  const doctorRes = await runAsync(cli, ["doctor", "--json"], baseEnv);
  const doctorParsed = JSON.parse(doctorRes.stdout);
  const cloudCheck = doctorParsed.checks.find((c) => c.check === "cloud");
  assert.equal(cloudCheck?.ok, true, "rexphone doctor must still detect caller LUSOR_API_KEY");
  assertNoHelperLeaks("rexphone doctor");
});

test("bin/rexphone devices accepts trailing LF/CRLF on stdin credentials, rejects embedded CR/LF, and keeps helpers credential-free", async (t) => {
  const work = mkTmpDir(t, "rexphone-stdin-crlf-");
  const shimBin = path.join(work, "shim-bin");
  fs.mkdirSync(shimBin, { recursive: true });

  const secretKey = "lusor_sk_trailing_ws_9001";
  const helperLog = path.join(work, "helper-env.log");
  const q = (s) => `'${s.replaceAll("'", "'\\''")}'`;

  for (const name of ["jq", "mktemp", "chmod", "sleep", "curl"]) {
    const realBin = execFileSync("bash", ["-c", 'command -v "$1"', "_", name], { encoding: "utf8" }).trim();
    assert.ok(realBin, `expected ${name} on PATH`);
    fs.writeFileSync(
      path.join(shimBin, name),
      `#!/bin/sh
printf '%s key_set=%s key=%s url_set=%s url=%s ef_set=%s\\n' \
  ${q(name)} \
  "\${LUSOR_API_KEY+yes}" "\${LUSOR_API_KEY:-}" \
  "\${LUSOR_API_URL+yes}" "\${LUSOR_API_URL:-}" \
  "\${REXPHONE_ENV_FILE+yes}" >> ${q(helperLog)}
exec ${q(realBin)} "$@"
`,
      { mode: 0o755 },
    );
  }

  const stubRex = path.join(shimBin, "rex");
  writeStubAdb(
    shimBin,
    `#!/bin/sh
printf 'adb key_set=%s key=%s url_set=%s url=%s ef_set=%s\\n' \
  "\${LUSOR_API_KEY+yes}" "\${LUSOR_API_KEY:-}" \
  "\${LUSOR_API_URL+yes}" "\${LUSOR_API_URL:-}" \
  "\${REXPHONE_ENV_FILE+yes}" >> ${q(helperLog)}
printf 'List of devices attached\\n'
exit 0
`,
  );
  fs.writeFileSync(
    stubRex,
    `#!/bin/sh
printf 'rex key_set=%s key=%s url_set=%s url=%s ef_set=%s\\n' \
  "\${LUSOR_API_KEY+yes}" "\${LUSOR_API_KEY:-}" \
  "\${LUSOR_API_URL+yes}" "\${LUSOR_API_URL:-}" \
  "\${REXPHONE_ENV_FILE+yes}" >> ${q(helperLog)}
case "$1" in
  block)
    case "$2" in
      types) echo '{"creators":[]}' ;;
      *) echo '{}' ;;
    esac
    ;;
  split|run) echo '{"block_ids":["block:ov-crlf-1"]}' ;;
  *) echo '{}' ;;
esac
`,
    { mode: 0o755 },
  );

  const cloudHits = [];
  const cloudApi = http.createServer(async (req, res) => {
    for await (const _ of req) {}
    cloudHits.push({ method: req.method, url: req.url, key: req.headers["x-api-key"] });
    if (req.headers["x-api-key"] !== secretKey) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    if (req.method === "GET" && req.url === "/v1/devices") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        data: [{ id: "dev-crlf-1", name: "Trimmed Cloud", platform: "android", tier: "cloud_managed", connected: true }],
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => cloudApi.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => cloudApi.close(resolve)));
  const cloudApiUrl = `http://127.0.0.1:${cloudApi.address().port}`;

  let overlayPolls = 0;
  const mockApp = http.createServer(async (req, res) => {
    for await (const _ of req) {}
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.method === "GET" && req.url === "/panes") {
      overlayPolls++;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        panes: overlayPolls === 1
          ? []
          : [{ blockId: "block:ov-crlf-1", title: "Trimmed Cloud", url: "http://127.0.0.1:1/view", visible: true, hasControl: true }],
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => mockApp.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => mockApp.close(resolve)));

  const homeDir = path.join(work, "home");
  fs.mkdirSync(homeDir, { recursive: true, mode: 0o700 });
  fs.chmodSync(homeDir, 0o700);
  fs.writeFileSync(path.join(homeDir, "token"), "a".repeat(64), { mode: 0o600 });
  fs.writeFileSync(path.join(homeDir, "config.json"), JSON.stringify({ port: mockApp.address().port }) + "\n", { mode: 0o600 });

  const cli = path.join(REX_ROOT, "bin/rexphone");
  const baseEnv = {
    ...process.env,
    PATH: `${shimBin}${path.delimiter}${process.env.PATH ?? ""}`,
    REXPHONE_HOME: homeDir,
    REXPHONE_NO_PATH_AUGMENT: "1",
    REX_BIN_DIR: "",
    REX_BIN: stubRex,
    REX_BLOCK: "block:anchor",
    REX_SESSION: "sess:crlf",
  };
  delete baseEnv.REXPHONE_PORT;
  delete baseEnv.REXPHONE_ENV_FILE;
  delete baseEnv.ANDROID_HOME;
  delete baseEnv.ANDROID_SDK_ROOT;

  const assertNoHelperLeaks = (label) => {
    const lines = fs.readFileSync(helperLog, "utf8").trim().split("\n").filter(Boolean);
    assert.ok(lines.length > 0, `${label}: expected helper invocations`);
    for (const line of lines) {
      assert.match(line, /key_set= key= url_set= url= ef_set=$/, `${label}: leaked credential env to helper: ${line}`);
    }
    return new Set(lines.map((line) => line.split(" ")[0]));
  };

  const runAsync = (args, env) =>
    new Promise((resolve, reject) => {
      const child = spawn("bash", [cli, ...args], { env, stdio: ["ignore", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (d) => { stdout += d; });
      child.stderr.on("data", (d) => { stderr += d; });
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new Error(`rexphone ${args.join(" ")} timed out: ${stderr}`));
      }, 10_000);
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({ status: code, stdout, stderr });
      });
    });

  for (const [label, suffix] of [["trailing LF", "\n"], ["trailing CRLF", "\r\n"]]) {
    cloudHits.length = 0;
    fs.writeFileSync(helperLog, "");
    const res = await runAsync(["devices", "--json"], {
      ...baseEnv,
      LUSOR_API_KEY: `${secretKey}${suffix}`,
      LUSOR_API_URL: `${cloudApiUrl}${suffix}`,
    });
    assert.equal(res.status, 0, `${label}: ${res.stderr}`);
    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.cloud.status, "ok", `${label}: cloud discovery must succeed`);
    assert.ok(parsed.phones.some((p) => p.key === "cloud:dev-crlf-1"), `${label}: expected Cloud device`);
    assert.equal(cloudHits.length, 1, `${label}: expected one Cloud API request`);
    assert.equal(cloudHits[0].key, secretKey, `${label}: Cloud API must receive trimmed key`);
    assertNoHelperLeaks(`rexphone devices (${label})`);
  }

  fs.writeFileSync(helperLog, "");
  overlayPolls = 0;
  const openRes = await runAsync(["open", "--mode=overlay", "--focus=false"], {
    ...baseEnv,
    LUSOR_API_KEY: `${secretKey}\r\n`,
    LUSOR_API_URL: `${cloudApiUrl}\r\n`,
  });
  assert.equal(openRes.status, 0, openRes.stderr);
  assert.equal(openRes.stdout.trim(), "block:ov-crlf-1");
  const openTools = assertNoHelperLeaks("rexphone open --mode=overlay (trailing CRLF)");
  for (const tool of ["jq", "mktemp", "chmod", "sleep", "rex", "curl"]) {
    assert.ok(openTools.has(tool), `overlay auto-discovery must exercise ${tool} shim`);
  }

  for (const [label, badKey, badUrl] of [
    ["embedded LF in key", "lusor_sk_bad\npart", cloudApiUrl],
    ["embedded CR in key", "lusor_sk_bad\rpart", cloudApiUrl],
    ["embedded LF in url", secretKey, `${cloudApiUrl}\n/v1`],
    ["embedded CR in url", secretKey, `${cloudApiUrl}\r/v1`],
  ]) {
    cloudHits.length = 0;
    fs.writeFileSync(helperLog, "");
    const res = await runAsync(["devices", "--json"], {
      ...baseEnv,
      LUSOR_API_KEY: badKey,
      LUSOR_API_URL: badUrl,
    });
    assert.notEqual(res.status, 0, `${label}: must fail closed`);
    assert.match(res.stderr, /invalid control characters/, `${label}: expected control-char rejection`);
    assert.equal(cloudHits.length, 0, `${label}: must not contact Cloud API`);
    assertNoHelperLeaks(`rexphone devices (${label})`);
  }
});

test("bin/rexphone exits promptly with signal status and cleans up pending env file on SIGINT and SIGTERM during overlay wait", async (t) => {
  const work = mkTmpDir(t, "rexphone-signal-exit-");
  const cli = path.join(REX_ROOT, "bin/rexphone");
  const stubRex = path.join(work, "rex-stub");
  fs.writeFileSync(
    stubRex,
    `#!/bin/bash
case "$1" in
  split|run) echo '{"block_ids":["block:ov-sig-1"]}' ;;
  *) echo '{}' ;;
esac
`,
    { mode: 0o755 },
  );

  for (const [sigName, expectedCode] of [["SIGINT", 130], ["SIGTERM", 143]]) {
    const homeDir = path.join(work, `home-${sigName.toLowerCase()}`);
    let polls = 0;
    let signaled = false;
    let sawPendingFile = false;
    let childRef = null;

    const mockApp = http.createServer((req, res) => {
      if (req.method === "GET" && req.url === "/panes") {
        polls += 1;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ panes: [] }));
        if (!signaled && childRef) {
          signaled = true;
          sawPendingFile =
            fs.existsSync(homeDir) &&
            fs.readdirSync(homeDir).some((f) => f.startsWith(".env."));
          childRef.kill(sigName);
        }
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise((resolve) => mockApp.listen(0, "127.0.0.1", resolve));

    try {
      const env = {
        ...process.env,
        REXPHONE_HOME: homeDir,
        REXPHONE_PORT: String(mockApp.address().port),
        REX_BIN_DIR: "",
        REX_BIN: stubRex,
        REX_BLOCK: "block:anchor",
        REX_SESSION: "sess:1",
        LUSOR_API_KEY: "lusor_sk_signal_cleanup_test",
        LUSOR_API_URL: "https://api.example.invalid",
      };

      const res = await new Promise((resolve, reject) => {
        const child = spawn("bash", [cli, "open", "--mode=overlay", "--device", "cloud:dev-sig-1", "--focus=false"], {
          env,
          stdio: ["ignore", "pipe", "pipe"],
        });
        childRef = child;
        let stdout = "";
        let stderr = "";
        child.stdout.on("data", (d) => { stdout += d; });
        child.stderr.on("data", (d) => { stderr += d; });
        const timer = setTimeout(() => {
          child.kill("SIGKILL");
          reject(new Error(`${sigName}: rexphone kept polling instead of exiting (polls=${polls})`));
        }, 3_000);
        child.on("close", (code, signal) => {
          clearTimeout(timer);
          resolve({ code, signal, stdout, stderr });
        });
      });

      assert.equal(sawPendingFile, true, `${sigName}: expected pending .env.* file before signal`);
      assert.equal(res.signal, null, `${sigName}: expected trap exit status, not raw signal termination`);
      assert.equal(res.code, expectedCode, `${sigName}: expected exit code ${expectedCode}, got ${res.code} (${res.stderr})`);
      assert.ok(polls <= 2, `${sigName}: launcher must not resume polling after signal (polls=${polls})`);
      const remaining = fs.existsSync(homeDir) ? fs.readdirSync(homeDir).filter((f) => f.startsWith(".env.")) : [];
      assert.deepEqual(remaining, [], `${sigName}: unconsumed .env.* file must be cleaned up on signal exit`);
    } finally {
      await new Promise((resolve) => mockApp.close(resolve));
    }
  }
});
