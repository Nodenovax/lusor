import {
  createReadToolDefinition,
  defineTool,
  detectSupportedImageMimeTypeFromFile,
} from "@earendil-works/pi-coding-agent";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { isSkillUri, parseSkillUri, type SkillLanguage } from "./skill-paths.js";

export interface SkillReadEntry {
  baseDir: string;
  lang: SkillLanguage;
  filePath?: string;
}

export interface SessionReadToolOptions {
  skillLanguage?: SkillLanguage;
  skills?: ReadonlyMap<string, SkillReadEntry>;
}

const isKoreanMarkdown = (relPosix: string): boolean =>
  path.posix.basename(relPosix).toLowerCase().endsWith(".ko.md");

const isEnglishReference = (relPosix: string): boolean => {
  const lower = relPosix.toLowerCase();
  return lower.startsWith("references/") && lower.endsWith(".md") && !lower.endsWith(".ko.md");
};

export async function createSessionReadTool(
  cwd: string,
  sessionEnv: Readonly<Record<string, string>>,
  skillDirs: ReadonlyMap<string, string> = new Map(),
  options: SessionReadToolOptions = {},
) {
  const defaultLanguage: SkillLanguage = options.skillLanguage ?? "en";
  const resolvedSkills = new Map<string, SkillReadEntry>();
  for (const [name, baseDir] of skillDirs) {
    resolvedSkills.set(name, { baseDir, lang: defaultLanguage });
  }
  if (options.skills) {
    for (const [name, entry] of options.skills) {
      resolvedSkills.set(name, entry);
    }
  }

  const configuredRoots: string[] = JSON.parse(sessionEnv.MOBILE_USE_READ_ROOTS ?? "[]");
  const dirRoots: string[] = [];
  const fileRoots: string[] = [];
  for (const root of configuredRoots) {
    try {
      const real = await fs.realpath(root);
      const stat = await fs.stat(real);
      if (stat.isDirectory()) dirRoots.push(real);
      else if (stat.isFile()) fileRoots.push(real);
    } catch {
    }
  }

  const within = (file: string, root: string) =>
    file === root || file.startsWith(root.endsWith(path.sep) ? root : root + path.sep);
  const denied = () => new Error("read: path not permitted");

  async function guard(file: string): Promise<string> {
    const real = await fs.realpath(file);
    if (
      !(dirRoots.some((dirRoot) => within(real, dirRoot)) || fileRoots.some((fileRoot) => real === fileRoot)) ||
      ["/proc", "/dev", "/sys"].some((root) => within(real, root)) ||
      path.basename(real) === "session.jsonl" ||
      !(await fs.stat(real)).isFile()
    ) throw denied();
    return real;
  }

  async function hasKoreanSibling(filePath: string, skillBaseReal: string): Promise<boolean> {
    const koCandidate = filePath.replace(/\.md$/i, ".ko.md");
    try {
      const koReal = await fs.realpath(koCandidate);
      if (!within(koReal, skillBaseReal)) return false;
      return (await fs.stat(koReal)).isFile();
    } catch {
      return false;
    }
  }

  async function assertSkillLanguagePermitted(
    requestedRel: string,
    target: string,
    real: string,
    entry: SkillReadEntry,
  ): Promise<void> {
    let skillBaseReal: string;
    try {
      skillBaseReal = await fs.realpath(entry.baseDir);
    } catch {
      throw denied();
    }
    if (!within(real, skillBaseReal)) throw denied();
    const canonicalRel = path.relative(skillBaseReal, real).split(path.sep).join("/");

    switch (entry.lang) {
      case "en":
        if (isKoreanMarkdown(requestedRel) || isKoreanMarkdown(canonicalRel)) {
          throw denied();
        }
        return;
      case "ko":
        if (requestedRel.toLowerCase() === "skill.md" || canonicalRel.toLowerCase() === "skill.md") {
          throw denied();
        }
        if (isEnglishReference(requestedRel) && await hasKoreanSibling(target, skillBaseReal)) {
          throw denied();
        }
        if (isEnglishReference(canonicalRel) && await hasKoreanSibling(real, skillBaseReal)) {
          throw denied();
        }
        return;
      default: {
        const _exhaustive: never = entry.lang;
        void _exhaustive;
        throw denied();
      }
    }
  }

  async function permitted<T>(file: string, operation: (real: string) => Promise<T>) {
    try {
      return await operation(await guard(file));
    } catch {
      throw denied();
    }
  }

  const read = createReadToolDefinition(cwd, {
    operations: {
      access: (file) => permitted(file, (real) => fs.access(real, fs.constants.R_OK)),
      readFile: (file) => permitted(file, (real) => fs.readFile(real)),
      detectImageMimeType: (file) => permitted(file, detectSupportedImageMimeTypeFromFile),
    },
  });
  return defineTool({
    ...read,
    parameters: { ...read.parameters, properties: { ...read.parameters.properties,
      path: { ...read.parameters.properties.path, description: "The skill file to read: its skill://<name>/<file> location from <available_skills>" } } },
    constrainedSampling: false,
    async execute(id, args, signal, onUpdate, ctx) {
      const parsed = isSkillUri(args.path) ? parseSkillUri(args.path) : null;
      const entry = parsed ? resolvedSkills.get(parsed.name) : undefined;
      if (parsed === null || entry === undefined) throw denied();
      const target = path.join(entry.baseDir, ...parsed.parts);
      const real = await permitted(target, async (canonical) => canonical);
      await assertSkillLanguagePermitted(parsed.rel, target, real, entry);
      return read.execute(id, { ...args, path: real }, signal, onUpdate, ctx);
    },
  });
}
