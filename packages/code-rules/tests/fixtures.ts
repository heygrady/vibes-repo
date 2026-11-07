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
