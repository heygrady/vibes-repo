import {
  fileIn,
  libraryFields,
  packConfig,
  type PlannedFile,
  readme,
  type TemplateContext,
} from "./context.ts";

/** The gunshi range the CLI templates start from (cli-feature skill). */
export const GUNSHI = "^0.37.3";

/**
 * The entry every TS CLI shares (cli-feature skill): the route table, then `main(argv)`, which
 * runs gunshi strictly and turns the outcome into an exit code (0 ok, 1 failure, 2 usage).
 */
export function cliEntry(bin: string, routes: string): string {
  return `#!/usr/bin/env node
import { cli, type CommandContext, define, lazy } from "gunshi";
import manifest from "../package.json" with { type: "json" };

const NAME = ${JSON.stringify(bin)};

/** The routes: one module per command, loaded only when it runs (cli-feature skill). */
const commands = {
${routes}};

const entry = define({
  name: NAME,
  run: () => {
    console.error(\`\${NAME}: name a command; run "\${NAME} --help" for the list\`);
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
    throw new AggregateError([new Error(\`unexpected argument: \${extra.join(" ")}\`)]);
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
      console.error(\`\${NAME}: \${(e as Error).message}\`);
    if (usage) console.error(\`run "\${NAME} --help" for usage\`);
    return usage ? 2 : 1;
  } finally {
    process.exitCode = outer;
  }
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
`;
}

/** One route-table entry: the command's name, its one-line help, its module. */
export function route(name: string, description: string): string {
  return `  ${JSON.stringify(name)}: lazy(async () => (await import("./commands/${name}.ts")).default, {
    name: ${JSON.stringify(name)},
    description: ${JSON.stringify(description)},
  }),
`;
}

const COMMAND = `import { define } from "gunshi";
import { greet } from "../greet.ts";

export default define({
  args: {
    name: { type: "positional", required: false, description: "Who to greet (default: world)" },
    json: { type: "boolean", description: "Print JSON, for programs" },
  },
  run: ({ values }) => {
    const greeting = greet(values.name ?? "world");
    console.log(values.json ? JSON.stringify({ greeting }) : greeting);
  },
});
`;

const TEST = `import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import manifest from "../package.json" with { type: "json" };
import { main } from "../src/cli.ts";

/** Run the CLI in-process and keep what it printed. */
async function run(...argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void out.push(a.join(" ")));
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void err.push(a.join(" ")));
  const code = await main(argv);
  return { code, out: out.join("\\n"), err: err.join("\\n") };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the command line", () => {
  it("lists its commands with --help", async () => {
    const { code, out } = await run("--help");
    expect(code).toBe(0);
    expect(out).toContain("hello");
  });

  it("prints the package version with --version", async () => {
    expect(await run("--version")).toMatchObject({ code: 0, out: manifest.version });
  });

  it("exits 2 with a message on stderr for an unknown flag", async () => {
    const { code, err } = await run("hello", "--bogus");
    expect(code).toBe(2);
    expect(err).toContain("Unknown option: --bogus");
  });

  it("greets on stdout, or as JSON with --json", async () => {
    expect(await run("hello", "ada")).toMatchObject({ code: 0, out: "hello, ada" });
    expect(JSON.parse((await run("hello", "--json")).out)).toEqual({ greeting: "hello, world" });
  });
});
`;

/** A TS CLI tool: a bin at `src/cli.ts`, one command module, gunshi, tests that drive `main`. */
export function tsCli(ctx: TemplateContext): PlannedFile[] {
  const lib = libraryFields(ctx, true);
  const pkg = {
    name: ctx.name,
    version: "0.0.0",
    description: ctx.description,
    ...(lib.repository ? { repository: lib.repository } : {}),
    bin: { [ctx.leaf]: "./src/cli.ts" },
    files: lib.files,
    type: "module",
    exports: { ".": "./src/index.ts" },
    publishConfig: lib.publishConfig,
    scripts: lib.scripts,
    dependencies: { gunshi: GUNSHI },
  };
  const run = `# Running ${ctx.leaf}\n\n\`${ctx.leaf} <command> [options]\` (\`yarn ${ctx.leaf}\` in the repo). \`--help\` lists the\ncommands, \`<command> --help\` the options, \`--version\` prints the package version.\n\n- \`hello [name] [--json]\`: prints a greeting on stdout; \`--json\` prints \`{ "greeting": ... }\`.\n\nResults go to stdout, messages to stderr. Exit codes: 0 ok, 1 failure, 2 usage (an unknown\ncommand or flag, a missing or extra argument).\n`;
  return [
    fileIn(ctx, "package.json", `${JSON.stringify(pkg, null, 2)}\n`),
    fileIn(ctx, "vite.config.ts", packConfig(true)),
    fileIn(ctx, "src/cli.ts", cliEntry(ctx.leaf, route("hello", "Print a greeting"))),
    fileIn(ctx, "src/commands/hello.ts", COMMAND),
    fileIn(
      ctx,
      "src/greet.ts",
      `/** The greeting for a name. */\nexport function greet(name: string): string {\n  return \`hello, \${name}\`;\n}\n`,
    ),
    fileIn(ctx, "src/index.ts", `export { greet } from "./greet.ts";\n`),
    fileIn(ctx, "tests/cli.test.ts", TEST),
    fileIn(
      ctx,
      "README.md",
      readme(
        ctx,
        "run.md",
        [`\`${ctx.leaf} hello\`: print a greeting`, "`greet(name)`: the greeting for a name"],
        `\`\`\`sh\nyarn ${ctx.leaf} --help\n\`\`\`\n\n`,
      ),
    ),
    fileIn(ctx, "docs/run.md", run),
  ];
}
