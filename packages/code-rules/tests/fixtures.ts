import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { SourceFile, Workspace } from "../src/index.ts";

export function workspace(dir: string, overrides: Partial<Workspace> = {}): Workspace {
  const [top = "", name = ""] = dir.split("/");
  const kind = top === "apps" ? "app" : top === "tools" ? "tool" : "package";
  return {
    dir,
    kind,
    language: "node",
    name: `@demo/${name}`,
    dependsOn: [],
    ...overrides,
  };
}

export function pyWorkspace(dir: string, overrides: Partial<Workspace> = {}): Workspace {
  const name = `demo-${dir.split("/")[1] ?? ""}`;
  return workspace(dir, {
    language: "python",
    name,
    module: name.replaceAll("-", "_"),
    ...overrides,
  });
}

export function file(ws: Workspace, inner: string, text = ""): SourceFile {
  return { path: `${ws.dir}/${inner}`, workspace: ws, text };
}

export function lines(count: number): string {
  return "x\n".repeat(count);
}

/** A throwaway repo with these files (path -> contents); `git: true` commits them first. */
export function tempRepo(files: Record<string, string>, options: { git?: boolean } = {}): string {
  const root = mkdtempSync(join(tmpdir(), "code-rules-"));
  write(root, files);
  if (options.git) {
    sh(root, "init", "-q", "-b", "main");
    sh(root, "add", ".");
    sh(root, "-c", "user.email=t@example.com", "-c", "user.name=T", "commit", "-q", "-m", "init");
  }
  return root;
}

export function write(root: string, files: Record<string, string>): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

export function sh(root: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
}

/** A TS package on policy, with a row in the ownership map. */
export function tsPackage(dir: string, name: string): Record<string, string> {
  return {
    [`${dir}/package.json`]: JSON.stringify({ name }),
    [`${dir}/src/index.ts`]: 'export { a } from "./a.ts";\n',
    [`${dir}/src/a.ts`]: "export const a = 1;\n",
  };
}
