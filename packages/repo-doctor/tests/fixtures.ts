import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** A valid vibes.json, which every fixture repo gets unless it says otherwise. */
export const VIBES_JSON = JSON.stringify({
  kind: "library",
  visibility: "private",
  publish: { strategy: "tags" },
  environments: { local: {}, ci: {} },
});

/** The pre-push hook `vibes-hooks install` writes; every fixture repo has it unless it says otherwise. */
const PRE_PUSH = "#!/bin/sh\n# vibes-hooks\nexec yarn vibes-hooks pre-push\n";

/** A throwaway repo with the given files (path -> contents; `null` leaves a default file out). */
export function repo(files: Record<string, string | null>): string {
  const root = mkdtempSync(join(tmpdir(), "repo-doctor-"));
  for (const [path, text] of Object.entries({
    "vibes.json": VIBES_JSON,
    ".githooks/pre-push": PRE_PUSH,
    ...files,
  })) {
    if (text === null) continue;
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

export const ROOT_PACKAGE = JSON.stringify({
  name: "demo",
  private: true,
  workspaces: ["packages/*", "tools/*"],
  // The root tooling every workspace's tests lean on (toolchain dependencies.md).
  devDependencies: { "vite-plus": "*" },
});

export const ROOT_PYPROJECT = `[project]
name = "demo"
requires-python = ">=3.12,<3.14"
dependencies = ["alpha"]

[tool.uv]
package = false

[tool.uv.workspace]
members = [
  "packages/alpha",
]

[tool.uv.sources]
alpha = { workspace = true }

[dependency-groups]
dev = ["pytest>=8"]
`;
