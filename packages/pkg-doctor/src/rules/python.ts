import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../finding.ts";
import type { RuleId } from "../layers.ts";
import { hasTestsFolder, strayTests } from "../tests-layout.ts";
import {
  moduleName,
  readText,
  section,
  sectionText,
  stringValue,
  type WorkspaceDir,
} from "@heygrady/repo-doctor";

/** A Python workspace: src/<module>/ layout, tests, README, a build backend, requires-python. */
export function checkPython(root: string, w: WorkspaceDir): Finding[] {
  if (!w.hasPyproject || w.hasPackageJson) return [];
  const toml = readText(root, `${w.dir}/pyproject.toml`);
  const name = w.name ?? "";
  const module = moduleName(name);
  const out: Finding[] = [];
  const warn = (rule: RuleId, message: string): void => {
    out.push({ rule, severity: "warning", path: w.dir, message, fixable: false });
  };
  if (!name) warn("python-name", "pyproject.toml has no [project] name.");
  if (!existsSync(join(root, w.dir, "src", module, "__init__.py")))
    warn(
      "python-layout",
      `no src/${module}/__init__.py: move the code into src/${module}/ (package-doctor skill, flat to src).`,
    );
  const virtual = /^package\s*=\s*false/m.test(sectionText(toml, "tool.uv"));
  if (!section(toml, "build-system") && !virtual)
    out.push({
      rule: "python-build",
      severity: "error",
      path: w.dir,
      message:
        "no [build-system] and no [tool.uv] package = false: uv will try to build it with setuptools. Add a backend, or mark it virtual.",
      fixable: false,
    });
  const requires = stringValue(toml, "project", "requires-python");
  if (!requires) warn("python-requires", "no requires-python; copy the root's.");
  else if (requires.includes("<"))
    warn(
      "python-requires",
      `requires-python "${requires}" has an upper cap: drop it (toolchain skill, Python version).`,
    );
  const stray = strayTests(root, w.dir, true);
  if (stray.length > 0)
    out.push({
      rule: "tests-layout",
      severity: "warning",
      path: w.dir,
      message: `${stray.length} test file(s) outside tests/ (e.g. ${stray[0]?.from}).`,
      fixable: true,
    });
  else if (!hasTestsFolder(root, w.dir)) warn("tests", "no tests/ folder.");
  if (!existsSync(join(root, w.dir, "README.md")))
    warn("readme", "no README.md saying what it owns.");
  if (!existsSync(join(root, w.dir, "docs")))
    warn("docs", "no docs/ saying how it works (mirrors src/; test-doctor skill).");
  return out;
}
