import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROAM_ROOT = fileURLToPath(new URL("..", import.meta.url));
const PKG_ROOT = fileURLToPath(new URL("../..", import.meta.url));

function readText(base: string, rel: string): string {
  return readFileSync(join(base, rel), "utf8");
}

function readJson(base: string, rel: string): Record<string, unknown> {
  return JSON.parse(readText(base, rel)) as Record<string, unknown>;
}

describe("Pi Roam plugin contract and packaging", () => {
  it("matches Pi Roam 1.10.0 plugin.json manifest requirements", () => {
    const manifest = readJson(ROAM_ROOT, "plugin.json");
    assert.equal(manifest.$schema, "https://pi.dev/schemas/pi-roam-plugin.schema.json");
    assert.equal(manifest.name, "lusor.phone-use");
    assert.equal(manifest.version, "0.5.1");
    assert.equal(manifest.title, "Lusor Phone Use");
    assert.equal(typeof manifest.description, "string");
    assert.ok((manifest.description as string).length > 10);
    assert.ok((manifest.description as string).length <= 600);
    assert.equal(manifest.icon, "apps");
    assert.deepEqual(manifest.requires, ["pi.harness", "pi.secrets", "pi.shell-env"]);
  });

  it("declares matching plugin maker in plugin.ts", () => {
    const source = readText(ROAM_ROOT, "plugin.ts");
    assert.ok(source.includes('export const lusorPlugin = plugin("lusor.phone-use");'));
  });

  it("ships inside @lusor/pi-phone-use without a nested package.json and exports only ./roam/contract", () => {
    assert.equal(existsSync(join(ROAM_ROOT, "package.json")), false);

    const pkg = readJson(PKG_ROOT, "package.json");
    const manifest = readJson(ROAM_ROOT, "plugin.json");
    assert.equal(pkg.name, "@lusor/pi-phone-use");
    assert.equal(pkg.version, manifest.version);
    assert.equal(pkg.license, "MIT");
    assert.equal(pkg.type, "module");

    const chord = pkg.chord as Record<string, unknown>;
    assert.deepEqual(chord, { plugins: ["roam"] });

    assert.deepEqual(pkg.exports, { "./roam/contract": "./roam/contract.ts" });

    const files = pkg.files as string[];
    assert.ok(files.includes("roam"));

    const peers = pkg.peerDependencies as Record<string, string>;
    assert.equal(peers["@earendil-works/pi-roam"], "^1.10.0");

    const peerMeta = pkg.peerDependenciesMeta as Record<string, Record<string, unknown>>;
    assert.deepEqual(peerMeta["@earendil-works/pi-roam"], { optional: true });

    const deps = (pkg.dependencies ?? {}) as Record<string, string>;
    assert.equal(deps["@earendil-works/pi-roam"], undefined);
    assert.equal(deps.react, undefined);

    const devDeps = (pkg.devDependencies ?? {}) as Record<string, string>;
    assert.equal(devDeps["@earendil-works/pi-roam"], undefined);

    const contractSource = readText(ROAM_ROOT, "contract.ts");
    const ownSource = readText(ROAM_ROOT, "own.ts");
    const serverSource = readText(ROAM_ROOT, "server.ts");
    const webSource = readText(ROAM_ROOT, "web.tsx");
    assert.equal(contractSource.includes("LusorCloudConfig"), false);
    assert.equal(contractSource.includes("LusorLiveView"), false);
    assert.ok(ownSource.includes('export const LusorCloudConfig = lusorPlugin.remote("cloud-settings"'));
    assert.ok(ownSource.includes('export const LusorLiveView = lusorPlugin.remote(\n  "live-view-session"'));
    assert.ok(serverSource.includes('const LusorCloudConfigValue = lusorPlugin.thingValue(LusorToolsKind, "cloud-config"'));
    assert.ok(serverSource.includes('lusorPlugin.id("live-view-csp")'));
    assert.ok(webSource.includes('lusorWeb.sidePart<undefined>("live-view")'));
  });

  it("keeps browser-bundled files free of node:* imports", () => {
    for (const file of ["contract.ts", "plugin.ts", "messages.ts", "own.ts", "live-tracker.ts", "web.tsx", "live-view-pane.tsx"]) {
      const source = readText(ROAM_ROOT, file);
      assert.equal(/from\s+["']node:/.test(source), false, `${file} must not import node:* modules`);
    }
  });

  it("assigns unique Chord contract names across every lusorPlugin registration in roam/", () => {
    const entries = readdirSync(ROAM_ROOT).filter((name) => name.endsWith(".ts") || name.endsWith(".tsx"));
    const registrations: { name: string; file: string; kind: string }[] = [];
    const singleArgCall =
      /\blusorPlugin\.(remote|local|thing|kind|kindName|store|registry|id|table|document|job|workspace|interface|request)\s*\(\s*["']([^"']+)["']/g;
    const thingValueCall = /\blusorPlugin\.thingValue\s*\(\s*[^,]+,\s*["']([^"']+)["']/g;

    for (const file of entries) {
      const source = readText(ROAM_ROOT, file);
      for (const match of source.matchAll(singleArgCall)) {
        const kind = match[1]!;
        const name = match[2]!;
        registrations.push({ name, file, kind });
        if (kind === "thing") {
          registrations.push({ name: `${name}.kind`, file, kind: "thingServer" });
        }
      }
      for (const match of source.matchAll(thingValueCall)) {
        registrations.push({ name: match[1]!, file, kind: "thingValue" });
      }
    }

    assert.ok(registrations.length >= 6, `Expected at least 6 registrations, found ${registrations.length}`);
    const seen = new Map<string, { file: string; kind: string }>();
    for (const reg of registrations) {
      const previous = seen.get(reg.name);
      assert.equal(
        previous,
        undefined,
        `Duplicate Chord contract name "${reg.name}": ${previous?.file} (${previous?.kind}) and ${reg.file} (${reg.kind})`,
      );
      seen.set(reg.name, { file: reg.file, kind: reg.kind });
    }
  });

  it("keeps roam/ source files free of external package imports and forbidden module globals", () => {
    const entries = readdirSync(ROAM_ROOT).filter((name) => name.endsWith(".ts") || name.endsWith(".tsx"));
    assert.ok(entries.length >= 13);
    for (const file of entries) {
      const source = readText(ROAM_ROOT, file);
      for (const match of source.matchAll(/from\s+["']([^"']+)["']/g)) {
        const spec = match[1]!;
        const allowed =
          spec.startsWith("./") ||
          spec.startsWith("node:") ||
          spec.startsWith("@earendil-works/pi-roam/v1") ||
          (file.endsWith(".tsx") && spec === "react");
        assert.equal(allowed, true, `${file} imports disallowed specifier: ${spec}`);
      }
      assert.equal(source.includes("import.meta"), false, `${file} must not use import.meta`);
      assert.equal(source.includes("__dirname"), false, `${file} must not use __dirname`);
      assert.equal(source.includes("__filename"), false, `${file} must not use __filename`);
      assert.equal(source.includes("app.lusor.ai/phones"), false, `${file} must not link to /phones`);
    }
  });

  it("keeps README, CHANGELOG, messages, and docs/guide.md valid and free of em/en dashes or /phones links", () => {
    const manifest = readJson(ROAM_ROOT, "plugin.json");
    const readme = readText(ROAM_ROOT, "README.md");
    const readmeLines = readme.split(/\r?\n/);
    assert.equal(readmeLines[0], `# ${manifest.title as string}`);
    const firstParagraph = readmeLines.slice(1).find((line) => line.trim().length > 0);
    assert.ok(firstParagraph !== undefined);
    assert.equal(firstParagraph.startsWith("#"), false);

    const changelog = readText(ROAM_ROOT, "CHANGELOG.md");
    assert.ok(changelog.includes(`## [${manifest.version as string}]`));

    const guide = readText(ROAM_ROOT, "docs/guide.md");
    const guideLines = guide.split(/\r?\n/);
    assert.equal(guideLines[0]?.startsWith("# "), true);
    const guideParagraph = guideLines.slice(1).find((line) => line.trim().length > 0);
    assert.ok(guideParagraph !== undefined);
    assert.equal(guideParagraph.startsWith("#"), false);

    const messages = readText(ROAM_ROOT, "messages.ts");
    const pkgChangelog = readText(PKG_ROOT, "CHANGELOG.md");
    for (const [label, text] of [
      ["roam/README.md", readme],
      ["roam/CHANGELOG.md", changelog],
      ["roam/docs/guide.md", guide],
      ["roam/messages.ts", messages],
      ["CHANGELOG.md", pkgChangelog],
    ] as const) {
      assert.equal(text.includes("\u2014"), false, `${label} must not contain em dashes`);
      assert.equal(text.includes("\u2013"), false, `${label} must not contain en dashes`);
      assert.equal(text.includes("app.lusor.ai/phones"), false, `${label} must not contain /phones links`);
    }
  });

  it("keeps LUSOR_INSTRUCTIONS under Pi Roam's 400-character code mode limit", () => {
    const source = readText(ROAM_ROOT, "lusor-tools.ts");
    const match = /export const LUSOR_INSTRUCTIONS\s*=\s*([\s\S]*?);\r?\n/.exec(source);
    assert.ok(match !== null);
    const parts = [...match[1]!.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
    const evaluated = parts.join("");
    assert.ok(evaluated.length > 20);
    assert.ok(evaluated.length < 400, `Expected < 400 chars, got ${evaluated.length}`);
  });
});
