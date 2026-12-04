#!/usr/bin/env node
import { cli, type CommandContext, define, lazy } from "gunshi";
import manifest from "../package.json" with { type: "json" };

const NAME = "vibes-hooks";

/** The routes: one module per command, loaded only when it runs (cli-feature skill). */
const commands = {
  install: lazy(async () => (await import("./commands/install.ts")).default, {
    name: "install",
    description: "Write .githooks/ (commit it) and point core.hooksPath at it",
  }),
  "pre-commit": lazy(async () => (await import("./commands/pre-commit.ts")).default, {
    name: "pre-commit",
    description: "Format the staged files, then run the check and test gates quietly",
  }),
  "post-commit": lazy(async () => (await import("./commands/post-commit.ts")).default, {
    name: "post-commit",
    description: "Commit the formatting as style(<scope>): format",
  }),
  "commit-msg": lazy(async () => (await import("./commands/commit-msg.ts")).default, {
    name: "commit-msg",
    description:
      "Check the commit message: Conventional Commits 1.0, the parser vibes-publish versions with (on by default; vibes-hooks.json commitMsg)",
  }),
  "pre-push": lazy(async () => (await import("./commands/pre-push.ts")).default, {
    name: "pre-push",
    description:
      "Refuse a push to a protected branch (main by default; vibes-hooks.json protectedBranches overrides)",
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
