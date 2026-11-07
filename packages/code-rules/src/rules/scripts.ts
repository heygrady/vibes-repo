import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Violation } from "../violation.ts";
import { codeText } from "./agents.ts";

/** The command contract's names (toolchain skill, references/commands.md). */
export const CONTRACT_SCRIPTS: readonly string[] = [
  "fmt",
  "fmt:check",
  "lint",
  "check",
  "test",
  "test:slow",
  "build",
  "dev",
  // The publish skill's registry step, in repos with publish.strategy "registry".
  "release:destinations",
];

/** The two root manifests that hold repo commands, and the field each keeps them in. */
const MANIFESTS = [
  { path: "package.json", field: "scripts", call: "yarn" },
  { path: "deno.json", field: "tasks", call: "deno task" },
  { path: "deno.jsonc", field: "tasks", call: "deno task" },
] as const;

/** A contract name, or a part of one (`check:py`, `test:e2e`, `lint:deno`). */
export function isContractScript(name: string): boolean {
  const base = name.split(":")[0] ?? "";
  return CONTRACT_SCRIPTS.includes(name) || CONTRACT_SCRIPTS.includes(base);
}

/** Names the root AGENTS.md lists in code: `yarn x`, `deno task x`, or a bare `x`. */
function listedNames(text: string): Set<string> {
  const names = new Set<string>();
  for (const code of codeText(text)) {
    for (const m of code.matchAll(/(?:yarn|deno[ \t]+task)[ \t]+([a-z][\w:.-]*)/g)) {
      names.add(m[1] ?? "");
    }
    const bare = code.trim();
    if (/^[a-z][\w:.-]*$/.test(bare)) names.add(bare);
  }
  return names;
}

function readTasks(root: string, path: string, field: string): string[] {
  try {
    const value = (JSON.parse(readFileSync(join(root, path), "utf8")) as Record<string, unknown>)[
      field
    ];
    return value && typeof value === "object" ? Object.keys(value) : [];
  } catch {
    return [];
  }
}

/**
 * A root script or task outside the command contract that the root AGENTS.md does not list:
 * the root holds the contract plus a few named repo commands, and a tool's own commands are
 * documented where its code lives (toolchain skill, "Scripts and tasks: what earns a name").
 */
export function checkRootScripts(root: string): Violation[] {
  const agents = join(root, "AGENTS.md");
  const listed = existsSync(agents) ? listedNames(readFileSync(agents, "utf8")) : new Set();
  return MANIFESTS.flatMap(({ path, field, call }) =>
    existsSync(join(root, path))
      ? readTasks(root, path, field)
          .filter((name) => !isContractScript(name) && !listed.has(name))
          .map((name): Violation => ({
            rule: "root-scripts",
            severity: "error",
            path,
            key: `script ${name}`,
            message: `\`${call} ${name}\`: a root task outside the command contract that AGENTS.md does not list. Document it where its code lives (README or docs/run.md, as a direct call) and delete it, or list it in AGENTS.md's scripts slot.`,
          }))
      : [],
  );
}
