import { describe, expect, it } from "vite-plus/test";
import { checkFolderNames } from "../../src/rules/manifest.ts";
import type { WorkspaceDir } from "../../src/workspaces.ts";

const ws = (dir: string): WorkspaceDir => ({ dir, hasPackageJson: true, hasPyproject: false });

describe("checkFolderNames", () => {
  it("is quiet when every workspace folder name is unique", () => {
    expect(checkFolderNames([ws("apps/web"), ws("packages/core"), ws("tools/cli")])).toEqual([]);
  });

  it("errors on each folder whose name another workspace root also uses, naming the others", () => {
    const findings = checkFolderNames([
      ws("apps/edition"),
      ws("packages/edition"),
      ws("packages/core"),
      ws("tools/edition"),
    ]);
    expect(findings.map((f) => [f.rule, f.severity, f.path, f.fixable])).toEqual([
      ["folder-name", "error", "apps/edition", false],
      ["folder-name", "error", "packages/edition", false],
      ["folder-name", "error", "tools/edition", false],
    ]);
    expect(findings[0]!.message).toContain("packages/edition, tools/edition");
    expect(findings[0]!.message).toContain("edition@<version>");
  });
});
