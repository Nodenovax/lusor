import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const PKG = resolve(import.meta.dir, "..");

const LINE_RULES = [
  { rule: "issue id", pattern: /\b(?:STL|KNOW|INT|RAM)-\d+/i },
  { rule: "ruling", pattern: /operator (?:ruling|\d{4}-)/i },
  { rule: "review id", pattern: /review-\d+/i },
];
const CODE = /\.(?:[cm]?[jt]sx?)$/;
const PRIVATE = /(?:^|\/)private\//;
const DEP_FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];

const REGEX_PREFIX_KEYWORDS = new Set([
  "await",
  "case",
  "default",
  "delete",
  "do",
  "else",
  "export",
  "in",
  "instanceof",
  "new",
  "of",
  "return",
  "throw",
  "typeof",
  "void",
  "yield",
]);
const CONTROL_PAREN_KEYWORDS = new Set(["for", "if", "while", "with"]);

type Finding = { file: string; line: number; rule: string; text: string };
type Token =
  | { kind: "ident"; value: string; line: number; endLine: number }
  | { kind: "string"; value: string; line: number; endLine: number }
  | { kind: "template"; value: string; line: number; endLine: number }
  | { kind: "punct"; value: string; line: number; endLine: number }
  | { kind: "other"; line: number; endLine: number };

function isIdentStart(code: number): boolean {
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95 ||
    code === 36 ||
    code >= 128
  );
}

