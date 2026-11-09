#!/usr/bin/env node
import { COMMANDS as MOVED, main as repoDoctor } from "@heygrady/repo-doctor";
import { cli, type CommandContext, define, lazy } from "gunshi";
import manifest from "../package.json" with { type: "json" };

const NAME = "pkg-doctor";

// A loader each: lazy() keeps its name and description on the loader it is given.
const check = () => async () => (await import("./commands/check.ts")).default;
const CHECK = "Findings for the repo, or only these folders; exit 1 on errors";

/** The one line an alias prints: the command now lives in repo-doctor (aliases go one release after R4). */
const moved = (name: string): string => `moved: yarn repo-doctor ${name}`;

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
  skills: lazy(async () => (await import("./commands/skills.ts")).default, {
    name: "skills",
    description:
      "Link the skills package's core skills (and --add optional ones) into .agents/skills, relatively; repairs absolute and checkout links",
  }),
  storage: lazy(async () => (await import("./commands/storage.ts")).default, {
    name: "storage",
    description:
      "Read-only storage doctor: assets under .local and .archive against asset.json and docs/storage.md; exit 1 when any is off policy (disk-upkeep skill)",
  }),
  // repo-doctor's commands, listed in --help; main() hands them over before parsing.
  ...Object.fromEntries(
    MOVED.map((name) => [name, define({ name, description: moved(name), run: () => {} })]),
  ),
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
  const [command] = argv;
  if (command !== undefined && MOVED.includes(command)) {
    // An alias: repo-doctor runs it in-process (a customer may not have its bin yet).
    console.error(moved(command));
    return repoDoctor(argv);
  }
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
