import type { Context } from "./context.ts";
import { ok, type Row, warn } from "./row.ts";
import { ghJson, type Runner } from "./runner.ts";

/** gh's own login and the scopes of its OAuth token; the token itself is never read or printed. */
export function checkAuth(run: Runner, ctx: Context): Row {
  const done = run("gh", ["auth", "status"]);
  const text = `${done.stdout}\n${done.stderr}`;
  if (done.status !== 0)
    return warn("gh auth", "gh is not logged in (or its token is bad)", "gh auth login");
  const scopes = [...text.matchAll(/Token scopes:\s*(.+)/g)]
    .flatMap((m) => [...(m[1] ?? "").matchAll(/'([^']+)'/g)].map((s) => s[1] ?? ""))
    .toSorted();
  const missing = [
    ...(scopes.includes("repo") ? [] : ["repo"]),
    ...(ctx.workflows.size > 0 && !scopes.includes("workflow") ? ["workflow"] : []),
  ];
  const login = /account (\S+)/.exec(text)?.[1] ?? "?";
  if (missing.length > 0)
    return warn(
      "gh auth",
      `${login}: the token lacks ${missing.join(", ")} (has ${scopes.join(", ") || "none"})`,
      `gh auth refresh -s ${missing.join(",")}`,
    );
  return ok("gh auth", `${login}; scopes ${scopes.join(", ")}`);
}

/**
 * The registry token Yarn uses for the owner's scope: gh's OAuth token cannot do npm on GitHub
 * Packages, so this is a classic token in `~/.yarnrc.yml` (gh-repo skill, Which token does what).
 */
export function checkRegistryToken(run: Runner, ctx: Context): Row | undefined {
  if (ctx.strategy !== "registry") return undefined;
  const done = run("yarn", ["npm", "whoami", "--scope", ctx.owner]);
  // Yarn prints "➤ YN0000: <login>" then "Done in ..."; older output is the bare login.
  const login = done.stdout
    .split("\n")
    .map((line) => line.replace(/^.*YN0000:\s*/, "").trim())
    .find((line) => line !== "" && !line.startsWith("Done"));
  if (done.status === 0) return ok("registry token", `@${ctx.owner} reads as ${login ?? "?"}`);
  return warn(
    "registry token",
    `yarn npm whoami --scope ${ctx.owner} fails: Yarn has no working token for @${ctx.owner}`,
    "a classic token with read:packages in ~/.yarnrc.yml npmRegistries (gh-repo skill)",
  );
}

interface PackageInfo {
  readonly name: string;
  readonly visibility: string;
  readonly repository?: { readonly full_name?: string } | null;
}

/** The npm packages this repo published, and that they are as private as the repo is. */
export function checkPackages(run: Runner, ctx: Context): Row | undefined {
  if (ctx.strategy !== "registry") return undefined;
  const all = ghJson<PackageInfo[]>(run, ["api", "user/packages?package_type=npm&per_page=100"]);
  if (all === undefined)
    return warn(
      "packages",
      "cannot list the owner's npm packages (the token needs read:packages)",
      "gh auth refresh -s read:packages",
    );
  const mine = all.filter((p) => p.repository?.full_name === ctx.repo);
  if (mine.length === 0) return ok("packages", "none published from this repo yet");
  const wrong = mine.filter((p) => ctx.visibility === "private" && p.visibility !== "private");
  if (wrong.length > 0)
    return warn(
      "packages",
      `${wrong.map((p) => `${p.name} is ${p.visibility}`).join(", ")}, but the repo is private`,
      "package settings on github.com (web UI only)",
    );
  return ok("packages", `${mine.length} published, ${mine[0]?.visibility ?? "private"}`);
}