function isIdentPart(code: number): boolean {
  return isIdentStart(code) || (code >= 48 && code <= 57);
}

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const templateBraceStack: number[] = [];
  const parenStack: boolean[] = [];
  const len = source.length;
  let i = 0;
  let line = 1;
  let regexAllowed = true;

  if (source.startsWith("#!")) {
    while (i < len && source[i] !== "\n") i++;
  }

  function readTemplateChunk(isHead: boolean): void {
    const startLine = line;
    let value = "";
    while (i < len) {
      const ch = source.charAt(i);
      if (ch === "\\") {
        i++;
        if (i < len) {
          if (source.charAt(i) === "\r" && source.charAt(i + 1) === "\n") {
            i += 2;
            line++;
          } else if (source.charAt(i) === "\n") {
            i++;
            line++;
          } else {
            value += source.charAt(i);
            i++;
          }
        }
        continue;
      }
      if (ch === "`") {
        i++;
        if (isHead) {
          tokens.push({ kind: "template", value, line: startLine, endLine: line });
        } else {
          tokens.push({ kind: "other", line: startLine, endLine: line });
        }
        regexAllowed = false;
        return;
      }
      if (ch === "$" && source.charAt(i + 1) === "{") {
        i += 2;
        templateBraceStack.push(0);
        tokens.push({ kind: "punct", value: "${", line, endLine: line });
        regexAllowed = true;
        return;
      }
      if (ch === "\n") line++;
      value += ch;
      i++;
    }
    tokens.push({ kind: "other", line: startLine, endLine: line });
    regexAllowed = false;
  }

  function tryReadRegex(): boolean {
    let j = i + 1;
    let inClass = false;
    while (j < len) {
      const ch = source.charAt(j);
      if (ch === "\n" || ch === "\r") return false;
      if (ch === "\\") {
        const next = source.charAt(j + 1);
        if (j + 1 >= len || next === "\n" || next === "\r") return false;
        j += 2;
        continue;
      }
      if (ch === "[") {
        inClass = true;
        j++;
        continue;
      }
      if (ch === "]" && inClass) {
        inClass = false;
        j++;
        continue;
      }
      if (ch === "/" && !inClass) {
        j++;
        while (j < len && isIdentStart(source.charCodeAt(j))) j++;
        i = j;
        tokens.push({ kind: "other", line, endLine: line });
        regexAllowed = false;
        return true;
      }
      j++;
    }
    return false;
  }

  while (i < len) {
    const ch = source.charAt(i);

    if (ch === "\n") {
      line++;
      i++;
      continue;
    }
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\f" || ch === "\v") {
      i++;
      continue;
    }

    if (ch === "/" && source.charAt(i + 1) === "/") {
      i += 2;
      while (i < len && source.charAt(i) !== "\n") i++;
      continue;
    }

    if (ch === "/" && source.charAt(i + 1) === "*") {
      i += 2;
      while (i < len && !(source.charAt(i) === "*" && source.charAt(i + 1) === "/")) {
        if (source.charAt(i) === "\n") line++;
        i++;
      }
      if (i < len) i += 2;
      continue;
    }

    if (ch === "'" || ch === '"') {
      const quote = ch;
      const startLine = line;
      let value = "";
      i++;
      while (i < len) {
        const c = source.charAt(i);
        if (c === "\\") {
          i++;
          if (i < len) {
            if (source.charAt(i) === "\r" && source.charAt(i + 1) === "\n") {
              i += 2;
              line++;
            } else if (source.charAt(i) === "\n") {
              i++;
              line++;
            } else {
              value += source.charAt(i);
              i++;
            }
          }
          continue;
        }
        if (c === quote) {
          i++;
          break;
        }
        if (c === "\n") break;
        value += c;
        i++;
      }
      tokens.push({ kind: "string", value, line: startLine, endLine: line });
      regexAllowed = false;
      continue;
    }

    if (ch === "`") {
      i++;
      readTemplateChunk(true);
      continue;
    }

    if (ch === "/" && regexAllowed && tryReadRegex()) {
      continue;
    }

    const code = source.charCodeAt(i);
    if (isIdentStart(code)) {
      const start = i;
      i++;
      while (i < len && isIdentPart(source.charCodeAt(i))) i++;
      const value = source.slice(start, i);
      tokens.push({ kind: "ident", value, line, endLine: line });
      regexAllowed = REGEX_PREFIX_KEYWORDS.has(value);
      continue;
    }

    if (isDigit(code) || (ch === "." && i + 1 < len && isDigit(source.charCodeAt(i + 1)))) {
      i++;
      while (i < len) {
        const c = source.charCodeAt(i);
        if (isIdentPart(c) || source.charAt(i) === ".") i++;
        else break;
      }
      tokens.push({ kind: "other", line, endLine: line });
      regexAllowed = false;
      continue;
    }

    if (ch === "{") {
      const top = templateBraceStack.length - 1;
      if (top >= 0) {
        templateBraceStack[top] = (templateBraceStack[top] ?? 0) + 1;
      }
      tokens.push({ kind: "punct", value: "{", line, endLine: line });
      regexAllowed = true;
      i++;
      continue;
    }

    if (ch === "}") {
      tokens.push({ kind: "punct", value: "}", line, endLine: line });
      i++;
      const top = templateBraceStack.length - 1;
      if (top >= 0) {
        const depth = templateBraceStack[top] ?? 0;
        if (depth === 0) {
          templateBraceStack.pop();
          readTemplateChunk(false);
          continue;
        }
        templateBraceStack[top] = depth - 1;
      }
      regexAllowed = true;
      continue;
    }

    if (ch === "(") {
      const prev = tokens[tokens.length - 1];
      parenStack.push(prev?.kind === "ident" && CONTROL_PAREN_KEYWORDS.has(prev.value));
      tokens.push({ kind: "punct", value: "(", line, endLine: line });
      regexAllowed = true;
      i++;
      continue;
    }

    if (ch === ")") {
      tokens.push({ kind: "punct", value: ")", line, endLine: line });
      regexAllowed = parenStack.pop() ?? false;
      i++;
      continue;
    }

    if (ch === "]") {
      tokens.push({ kind: "punct", value: "]", line, endLine: line });
      regexAllowed = false;
      i++;
      continue;
    }

    if ((ch === "+" || ch === "-") && source.charAt(i + 1) === ch) {
      tokens.push({ kind: "punct", value: ch + ch, line, endLine: line });
      regexAllowed = false;
      i += 2;
      continue;
    }

    if (ch === "." && source.charAt(i + 1) === "." && source.charAt(i + 2) === ".") {
      tokens.push({ kind: "punct", value: "...", line, endLine: line });
      regexAllowed = true;
      i += 3;
      continue;
    }

    if (ch === "?" && source.charAt(i + 1) === ".") {
      tokens.push({ kind: "punct", value: "?.", line, endLine: line });
      regexAllowed = false;
      i += 2;
      continue;
    }

    if (ch === "!" && source.charAt(i + 1) !== "=") {
      tokens.push({ kind: "punct", value: "!", line, endLine: line });
      i++;
      continue;
    }

    tokens.push({ kind: "punct", value: ch, line, endLine: line });
    regexAllowed = ch !== ".";
    i++;
  }

  return tokens;
}

