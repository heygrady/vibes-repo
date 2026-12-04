import { resolve } from "node:path";
import { define } from "gunshi";
import { createRepo, type RepoReport } from "../new-repo/create.ts";
import { EXAMPLE_KINDS, EXAMPLES, type ExampleKind, isExampleKind } from "../new-repo/examples.ts";
import { DEFAULT_TEMPLATE, openTemplate } from "../new-repo/source.ts";

const USAGE = `repo-doctor new-repo <path> --name <name> [--keep ${EXAMPLE_KINDS.join(",")}|none] [--remote <url>] [--template <repo>] [--dry-run]`;

function usage(why: string): void {
  console.error(`repo-doctor: ${why}; usage: ${USAGE}`);
  process.exitCode = 2;
}

function print(report: RepoReport, dryRun: boolean, remote?: string): void {
  const { target, templateName, head } = report;
  const kinds = (ks: ExampleKind[]) =>
    ks.map((k) => `${k} (${EXAMPLES[k].dir})`).join(", ") || "none";
  console.log(
    dryRun
      ? `would create ${target} from ${templateName} @ ${head}; wrote nothing`
      : `created ${target} from ${templateName} @ ${head}, git init${remote ? `, origin ${remote}` : ""}`,
  );
  console.log(`  kept: ${kinds(report.kept)}`);
  if (report.added.length > 0) console.log(`  kept as used by those: ${report.added.join(", ")}`);
  console.log(`  dropped: ${kinds(report.dropped)}, with their root registrations`);
  console.log(
    `  renamed ${templateName} in ${report.renamed} files; devnotes, changesets, CHANGELOGs and versions reset`,
  );
  for (const line of report.linked) console.log(`  linked: ${line}`);
  if (report.stale.length > 0)
    console.log(`  still naming a dropped example or removed script: ${report.stale.join(", ")}`);
  if (dryRun) return;
  console.log(`Next (repo-create skill):
  cd ${target}
  yarn && uv sync && yarn vibes-hooks install
  make the kept examples real; fill the "To fill" lines and fix the lines listed above
  yarn fmt && yarn check && yarn test   (fmt: renames shift markdown table widths)
  git add -A && git commit -m "chore(repo): start from ${templateName}"
  add a Customers row in vibes-repo's docs/adopting.md (heygrady/vibes-repo)
  once it is on GitHub, the CI secrets (dry run; the owner applies): repo-doctor gh secrets <owner/repo>
  and the "main by PR only" ruleset (dry run; --apply is standard for every GitHub repo): repo-doctor gh protect <owner/repo>`);
}

export default define({
  args: {
    path: { type: "positional", required: false, description: "Where: a missing or empty folder" },
    name: { type: "string", short: "n", description: "Root name and @<name>/ scope (kebab-case)" },
    keep: {
      type: "string",
      description: `Example workspaces to keep, comma-separated (${EXAMPLE_KINDS.join(",")}), or none; default all`,
    },
    remote: { type: "string", description: "A git remote for origin (the backup); default none" },
    template: {
      type: "string",
      description: `The template: a local checkout, a git URL or owner/repo on GitHub (default ${DEFAULT_TEMPLATE}, cloned shallow)`,
    },
    "dry-run": { type: "boolean", description: "Build it in a temp folder, report, write nothing" },
  },
  run: ({ values }) => {
    const { path, name } = values;
    if (!path || !name) return usage("a path and --name are required");
    // `none`: a repo with no example workspaces (its own come later).
    const keep =
      values.keep?.trim() === "none"
        ? []
        : values.keep
            ?.split(",")
            .map((k) => k.trim())
            .filter(Boolean);
    const unknown = keep?.filter((k) => !isExampleKind(k)) ?? [];
    if (unknown.length > 0) return usage(`no example kind ${unknown.join(", ")}`);
    const dryRun = values["dry-run"] ?? false;
    // Yarn runs bins from the project root; INIT_CWD is where the command was typed.
    const cwd = process.env.INIT_CWD ?? process.cwd();
    const target = resolve(cwd, path);
    const template = openTemplate(values.template ?? DEFAULT_TEMPLATE, cwd);
    try {
      const report = createRepo({
        target,
        name,
        template: template.dir,
        keep: keep as ExampleKind[] | undefined,
        remote: values.remote,
        dryRun,
      });
      print(report, dryRun, values.remote);
    } finally {
      template.release();
    }
  },
});
