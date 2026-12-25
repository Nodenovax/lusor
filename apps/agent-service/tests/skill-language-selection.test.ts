import { afterEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  DefaultResourceLoader,
  SettingsManager,
  formatSkillsForPrompt,
  getAgentDir,
} from "@earendil-works/pi-coding-agent";
import { appSkillRoots, resolveSkillLanguage } from "../src/session.js";
import { defaultLocalSkillPaths } from "../src/run-local.js";
import { createSessionReadTool, type SkillReadEntry } from "../src/read-fence.js";
import { virtualizeSkillsBlock, type SkillLanguage } from "../src/skill-paths.js";
import { TOOL_SNIPPETS } from "../src/extensions/mobile-use/prompt.js";
import { main } from "../src/lusor-local.js";

const tempDirs: string[] = [];

function makeTempDir(prefix = "lusor-skill-lang-"): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeText(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

interface LoadedFixtureSession {
  appSkills: ReturnType<typeof appSkillRoots>;
  skillsXml: string;
  readTool: Awaited<ReturnType<typeof createSessionReadTool>>;
  loadedSkillNames: string[];
  loadedSkillFiles: string[];
}

async function loadSkillFixture(
  skillPaths: string[],
  platform: "android" | "ios",
  skillLanguage: SkillLanguage,
  cwd: string,
): Promise<LoadedFixtureSession> {
  const appSkills = appSkillRoots(skillPaths, platform, false, "test-session", skillLanguage);
  const resourceLoader = new DefaultResourceLoader({
    cwd,
    agentDir: getAgentDir(),
    additionalSkillPaths: appSkills.map((skill) => skill.filePath),
    settingsManager: SettingsManager.inMemory(),
    noExtensions: true,
    noSkills: true,
    noPromptTemplates: true,
    noThemes: true,
    noContextFiles: true,
    systemPromptOverride: () => undefined,
    appendSystemPromptOverride: () => [],
  });
  await resourceLoader.reload();

  const loadedSkills = resourceLoader.getSkills().skills;
  const rawXml = formatSkillsForPrompt(loadedSkills);
  const skillsXml = virtualizeSkillsBlock(rawXml);

  const langByFile = new Map(appSkills.map((skill) => [skill.filePath, skill.lang] as const));
  const skillDirs = new Map(loadedSkills.map((s) => [s.name, s.baseDir] as const));
  const skillEntries = new Map<string, SkillReadEntry>(
    loadedSkills.map((s) => {
      let realFile = s.filePath;
      try {
        realFile = fs.realpathSync(s.filePath);
      } catch {
      }
      const lang: SkillLanguage = langByFile.get(realFile)
        ?? (path.basename(s.filePath).toLowerCase().endsWith(".ko.md") ? "ko" : "en");
      return [s.name, { baseDir: s.baseDir, lang, filePath: s.filePath }] as const;
    }),
  );

  const sessionEnv: Record<string, string> = {
    MOBILE_USE_READ_ROOTS: JSON.stringify(appSkills.map((skill) => skill.readRoot)),
  };
  const readTool = await createSessionReadTool(cwd, sessionEnv, skillDirs, {
    skillLanguage,
    skills: skillEntries,
  });

  return {
    appSkills,
    skillsXml,
    readTool,
    loadedSkillNames: loadedSkills.map((s) => s.name),
    loadedSkillFiles: loadedSkills.map((s) => s.filePath),
  };
}

async function readSkillText(
  readTool: Awaited<ReturnType<typeof createSessionReadTool>>,
  uri: string,
): Promise<string> {
  const result = await readTool.execute(
    "call-1",
    { path: uri },
    new AbortController().signal,
    undefined,
    {} as never,
  );
  return result.content
    .filter((block): block is { type: "text"; text: string } => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

function createSyntheticCatalog(): {
  root: string;
  skillsDir: string;
  unverifiedDir: string;
  outsideFile: string;
} {
  const root = makeTempDir();
  const skillsDir = path.join(root, "skills");
  const unverifiedDir = path.join(root, "skills-unverified");
  const outsideFile = path.join(root, "outside-secret.md");

  writeText(outsideFile, "---\nname: escaped-app\ndescription: Outside secret\n---\n# SECRET\n");

  writeText(
    path.join(skillsDir, "chat-app", "SKILL.md"),
    "---\nname: chat-app\ndescription: English chat instructions\n---\n# English Chat Skill\n",
  );
  writeText(
    path.join(skillsDir, "chat-app", "SKILL.ko.md"),
    "---\nname: chat-app\ndescription: 한국어 채팅 앱 사용 안내\n---\n# 한국어 채팅 스킬\n",
  );
  writeText(
    path.join(skillsDir, "chat-app", "references", "guide.md"),
    "# English Reference Guide\n",
  );
  writeText(
    path.join(skillsDir, "chat-app", "references", "guide.ko.md"),
    "# 한국어 참고 가이드\n",
  );
  writeText(
    path.join(skillsDir, "chat-app", "references", "only-en.md"),
    "# English Only Reference\n",
  );

  writeText(
    path.join(skillsDir, "notes-app", "SKILL.md"),
    "---\nname: notes-app\ndescription: English notes only\n---\n# English Notes Skill\n",
  );
  writeText(
    path.join(skillsDir, "notes-app", "references", "shortcuts.md"),
    "# English Shortcuts\n",
  );

  writeText(
    path.join(skillsDir, "ios-only-app", "SKILL.md"),
    "---\nname: ios-only-app\ndescription: English iOS only\nplatform: ios\n---\n# English iOS Only\n",
  );
  writeText(
    path.join(skillsDir, "ios-only-app", "SKILL.ko.md"),
    "---\nname: ios-only-app\ndescription: 한국어 iOS 전용 안내\nplatform: ios\n---\n# 한국어 iOS 전용\n",
  );

  writeText(
    path.join(unverifiedDir, "draft-app", "SKILL.md"),
    "---\nname: draft-app\ndescription: Unverified skill\n---\n# Draft Skill\n",
  );
  writeText(
    path.join(unverifiedDir, "draft-app", "SKILL.ko.md"),
    "---\nname: draft-app\ndescription: 미검증 스킬\n---\n# 미검증 스킬\n",
  );

  return { root, skillsDir, unverifiedDir, outsideFile };
}

async function runMainCaptured(argv: string[]): Promise<{ code: number; stdout: string }> {
  const out: string[] = [];
  const origWrite = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    out.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"));
    return true;
  }) as typeof process.stdout.write;
  try {
    const code = await main(argv);
    return { code, stdout: out.join("") };
  } finally {
    process.stdout.write = origWrite;
  }
}

describe("resolveSkillLanguage", () => {
  test("defaults to en and never guesses from Korean prompts", () => {
    expect(resolveSkillLanguage(undefined, {})).toBe("en");
    expect(resolveSkillLanguage("", {})).toBe("en");
    expect(resolveSkillLanguage("   ", {})).toBe("en");
  });

  test("normalizes BCP-47 prefixes case-insensitively and applies explicit > env > default precedence", () => {
    expect(resolveSkillLanguage("ko", {})).toBe("ko");
    expect(resolveSkillLanguage("KO", {})).toBe("ko");
    expect(resolveSkillLanguage("ko-KR", {})).toBe("ko");
    expect(resolveSkillLanguage("ko-Hang-KR", {})).toBe("ko");
    expect(resolveSkillLanguage("en-US", { LUSOR_SKILL_LANG: "ko" })).toBe("en");
    expect(resolveSkillLanguage("en", { LUSOR_SKILL_LANG: "ko" })).toBe("en");
    expect(resolveSkillLanguage(undefined, { LUSOR_SKILL_LANG: "ko" })).toBe("ko");
    expect(resolveSkillLanguage(undefined, { LUSOR_SKILL_LANG: "ko-KR" })).toBe("ko");
  });

  test("warns and falls back to en on unrecognized explicit or env values", () => {
    const warnings: string[] = [];
    const origWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(" "));
    };
    try {
      expect(resolveSkillLanguage("fr", { LUSOR_SKILL_LANG: "ko" })).toBe("en");
      expect(resolveSkillLanguage("korean", { LUSOR_SKILL_LANG: "ko" })).toBe("en");
      expect(resolveSkillLanguage(undefined, { LUSOR_SKILL_LANG: "ja-JP" })).toBe("en");
    } finally {
      console.warn = origWarn;
    }
    expect(warnings.length).toBe(3);
  });
});

