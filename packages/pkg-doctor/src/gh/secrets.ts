import type { Context } from "./context.ts";
import { secretRefs } from "./context.ts";
import { ok, type Row, warn } from "./row.ts";
import { ghJson, type Runner } from "./runner.ts";

/** Secret names in a store (`gh secret list` prints `NAME<tab>updated` when piped); never values. */
function storeNames(
  run: Runner,
  repo: string,
  app: "actions" | "dependabot",
): string[] | undefined {
  const done = run("gh", ["secret", "list", "-R", repo, "--app", app]);
  if (done.status !== 0) return undefined;
  return done.stdout
    .split("\n")
    .map((line) => line.split("\t")[0]?.trim() ?? "")
    .filter(Boolean)
    .toSorted();
}

/**
 * Each secret a workflow (Actions store) or `dependabot.yml` (Dependabot's own store) reads must
 * be in its store; names only. Secrets nothing reads are listed, since a repo keeps only what CI
 * needs.
 */
export function checkSecrets(run: Runner, ctx: Context): Row[] {
  const wanted = {
    actions: secretRefs([...ctx.workflows.values()].join("\n")),
    dependabot: secretRefs(ctx.dependabot ?? ""),
  };
  return (["actions", "dependabot"] as const).flatMap((app): Row[] => {
    const check = `${app} secrets`;
    const have = storeNames(run, ctx.repo, app);
    if (have === undefined) return [warn(check, "cannot list them (the token needs repo admin)")];
    if (app === "actions" && have.length === 0 && wanted.actions.length === 0)
      return [ok(check, "none, and no workflow reads one")];
    const rows = wanted[app]
      .filter((name) => !have.includes(name))
      .map((name) =>
        warn(
          check,
          `${name} is read by ${app === "actions" ? "a workflow" : "dependabot.yml"} and is not set`,
          `gh secret set ${name} -R ${ctx.repo}${app === "dependabot" ? " --app dependabot" : ""}`,
        ),
      );
    if (rows.length > 0) return rows;
    const extra = have.filter((name) => !wanted[app].includes(name));
    const note = extra.length > 0 ? `; nothing reads ${extra.join(", ")}` : "";
    return [ok(check, `${have.join(", ") || "none"}${note}`)];
  });
}

/** Who can push; a repo in GitHub mode has its second human here. */
export function checkCollaborators(run: Runner, ctx: Context): Row {
  const people = ghJson<{ login: string; role_name?: string }[]>(run, [
    "api",
    `repos/${ctx.repo}/collaborators`,
  ]);
  if (people === undefined)
    return warn("collaborators", "cannot list them (the token needs repo admin)");
  const list = people.map((p) => `${p.login} ${p.role_name ?? "?"}`).join(", ");
  if (ctx.prs && people.length < 2)
    return warn(
      "collaborators",
      `${list || "none"}: GitHub mode is for collaborating`,
      `gh api -X PUT repos/${ctx.repo}/collaborators/<login> -f permission=write`,
    );
  return ok("collaborators", list);
}
