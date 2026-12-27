#!/usr/bin/env node
import { cli, type CommandContext, define, lazy } from "gunshi";
import manifest from "../package.json" with { type: "json" };

const NAME = "vibes-publish";

/** The routes: one module per command, loaded only when it runs (cli-feature skill). */
const commands = {
  status: lazy(async () => (await import("./commands/status.ts")).default, {
    name: "status",
    description: "What the version step would do (read only)",
  }),
  changeset: lazy(async () => (await import("./commands/changeset.ts")).default, {
    name: "changeset",
    description: "Old name of status (kept changesets are gone, ADR 0003)",
  }),
  version: lazy(async () => (await import("./commands/version.ts")).default, {
    name: "version",
    description: "Version from git history: versions, CHANGELOGs, one commit and tag per package",
  }),
  release: lazy(async () => (await import("./commands/release.ts")).default, {
    name: "release",
    description: "The release stages: local, github (with an upstream), web host (CI deploys)",
  }),
  verify: lazy(async () => (await import("./commands/verify.ts")).default, {
    name: "verify",
    description:
      "Verify packed publishable packages: manifest parity, isolated deps, runtime imports, types, and bin --help",
  }),
  "check-commit": lazy(async () => (await import("./commands/check-commit.ts")).default, {
    name: "check-commit",
    description:
      "Validate a commit message file against Conventional Commits 1.0 and workspace scopes (for commit-msg hooks)",
  }),
  ci: lazy(async () => (await import("./commands/ci.ts")).default, {
    name: "ci",
    description:
      "The release workflow's step on main (GitHub mode): tag and publish what a merged version PR brought, then open, update or close the version PR",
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
