#!/usr/bin/env node
import { cli, type CommandContext, define, lazy } from "gunshi";
import manifest from "../package.json" with { type: "json" };

const NAME = "vibes-flow";

/** The routes: one module per command, loaded only when it runs (cli-feature skill). */
const commands = {
  status: lazy(async () => (await import("./commands/status.ts")).default, {
    name: "status",
    description:
      "Where the work stands: branch, log lines, holds, PR, links, next step (read only)",
  }),
  branch: lazy(async () => (await import("./commands/branch.ts")).default, {
    name: "branch",
    description: 'Open or join the feature branch: <type>/<slug> "<what>"',
  }),
  commit: lazy(async () => (await import("./commands/commit.ts")).default, {
    name: "commit",
    description:
      "--plan: fmt, check, test and the changes grouped by package; --apply <plan>: commit each group, push",
  }),
  ceremony: lazy(async () => (await import("./commands/ceremony.ts")).default, {
    name: "ceremony",
    description:
      "The release ceremony, resumable: pin, check, PR, then land it (GitHub mode) and open --next; outside GitHub mode it versions, waits for CI and merges (--checkpoint, or publish.checkpoint, stops ready to merge; --merge goes on)",
  }),
  land: lazy(async () => (await import("./commands/land.ts")).default, {
    name: "land",
    description:
      "GitHub mode, resumable: wait for the PR's CI, merge it, watch main's release, merge the version PR, watch publish, then pull main and delete the branch everywhere",
  }),
  finish: lazy(async () => (await import("./commands/finish.ts")).default, {
    name: "finish",
    description:
      "Merge the green PR, resync main, delete the branch everywhere (verified), log done; in GitHub mode it is land",
  }),
  hold: lazy(async () => (await import("./commands/hold.ts")).default, {
    name: "hold",
    description: "Write a HOLD line for a known snag; it blocks the merge",
  }),
  unhold: lazy(async () => (await import("./commands/unhold.ts")).default, {
    name: "unhold",
    description: "Clear an open hold",
  }),
  working: lazy(async () => (await import("./commands/working.ts")).default, {
    name: "working",
    description:
      'Declare work in a package for a while: <package> --for 2h "<why>" (status shows it; whole-tree commit passes leave it out); --done ends it',
  }),
  board: lazy(async () => (await import("./commands/board.ts")).default, {
    name: "board",
    description:
      "Write .devnotes/board.md from the tracks' Now and the tickets (--stdout prints it); for a repo that does not commit its board",
  }),
  log: lazy(async () => (await import("./commands/log.ts")).default, {
    name: "log",
    description: "Log upkeep: `log close <branch>` writes the late done line",
  }),
};

const entry = define({
  name: NAME,
  run: () => {
    console.error(`${NAME}: name a command; run "${NAME} --help" for the list`);
    process.exitCode = 2;
  },
});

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
