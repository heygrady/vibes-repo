import { define } from "gunshi";
import { createWorkspace, planWorkspace } from "../create.ts";
import { knownKinds } from "../kinds/brands.ts";
import { makeableKinds } from "../kinds/registry.ts";

const USAGE = `pkg-doctor new <kind> <packages|tools|apps>/<name> -d "what it owns" [--dry-run]; kinds: pkg-doctor new --list`;

export default define({
  args: {
    kind: { type: "positional", required: false, description: "What to make (--list shows them)" },
    dir: {
      type: "positional",
      required: false,
      description: "Where: <packages|tools|apps>/<name>",
    },
    description: { type: "string", short: "d", description: "What it owns, in a line" },
    "dry-run": { type: "boolean", description: "List the files it would write; write nothing" },
    list: { type: "boolean", description: "The kinds it can make and what each gets" },
  },
  run: ({ values }) => {
    const root = process.cwd();
    const templates = makeableKinds(knownKinds(root));
    if (values.list) {
      for (const [k, what] of Object.entries(templates)) console.log(`${k}  ${what}`);
      return;
    }
    const { kind, dir } = values;
    const makeable = kind !== undefined && Object.hasOwn(templates, kind);
    if (!kind || !makeable || !dir) {
      console.error(`pkg-doctor: ${kind && !makeable ? `no kind "${kind}"; ` : ""}usage: ${USAGE}`);
      process.exitCode = 2;
      return;
    }
    const description = values.description ?? "";
    const plan = planWorkspace(root, kind, dir, description);
    if (values["dry-run"]) {
      console.log(`would create ${dir} (${plan.name}), writing nothing:`);
      for (const f of plan.files) console.log(`  ${f.path}`);
      if (plan.registersWithUv)
        console.log("  pyproject.toml: uv member, root dependency, uv source");
      if (plan.registersBin) console.log("  package.json: root devDependency, for yarn <bin>");
      return;
    }
    const name = createWorkspace(root, kind, dir, description);
    const install = plan.registersWithUv ? "uv sync" : "yarn";
    console.log(
      `created ${dir} (${name}). Next: ${install}, add its ownership-map row, yarn check.`,
    );
    for (const line of plan.notes) console.log(line);
  },
});