function findImportSpecifiers(source: string): Array<{ spec: string; line: number }> {
  const tokens = tokenize(source);
  const specs: Array<{ spec: string; line: number }> = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok || tok.kind !== "ident") continue;

    const prev = i > 0 ? tokens[i - 1] : undefined;
    if (prev?.kind === "punct" && (prev.value === "." || prev.value === "?.")) continue;

    const next = tokens[i + 1];
    if (!next) continue;

    if (tok.value === "from" && next.kind === "string") {
      specs.push({ spec: next.value, line: next.line });
      continue;
    }

    if (
      (tok.value === "import" || tok.value === "require") &&
      next.kind === "punct" &&
      next.value === "("
    ) {
      const arg = tokens[i + 2];
      if (arg && (arg.kind === "string" || arg.kind === "template")) {
        specs.push({ spec: arg.value, line: arg.line });
      }
      continue;
    }

    if (tok.value === "import" && next.kind === "string") {
      const atStatementStart =
        prev === undefined ||
        prev.endLine < tok.line ||
        (prev.kind === "punct" && (prev.value === ";" || prev.value === "{" || prev.value === "}"));
      if (atStatementStart) {
        specs.push({ spec: next.value, line: next.line });
      }
    }
  }

  return specs;
}

function importProblem(file: string, spec: string): string | undefined {
  if (PRIVATE.test(spec)) return "private import";
  if (spec.startsWith("/") || /^file:/i.test(spec)) return "absolute import";
  if (spec.startsWith(".") && relative(PKG, resolve(dirname(file), spec)).startsWith("..")) {
    return "import from outside the package";
  }
}

function checkFile(file: string): Finding[] {
  const rel = relative(PKG, file);
  const text = readFileSync(file, "utf8");
  const found: Finding[] = [];
  text.split("\n").forEach((line, i) => {
    for (const { rule, pattern } of LINE_RULES) {
      if (pattern.test(line)) found.push({ file: rel, line: i + 1, rule, text: line.trim() });
    }
  });
  if (CODE.test(file)) {
    for (const { spec, line } of findImportSpecifiers(text)) {
      const rule = importProblem(file, spec);
      if (rule) found.push({ file: rel, line, rule, text: spec });
    }
  }
  if (rel === "package.json") {
    const pkg = JSON.parse(text) as Record<string, Record<string, string> | undefined>;
    for (const field of DEP_FIELDS) {
      for (const [name, spec] of Object.entries(pkg[field] ?? {})) {
        if (PRIVATE.test(spec)) {
          found.push({ file: rel, line: 0, rule: "private dependency", text: `${field}.${name}: ${spec}` });
        }
      }
    }
  }
  return found;
}

const files = (readdirSync(PKG, { recursive: true }) as string[])
  .filter((f) => !f.split("/").includes("node_modules"))
  .map((f) => join(PKG, f))
  .filter((f) => statSync(f).isFile());

const findings = files.flatMap(checkFile);
for (const f of findings) console.log(`check: ${f.file}:${f.line}: ${f.rule}: ${f.text}`);
console.log(`check: ${files.length} files, ${findings.length} findings`);

process.exit(findings.length > 0 ? 1 : 0);
