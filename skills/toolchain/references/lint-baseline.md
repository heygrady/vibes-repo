# The lint baseline (loose mode for `vp lint`)

oxlint has no baseline file, so loose mode for `vp lint` is a pattern, not a tool:
`vp-lint.baseline.json` at the root, a list of oxlint overrides that turn each finding's rule off
for the files that have it, loaded last in `lint.overrides`:

```ts
import lintBaseline from "./vp-lint.baseline.json" with { type: "json" };
// lint: { ..., overrides: [{ files: ["**/*.test.ts"], plugins: ["vitest"] }, ...lintBaseline] },
```

Write it from a run with the baseline empty (`echo '[]' > vp-lint.baseline.json`), after
`vp lint --fix`:

```sh
yarn vp lint -f json > .local/scratch/lint.json
node -e '
const fs = require("node:fs");
const pairs = {};
for (const d of JSON.parse(fs.readFileSync(process.argv[1], "utf8")).diagnostics) {
  const [, plugin, name] = /^([\w-]+)\((.+)\)$/.exec(d.code ?? "") ?? [];
  if (!plugin || /^TS\d+$/.test(name)) continue; // type errors are fixed, not baselined
  const rule = plugin === "eslint" ? name : `${plugin}/${name}`;
  (pairs[rule] ??= new Set()).add(d.filename);
}
const out = Object.keys(pairs).sort().map((r) => ({ files: [...pairs[r]].sort(), rules: { [r]: "off" } }));
fs.writeFileSync("vp-lint.baseline.json", JSON.stringify(out, null, 2) + "\n");
console.log(`${out.length} rules, ${out.reduce((n, o) => n + o.files.length, 0)} rule-file pairs`);
' .local/scratch/lint.json
```

It is coarser than the code-rules baseline: per file and rule, not per finding, so a baselined
file can gain more of the same finding, and nothing tells you it could tighten. What keeps it
honest: a new file, or a new rule in an old file, fails as usual; the data-JSON ignore keeps the
formatter off it ([formatter-scope.md](formatter-scope.md), What vp fmt and vp lint reach); and **regenerating it while
`vp lint` is green only shrinks it**, since a green run has no finding outside it. So tighten by
touch (fix a file's findings when you next change it and delete its entry) or by regenerating on
a green tree at the finish, and commit the smaller file. Its burndown is a ticket like any other
debt. A whole-tree reformat also re-records the size baselines: [reformat.md](reformat.md).

The code-rules and pkg-doctor baselines, and the rest of loose mode, are in the repo-create
skill's [adopting](../../repo-create/references/adopting.md) reference.