describe("single-language skill discovery, virtualization, and read fence", () => {
  test("default en discovers SKILL.md once, virtualizes to SKILL.md, reads English refs, and blocks Korean files", async () => {
    const { root, skillsDir } = createSyntheticCatalog();
    const loaded = await loadSkillFixture([skillsDir], "android", "en", root);

    expect(loaded.loadedSkillNames.sort()).toEqual(["chat-app", "notes-app"]);
    expect(loaded.loadedSkillFiles.filter((f) => f.includes("chat-app"))).toHaveLength(1);
    expect(loaded.skillsXml).toContain("<location>skill://chat-app/SKILL.md</location>");
    expect(loaded.skillsXml).toContain("<description>English chat instructions</description>");
    expect(loaded.skillsXml).not.toContain("SKILL.ko.md");
    expect(loaded.skillsXml).not.toContain("한국어 채팅 앱 사용 안내");

    expect(await readSkillText(loaded.readTool, "skill://chat-app/SKILL.md")).toContain("# English Chat Skill");
    expect(await readSkillText(loaded.readTool, "skill://chat-app/references/guide.md")).toContain("# English Reference Guide");

    await expect(readSkillText(loaded.readTool, "skill://chat-app/SKILL.ko.md")).rejects.toThrow("read: path not permitted");
    await expect(readSkillText(loaded.readTool, "skill://chat-app/references/guide.ko.md")).rejects.toThrow("read: path not permitted");
  });

  test("explicit ko loads SKILL.ko.md once with Korean description, reads ko refs, blocks en duplicates, and allows en-only ref fallback", async () => {
    const { root, skillsDir } = createSyntheticCatalog();
    const langFromReq = resolveSkillLanguage("ko", {});
    const langFromBcp47 = resolveSkillLanguage("ko-KR", {});
    const langFromEnv = resolveSkillLanguage(undefined, { LUSOR_SKILL_LANG: "ko" });
    expect([langFromReq, langFromBcp47, langFromEnv]).toEqual(["ko", "ko", "ko"]);

    const loaded = await loadSkillFixture([skillsDir], "android", langFromBcp47, root);

    expect(loaded.loadedSkillNames.sort()).toEqual(["chat-app", "notes-app"]);
    expect(loaded.loadedSkillFiles.filter((f) => f.includes("chat-app"))).toHaveLength(1);
    expect(loaded.skillsXml).toContain("<location>skill://chat-app/SKILL.ko.md</location>");
    expect(loaded.skillsXml).toContain("<description>한국어 채팅 앱 사용 안내</description>");
    expect(loaded.skillsXml).not.toContain("skill://chat-app/SKILL.md");

    expect(await readSkillText(loaded.readTool, "skill://chat-app/SKILL.ko.md")).toContain("# 한국어 채팅 스킬");
    expect(await readSkillText(loaded.readTool, "skill://chat-app/references/guide.ko.md")).toContain("# 한국어 참고 가이드");
    expect(await readSkillText(loaded.readTool, "skill://chat-app/references/only-en.md")).toContain("# English Only Reference");

    await expect(readSkillText(loaded.readTool, "skill://chat-app/SKILL.md")).rejects.toThrow("read: path not permitted");
    await expect(readSkillText(loaded.readTool, "skill://chat-app/references/guide.md")).rejects.toThrow("read: path not permitted");
  });

  test("explicit en overrides LUSOR_SKILL_LANG=ko", async () => {
    const { root, skillsDir } = createSyntheticCatalog();
    const lang = resolveSkillLanguage("en", { LUSOR_SKILL_LANG: "ko" });
    expect(lang).toBe("en");

    const loaded = await loadSkillFixture([skillsDir], "android", lang, root);
    expect(loaded.skillsXml).toContain("<location>skill://chat-app/SKILL.md</location>");
    expect(loaded.skillsXml).not.toContain("SKILL.ko.md");
    await expect(readSkillText(loaded.readTool, "skill://chat-app/SKILL.ko.md")).rejects.toThrow("read: path not permitted");
  });

  test("per-skill fallback loads English SKILL.md under ko when SKILL.ko.md is absent", async () => {
    const { root, skillsDir } = createSyntheticCatalog();
    const loaded = await loadSkillFixture([skillsDir], "android", "ko", root);

    expect(loaded.skillsXml).toContain("<location>skill://notes-app/SKILL.md</location>");
    expect(loaded.skillsXml).toContain("<description>English notes only</description>");
    expect(await readSkillText(loaded.readTool, "skill://notes-app/SKILL.md")).toContain("# English Notes Skill");
    expect(await readSkillText(loaded.readTool, "skill://notes-app/references/shortcuts.md")).toContain("# English Shortcuts");
  });

  test("platform filtering excludes platform: ios SKILL.ko.md on android and includes it on ios", async () => {
    const { root, skillsDir } = createSyntheticCatalog();
    const androidLoaded = await loadSkillFixture([skillsDir], "android", "ko", root);
    expect(androidLoaded.loadedSkillNames).not.toContain("ios-only-app");
    expect(androidLoaded.skillsXml).not.toContain("ios-only-app");

    const iosLoaded = await loadSkillFixture([skillsDir], "ios", "ko", root);
    expect(iosLoaded.loadedSkillNames).toContain("ios-only-app");
    expect(iosLoaded.skillsXml).toContain("<location>skill://ios-only-app/SKILL.ko.md</location>");
    expect(iosLoaded.skillsXml).toContain("<description>한국어 iOS 전용 안내</description>");
    expect(await readSkillText(iosLoaded.readTool, "skill://ios-only-app/SKILL.ko.md")).toContain("# 한국어 iOS 전용");
  });

  test("security: rejects symlink escape on SKILL.ko.md and references/escape.ko.md, blocks .. traversal, and ignores unconfigured sibling dirs", async () => {
    const { root, skillsDir, outsideFile } = createSyntheticCatalog();

    const escapedDir = path.join(skillsDir, "escaped-skill");
    writeText(
      path.join(escapedDir, "SKILL.md"),
      "---\nname: escaped-skill\ndescription: Legit English\n---\n# Legit\n",
    );
    fs.symlinkSync(outsideFile, path.join(escapedDir, "SKILL.ko.md"));

    fs.symlinkSync(outsideFile, path.join(skillsDir, "chat-app", "references", "escape.ko.md"));

    const loaded = await loadSkillFixture([skillsDir], "android", "ko", root);

    expect(loaded.loadedSkillNames).not.toContain("escaped-skill");
    expect(loaded.loadedSkillNames).not.toContain("draft-app");
    expect(loaded.skillsXml).not.toContain("escaped-skill");
    expect(loaded.skillsXml).not.toContain("draft-app");

    await expect(readSkillText(loaded.readTool, "skill://chat-app/references/escape.ko.md")).rejects.toThrow("read: path not permitted");
    await expect(readSkillText(loaded.readTool, "skill://chat-app/../notes-app/SKILL.md")).rejects.toThrow("read: path not permitted");
    await expect(readSkillText(loaded.readTool, "skill://chat-app/../../skills-unverified/draft-app/SKILL.ko.md")).rejects.toThrow("read: path not permitted");
    await expect(readSkillText(loaded.readTool, "skill://draft-app/SKILL.ko.md")).rejects.toThrow("read: path not permitted");
    await expect(readSkillText(loaded.readTool, path.join(root, "skills-unverified", "draft-app", "SKILL.ko.md"))).rejects.toThrow("read: path not permitted");
  });

  test("single-file skill_paths never widens readRoot to parent directory and rejects symlinked SKILL.ko.md", async () => {
    const { root, skillsDir, outsideFile } = createSyntheticCatalog();
    const singleSkillFile = path.join(skillsDir, "chat-app", "SKILL.md");

    const enSkills = appSkillRoots([singleSkillFile], "android", false, "single-en", "en");
    expect(enSkills).toHaveLength(1);
    expect(enSkills[0]?.filePath).toBe(fs.realpathSync(singleSkillFile));
    expect(enSkills[0]?.readRoot).toBe(fs.realpathSync(singleSkillFile));
    expect(enSkills[0]?.lang).toBe("en");

    const koLoaded = await loadSkillFixture([singleSkillFile], "android", "ko", root);
    expect(koLoaded.appSkills).toHaveLength(1);
    expect(koLoaded.appSkills[0]?.filePath).toBe(fs.realpathSync(path.join(skillsDir, "chat-app", "SKILL.ko.md")));
    expect(koLoaded.appSkills[0]?.readRoot).toBe(koLoaded.appSkills[0]?.filePath);
    expect(await readSkillText(koLoaded.readTool, "skill://chat-app/SKILL.ko.md")).toContain("# 한국어 채팅 스킬");
    await expect(readSkillText(koLoaded.readTool, "skill://chat-app/references/guide.ko.md")).rejects.toThrow("read: path not permitted");
    await expect(readSkillText(koLoaded.readTool, "skill://chat-app/SKILL.md")).rejects.toThrow("read: path not permitted");

    const symlinkSingleDir = path.join(root, "single-symlink-skill");
    const singleEnFile = path.join(symlinkSingleDir, "SKILL.md");
    writeText(singleEnFile, "---\nname: single-symlink-skill\ndescription: En\n---\n# En\n");
    fs.symlinkSync(outsideFile, path.join(symlinkSingleDir, "SKILL.ko.md"));
    expect(appSkillRoots([singleEnFile], "android", false, "single-symlink", "ko")).toEqual([]);
  });

  test("no Hangul guessing: Korean prompt without skill_language or LUSOR_SKILL_LANG stays on en", async () => {
    const { root, skillsDir } = createSyntheticCatalog();
    const koreanPrompt = "채팅 앱에서 새 메시지를 확인해줘";
    const resolved = resolveSkillLanguage(undefined, {});
    expect(koreanPrompt).toMatch(/[\uAC00-\uD7A3]/);
    expect(resolved).toBe("en");

    const loaded = await loadSkillFixture([skillsDir], "android", resolved, root);
    expect(loaded.skillsXml).toContain("<location>skill://chat-app/SKILL.md</location>");
    expect(loaded.skillsXml).not.toContain("SKILL.ko.md");
  });

  test("prompt read tool snippet generalizes skill location filename", () => {
    expect(TOOL_SNIPPETS.read).toContain("(skill://<name>/<file>)");
    expect(TOOL_SNIPPETS.read).not.toContain("(skill://<name>/SKILL.md)");
  });

  test("createSessionReadTool preserves 3-argument backwards-compatible signature", async () => {
    const { root, skillsDir } = createSyntheticCatalog();
    const chatDir = path.join(skillsDir, "chat-app");
    const readTool = await createSessionReadTool(
      root,
      { MOBILE_USE_READ_ROOTS: JSON.stringify([chatDir]) },
      new Map([["chat-app", chatDir]]),
    );
    expect(await readSkillText(readTool, "skill://chat-app/SKILL.md")).toContain("# English Chat Skill");
    await expect(readSkillText(readTool, "skill://chat-app/SKILL.ko.md")).rejects.toThrow("read: path not permitted");
  });
});

