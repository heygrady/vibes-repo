/** The CLI: its route table and `main` (the bin, src/cli.ts, only runs it). */
import { cli, type CommandContext, define, lazy } from "gunshi";
import manifest from "../package.json" with { type: "json" };

const NAME = "repo-doctor";

/** The routes: one module per command, loaded only when it runs (cli-feature skill). */
const commands = {
  check: lazy(async () => (await import("./commands/check.ts")).default, {
    name: "check",
    description:
      "The repo layer's findings alone, strict (no baseline: that is pkg-doctor check's); exit 1 on errors",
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
  up: lazy(async () => (await import("./commands/up.ts")).default, {
    name: "up",
    description:
      "yarn up for the external @heygrady/* dependencies only, never the repo's own workspaces (--list prints the names)",
  }),
  links: lazy(async () => (await import("./commands/links.ts")).default, {
    name: "links",
    description: "List the dependencies on other repos' packages, linked and pinned",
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
  registry: lazy(async () => (await import("./commands/registry.ts")).default, {
    name: "registry",
    description:
      "The machine's registry config, ~/.yarnrc.yml and ~/.npmrc from one policy: our scope, its token by name, the age gate; dry run unless --apply",
  }),
  storage: lazy(async () => (await import("./commands/storage.ts")).default, {
    name: "storage",
    description:
      "Read-only storage doctor: assets under .local and .archive against asset.json and docs/storage.md; exit 1 when any is off policy (disk-upkeep skill)",
  }),
  machine: lazy(async () => (await import("./commands/machine.ts")).default, {
    name: "machine",
    description:
      "What the agent CLIs (Claude Code, Codex, agy, Grok) keep on this machine: sizes, what is over 7 days old, retention settings; --prune [--apply] deletes the old through the tools' own commands",
  }),
  "new-repo": lazy(async () => (await import("./commands/new-repo.ts")).default, {
    name: "new-repo",
    description:
      "A new repo from the vibes-repo-example template, renamed and reset (repo-create skill)",
  }),
};

/** The commands that moved from pkg-doctor, for its aliases (one release, then gone). `check` is its own in both; `registry` and `machine` are new. */
export const COMMANDS: readonly string[] = Object.keys(commands).filter(
  (c) => !["check", "registry", "machine"].includes(c),
);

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
