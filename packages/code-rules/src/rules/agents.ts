import { existsSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { join } from "node:path";
import { lineCount } from "../sources.ts";
import type { Violation } from "../violation.ts";

/** The agents-doctor skill's budgets: a root AGENTS.md bootstraps the repo, a nested one a folder. */
export const ROOT_AGENTS_MAX_LINES = 150;
export const NESTED_AGENTS_MAX_LINES = 60;

/** Yarn's own commands: `yarn <one of these>` is never a script name. */
const YARN_COMMANDS = new Set(
  "add bin cache config constraints dedupe dlx exec explain info init install link node npm pack patch patch-commit plugin rebuild remove run search set stage unlink unplug up upgrade-interactive version why workspace workspaces".split(
    " ",
  ),
);

/** An AGENTS.md: repo-relative path and contents. */
export interface AgentsFile {
  readonly path: string;
  readonly text: string;
}

/**
 * Every AGENTS.md git would track, outside `.devnotes/` (notes and vendored copies, not live
 * instructions); the root one alone outside a git work tree.
 */
export function findAgentsFiles(
  root: string,
  visible: ReadonlySet<string> | undefined,
): AgentsFile[] {
  const paths = visible
    ? [...visible].filter(
        (p) =>
          posix.basename(p) === "AGENTS.md" &&
          !p.startsWith(".devnotes/") &&
          !p.includes("node_modules/"),
      )
    : ["AGENTS.md"];
  return paths
    .filter((p) => existsSync(join(root, p)))
    .toSorted()
    .map((path) => ({ path, text: readFileSync(join(root, path), "utf8") }));
}

/**
 * The mechanical half of the agents-doctor skill: AGENTS.md files within budget, a `CLAUDE.md`
 * of `@AGENTS.md` beside each, relative links that resolve, and every `yarn <script>` or
 * `deno task <task>` they name defined.
 */
export function checkAgentsFiles(root: string, files: readonly AgentsFile[]): Violation[] {
  return files.flatMap((file) => [
    ...checkBudget(file),
    ...checkClaude(root, file),
    ...checkLinks(root, file),
    ...checkCommands(root, file),
  ]);
}

function finding(
  path: string,
  severity: Violation["severity"],
  key: string,
  message: string,
): Violation {
  return { rule: "agents-md", severity, path, key, message };
}

function checkBudget(file: AgentsFile): Violation[] {
  const max = file.path === "AGENTS.md" ? ROOT_AGENTS_MAX_LINES : NESTED_AGENTS_MAX_LINES;
  const lines = lineCount(file.text);
  if (lines <= max) return [];
  return [
    finding(
      file.path,
      "warning",
      "size",
      `${lines} lines, over its ${max}-line budget: move detail to skills, package docs or a nested AGENTS.md (agents-doctor skill).`,
    ),
  ];
}

/** In a repo Claude Code works in (a root `CLAUDE.md`), each nested AGENTS.md needs one too. */
function checkClaude(root: string, file: AgentsFile): Violation[] {
  if (file.path === "AGENTS.md" || !existsSync(join(root, "CLAUDE.md"))) return [];
  const claude = posix.join(posix.dirname(file.path), "CLAUDE.md");
  const ok =
    existsSync(join(root, claude)) &&
    readFileSync(join(root, claude), "utf8").includes("@AGENTS.md");
  if (ok) return [];
  return [
    finding(
      file.path,
      "warning",
      "claude",
      `add ${claude} containing "@AGENTS.md", so Claude Code reads it too.`,
    ),
  ];
}

function checkLinks(root: string, file: AgentsFile): Violation[] {
  const dir = posix.dirname(file.path);
  const targets = [...file.text.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1] ?? "");
  return targets
    .filter((t) => !/^([a-z]+:|#|\/|~)/i.test(t))
    .map((t) => t.split("#")[0] ?? "")
    .filter((t) => t !== "" && !existsSync(join(root, dir, t)))
    .map((t) => finding(file.path, "error", `link ${t}`, `link to ${t} does not resolve.`));
}

/** Text inside backticks and fenced blocks: where commands are written. */
export function codeText(text: string): string[] {
  const fenced = [...text.matchAll(/^```[^\n]*\n([\s\S]*?)^```/gm)].map((m) => m[1] ?? "");
  const prose = text.replace(/^```[^\n]*\n[\s\S]*?^```/gm, "");
  const spans = [...prose.matchAll(/`([^`\n]+)`/g)].map((m) => m[1] ?? "");
  return [...fenced, ...spans];
}

function readJson(path: string): Record<string, unknown> | undefined {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

/** Script or task names from the manifests in `dir` and every folder above it to the root. */
function namesUpward(root: string, dir: string, file: string, field: string): Set<string> {
  const names = new Set<string>();
  for (let d = dir; ; d = posix.dirname(d)) {
    const value = readJson(join(root, d, file))?.[field];
    if (value && typeof value === "object") for (const k of Object.keys(value)) names.add(k);
    if (d === "." || d === "") break;
  }
  return names;
}

function checkCommands(root: string, file: AgentsFile): Violation[] {
  const dir = posix.dirname(file.path);
  const scripts = namesUpward(root, dir, "package.json", "scripts");
  const tasks = new Set([
    ...namesUpward(root, dir, "deno.json", "tasks"),
    ...namesUpward(root, dir, "deno.jsonc", "tasks"),
  ]);
  const code = codeText(file.text).join("\n");
  const missing = new Set<string>();
  for (const m of code.matchAll(/(?:^|[\s;&|(])yarn[ \t]+([a-z][\w:.-]*)/gm)) {
    const name = m[1] ?? "";
    const known =
      YARN_COMMANDS.has(name) ||
      scripts.has(name) ||
      existsSync(join(root, "node_modules/.bin", name));
    if (!known) missing.add(`yarn ${name}`);
  }
  for (const m of code.matchAll(/(?:^|[\s;&|(])deno[ \t]+task[ \t]+([a-z][\w:.-]*)/gm)) {
    if (!tasks.has(m[1] ?? "")) missing.add(`deno task ${m[1]}`);
  }
  return [...missing].map((c) =>
    finding(
      file.path,
      "error",
      `command ${c}`,
      `\`${c}\` names no script, task or bin: rename it or define it.`,
    ),
  );
}
