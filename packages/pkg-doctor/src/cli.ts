#!/usr/bin/env node
import { cli, type CommandContext, lazy } from "gunshi";
import manifest from "../package.json" with { type: "json" };

const NAME = "pkg-doctor";

// A loader each: lazy() keeps its name and description on the loader it is given.
const check = () => async () => (await import("./commands/check.ts")).default;
const CHECK = "Findings for the repo, or only these folders; exit 1 on errors";

/** The routes: one module per command, loaded only when it runs (cli-feature skill). */
const commands = {
  check: lazy(check(), { name: "check", description: CHECK }),
  fix: lazy(async () => (await import("./commands/fix.ts")).default, {
    name: "fix",
    description: "Apply the fixable findings, then list what is left to do by hand",
  }),
  baseline: lazy(async () => (await import("./commands/baseline.ts")).default, {
    name: "baseline",
    description: "Tighten the legacy baseline (only shrinks); --init records it",
  }),
  new: lazy(async () => (await import("./commands/new.ts")).default, {
    name: "new",
    description: "A new workspace on policy, named and built like its siblings",
  }),
  link: lazy(async () => (await import("./commands/link.ts")).default, {
    name: "link",
    description:
      "Link a package from another repo: yarn link's portal, or a uv editable path source",
  }),
  pin: lazy(async () => (await import("./commands/pin.ts")).default, {
    name: "pin",
    description:
      "Switch a link to its portable form: the GitHub Packages range, or a git source at the tag",
  }),
  unlink: lazy(async () => (await import("./commands/pin.ts")).default, {
    name: "unlink",
    description: "The same as pin: drop the link for the published version",
  }),
  links: lazy(async () => (await import("./commands/links.ts")).default, {
    name: "links",
    description: "List the dependencies on other repos' packages, linked and pinned",
  }),
  skills: lazy(async () => (await import("./commands/skills.ts")).default, {
    name: "skills",
    description:
      "Link the skills package's core skills (and --add optional ones) into .agents/skills, relatively; repairs absolute and checkout links",
  }),
  rename: lazy(async () => (await import("./commands/rename.ts")).default, {
    name: "rename",
    description:
      "Give a TS workspace its published name (@<owner>/<repo>-<folder>) everywhere in the repo",
  }),
  gh: lazy(async () => (await import("./commands/gh.ts")).default, {
    name: "gh",
    description:
      "Read-only check of the repo's GitHub side; exit 1 when off. `gh secrets [owner/repo] [--apply]` sets CI secrets from the Keychain; `gh protect [owner/repo] [--apply]` makes the main-by-PR ruleset",
  }),
  storage: lazy(async () => (await import("./commands/storage.ts")).default, {
    name: "storage",
    description:
      "Read-only storage doctor: assets under .local and .archive against asset.json and docs/storage.md; exit 1 when any is off policy (disk-upkeep skill)",
  }),
  "new-repo": lazy(async () => (await import("./commands/new-repo.ts")).default, {
    name: "new-repo",
    description:
      "A new repo from the text-geometry template, renamed and reset (repo-create skill)",
  }),
};

/** No command, or folders in its place, means check: `pkg-doctor`, `pkg-doctor tools/x`. */
const entry = lazy(check(), { name: NAME, description: CHECK });

/** gunshi lets surplus positionals through; a command that takes a fixed number refuses them. */
function noExtraPositionals(ctx: Readonly<CommandContext>): void {
  if (ctx.validationError || ctx.values.help) return;
  const positional = Object.values(ctx.args).filter((a) => a.type === "positional");
  if (positional.some((a) => a.multiple)) return;
  const extra = ctx.positionals.slice(ctx.commandPath.length + positional.length);
  if (extra.length > 0)
    throw new AggregateError([new Error(`unexpected argument: ${extra.join(" ")}`)]);
}

/** Run the CLI and return its exit code: 0 ok, 1 failure, 2 usage (cli-feature skill). */
export async function main(argv: readonly string[]): Promise<number> {
  const outer = process.exitCode;
  process.exitCode = undefined;
  try {
    await cli([...argv], entry, {
      name: NAME,
      version: manifest.version,
      description: manifest.description,
      subCommands: commands,
      fallbackToEntry: true,
      strict: true,
      renderHeader: null,
      renderValidationErrors: null,
      onBeforeCommand: noExtraPositionals,
    });
    return Number(process.exitCode ?? 0);
  } catch (error) {
    const usage = error instanceof AggregateError;
    for (const e of usage ? error.errors : [error])
      console.error(`${NAME}: ${(e as Error).message}`);
    if (usage) console.error(`run "${NAME} --help" for usage`);
    return usage ? 2 : 1;
  } finally {
    process.exitCode = outer;
  }
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
