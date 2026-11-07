import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export function sh(root: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, VIBES_HOOKS: "off" },
  }).trim();
}

export function write(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

export function read(root: string, path: string): string {
  return readFileSync(join(root, path), "utf8");
}

/** Write a file and commit it with this message. */
export function commit(root: string, path: string, text: string, message: string): string {
  write(root, path, text);
  sh(root, "add", path);
  sh(root, "commit", "-q", "-m", message);
  return sh(root, "rev-parse", "HEAD");
}

export const NODE_MANIFEST = `{\n  "name": "@demo/web",\n  "version": "0.0.0",\n  "private": true\n}\n`;
export const PY_MANIFEST = `[project]\nname = "store"\nversion = "0.0.0"\n\n[tool.x]\nversion = "9"\n`;

/**
 * A repo opted in to changesets with two packages at 0.0.0: `packages/web` (node, `@demo/web`)
 * and `packages/store` (a uv member, `store`), created in one `chore: init` commit.
 */
export function tempRepo(): string {
  const root = mkdtempSync(join(tmpdir(), "vibes-publish-"));
  sh(root, "init", "-q", "-b", "main");
  sh(root, "config", "user.email", "test@example.com");
  sh(root, "config", "user.name", "Test");
  write(root, "package.json", `{ "name": "demo", "private": true }\n`);
  write(root, ".changeset/config.json", "{}\n");
  write(root, ".changeset/README.md", "# changesets\n");
  write(root, "packages/web/package.json", NODE_MANIFEST);
  write(root, "packages/store/pyproject.toml", PY_MANIFEST);
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "chore: init");
  return root;
}