describe("lusor-local --lang validation", () => {
  test("documents --lang en|ko in usage help", async () => {
    const res = await runMainCaptured(["--help"]);
    expect(res.code).toBe(0);
    expect(res.stdout).toContain("[--lang en|ko]");
    expect(res.stdout).toContain("LUSOR_SKILL_LANG");
  });

  test("exits 2 on invalid --lang values for run and interact", async () => {
    for (const bad of ["fr", "ko-KR", "EN", "korean", ""]) {
      const runRes = await runMainCaptured(["run", "Open Settings", "--lang", bad]);
      expect(runRes.code).toBe(2);
      expect(JSON.parse(runRes.stdout).error).toContain("bad_request: lang must be en or ko");

      const interactRes = await runMainCaptured([
        "interact",
        "app://settings",
        "--prompt",
        "Open Wi-Fi",
        "--lang",
        bad,
      ]);
      expect(interactRes.code).toBe(2);
      expect(JSON.parse(interactRes.stdout).error).toContain("bad_request: lang must be en or ko");
    }
  });

  test("rejects --lang on scrape and on interact --stop with exit 2", async () => {
    const scrapeRes = await runMainCaptured(["scrape", "app://settings", "--lang", "ko"]);
    expect(scrapeRes.code).toBe(2);
    expect(JSON.parse(scrapeRes.stdout).error).toContain("unsupported_option: --lang is not an option");

    const stopRes = await runMainCaptured([
      "interact",
      "--id",
      `local-${randomUUID()}`,
      "--stop",
      "--lang",
      "ko",
    ]);
    expect(stopRes.code).toBe(2);
    expect(JSON.parse(stopRes.stdout).error).toContain("bad_request: --stop takes only --id and --artifacts");
  });
});

