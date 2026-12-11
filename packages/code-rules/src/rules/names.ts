/** The built-in rules: what an `off` entry may name, and names a pattern rule may not take. */
export const RULES: readonly string[] = [
  "file-size",
  "re-exports",
  "bucket-name",
  "single-module-folder",
  "import-boundary",
  "dependency-direction",
  "ownership-map",
  "main-guard",
  "test-sys-path",
  "agents-md",
  "root-scripts",
  "root-fanout",
];

/** Findings about `code-rules.json` itself; never a rule a repo turns off or declares. */
export const CONFIG_RULE = "config";
