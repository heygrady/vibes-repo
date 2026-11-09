/**
 * Every rule pkg-doctor reports, tagged with the layer that owns it: `repo` (the workspace as a
 * whole: registration, root config, locks, links, storage) or `package` (one workspace's own
 * shape). The layer says where the rule lands when repo-doctor takes the repo layer.
 */
export const LAYERS = {
  manifest: "repo",
  "folder-name": "repo",
  "yarn-workspace": "repo",
  "uv-member": "repo",
  "uv-root-dependency": "repo",
  "uv-source": "repo",
  "python-virtual": "repo",
  "node-internal-dep": "repo",
  "dependency-level": "repo",
  "lock-stale": "repo",
  hooks: "repo",
  config: "repo",
  "vibes-config": "repo",
  "vibes-home": "repo",
  "yarn-github-scope": "repo",
  "cross-repo-link": "repo",
  "storage-bad-record": "repo",
  "storage-undesignated": "repo",
  "storage-unverified": "repo",
  "storage-no-lease": "repo",
  "storage-lease-expired": "repo",
  "storage-over-budget": "repo",
  "node-name": "package",
  "node-esm": "package",
  "node-exports": "package",
  "node-entry": "package",
  "deno-only": "package",
  "python-name": "package",
  "python-layout": "package",
  "python-build": "package",
  "python-requires": "package",
  "tests-layout": "package",
  tests: "package",
  readme: "package",
  docs: "package",
  publish: "package",
  "slow-script": "package",
  "e2e-script": "package",
  "dependency-unused": "package",
  "dependency-undeclared": "package",
  "skills-catalog": "package",
} as const satisfies Record<string, "repo" | "package">;

export type RuleId = keyof typeof LAYERS;
export type Layer = (typeof LAYERS)[RuleId];
