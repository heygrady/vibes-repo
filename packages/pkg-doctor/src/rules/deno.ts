import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../finding.ts";
import type { RuleId } from "../layers.ts";
import { jsTestsOutsideTests } from "../tests-layout.ts";
import { isDenoOnly, type WorkspaceDir } from "@heygrady/repo-doctor";

/**
 * A legacy Deno member (`deno.json` alone): Deno is a per-package exception, so the member is
 * warned to migrate to a `package.json` (its `deno.json` stays only if it needs a web API Node
 * lacks, with `"test": "deno test"`). It still gets the checks every workspace does: tests in
 * `tests/`, a README and docs. Tests beside the code are the Deno convention, so `fix` leaves them.
 */
export function checkDeno(root: string, w: WorkspaceDir): Finding[] {
  if (!isDenoOnly(w)) return [];
  const out: Finding[] = [];
  const warn = (rule: RuleId, message: string): void => {
    out.push({ rule, severity: "warning", path: w.dir, message, fixable: false });
  };
  warn(
    "deno-only",
    "deno.json with no package.json: migrate to package.json; Deno is a per-package exception (toolchain skill).",
  );
  const stray = jsTestsOutsideTests(root, w.dir);
  if (stray.length > 0)
    warn("tests-layout", `${stray.length} test file(s) outside tests/ (e.g. ${stray[0]}).`);
  else if (!existsSync(join(root, w.dir, "tests"))) warn("tests", "no tests/ folder.");
  if (!existsSync(join(root, w.dir, "README.md")))
    warn("readme", "no README.md saying what it owns.");
  if (!existsSync(join(root, w.dir, "docs")))
    warn("docs", "no docs/ saying how it works (mirrors the code; test-doctor skill).");
  return out;
}
