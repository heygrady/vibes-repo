import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { HookConfig } from "../src/index.ts";
import { tempDir } from "./temp.ts";

/** A formatter that collapses double spaces: easy to see, safe to run twice. */
const FORMATTER = `import { readFileSync, writeFileSync } from "node:fs";
for (const f of process.argv.slice(2)) writeFileSync(f, readFileSync(f, "utf8").replaceAll("  ", " "));
`;

export function sh(root: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, VIBES_HOOKS: "off" },
  }).trim();
}

/** A git repo with one commit, a formatter for `*.txt` and two gates. */
export function tempRepo(): string {
  const root = tempDir("vibes-hooks-");
  sh(root, "init", "-q", "-b", "main");
  sh(root, "config", "user.email", "test@example.com");
  sh(root, "config", "user.name", "Test");
  writeFileSync(join(root, "fmt.mjs"), FORMATTER);
  writeFileSync(join(root, "README.md"), "# demo\n");
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "chore: init");
  return root;
}

export function config(overrides: Partial<HookConfig> = {}): HookConfig {
  return {
    format: [{ pattern: String.raw`\.txt$`, command: ["node", "fmt.mjs"] }],
    gates: [
      // `echo`, not `node -e`: a gate's command is ours to fake, and a node boot per gate is what
      // made these tests lean on the machine's load.
      { name: "check", command: "echo 'code rules: 0 error(s), 2 warning(s)'" },
      { name: "test", command: "echo '3 passed'" },
    ],
    timeoutSeconds: 10,
    block: false,
    skip: [String.raw`\.md$`],
    protectedBranches: [],
    commitMsg: false,
    ...overrides,
  };
}

export function stage(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
  sh(root, "add", path);
}