describe("defaultLocalSkillPaths", () => {
  test("returns the approved skills directory by default and never skills-unverified", () => {
    const paths = defaultLocalSkillPaths({});
    const expectedApprovedDir = path.resolve(import.meta.dir, "../../../skills");

    expect(paths).toEqual([expectedApprovedDir]);
    expect(fs.statSync(paths[0]!).isDirectory()).toBe(true);
    expect(paths.every((entry) => !entry.includes("skills-unverified"))).toBe(true);
  });

  test("honors MOBILE_USE_APP_SKILLS_DIR for an existing directory and ignores invalid values", () => {
    const root = makeTempDir("lusor-default-skills-");
    const customDir = path.join(root, "custom-skills");
    const regularFile = path.join(root, "not-a-dir.md");
    const missingDir = path.join(root, "does-not-exist");
    fs.mkdirSync(customDir, { recursive: true });
    writeText(regularFile, "# not a directory\n");

    const fallback = defaultLocalSkillPaths({});
    expect(defaultLocalSkillPaths({ MOBILE_USE_APP_SKILLS_DIR: customDir })).toEqual([path.resolve(customDir)]);
    expect(defaultLocalSkillPaths({ MOBILE_USE_APP_SKILLS_DIR: missingDir })).toEqual(fallback);
    expect(defaultLocalSkillPaths({ MOBILE_USE_APP_SKILLS_DIR: regularFile })).toEqual(fallback);
    expect(defaultLocalSkillPaths({ MOBILE_USE_APP_SKILLS_DIR: "   " })).toEqual(fallback);
  });

  test("appSkillRoots discovers approved skills cleanly for en, ko, and unset mixed prompts with no duplicates or unverified paths", () => {
    const defaultPaths = defaultLocalSkillPaths({});
    const enSkills = appSkillRoots(defaultPaths, "android", false, "real-en", "en");
    const koSkills = appSkillRoots(defaultPaths, "android", false, "real-ko", "ko");

    expect(enSkills.length).toBeGreaterThan(0);
    expect(koSkills.length).toBeGreaterThan(0);

    for (const list of [enSkills, koSkills]) {
      expect(new Set(list.map((s) => s.filePath)).size).toBe(list.length);
      expect(new Set(list.map((s) => path.dirname(s.filePath))).size).toBe(list.length);
      expect(list.every((s) => !s.filePath.includes("skills-unverified") && !s.readRoot.includes("skills-unverified"))).toBe(true);
    }

    expect(enSkills.every((s) => s.lang === "en" && path.basename(s.filePath) === "SKILL.md")).toBe(true);
    expect(
      koSkills.every(
        (s) =>
          (s.lang === "ko" && path.basename(s.filePath) === "SKILL.ko.md") ||
          (s.lang === "en" && path.basename(s.filePath) === "SKILL.md"),
      ),
    ).toBe(true);
    expect(koSkills.map((s) => path.dirname(s.filePath)).sort()).toEqual(
      enSkills.map((s) => path.dirname(s.filePath)).sort(),
    );

    const mixedPrompt = "Open Settings에서 Wi-Fi 켜줘";
    expect(mixedPrompt).toMatch(/[\uAC00-\uD7A3]/);
    const unsetLang = resolveSkillLanguage(undefined, {});
    expect(unsetLang).toBe("en");

    const unsetSkills = appSkillRoots(defaultPaths, "android", false, "real-mixed", unsetLang);
    expect(unsetSkills.every((s) => s.lang === "en" && path.basename(s.filePath) === "SKILL.md")).toBe(true);
    expect(unsetSkills.map((s) => s.filePath)).toEqual(enSkills.map((s) => s.filePath));
  });
});
