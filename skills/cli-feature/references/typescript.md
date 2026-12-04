# TypeScript CLIs: gunshi

gunshi `^0.37.3` (no dependencies, about 120 KB, Node 22+). Runs from `.ts` source like every
package here: the bin is `./src/cli.ts`, Node strips the types, Vite reads the same file.

## Why gunshi, not citty

Measured 2026-11-06 in a scratch project with the same three-flag command in each:

| Case                              | citty 0.2.2                 | gunshi 0.37.3 (`strict: true`)   |
| --------------------------------- | --------------------------- | -------------------------------- |
| unknown flag `--bogus`            | accepted silently, exit 0   | `Unknown option: --bogus`        |
| `--count` with no value           | accepted as `""`            | refused (string), crash (number) |
| extra positional                  | accepted                    | accepted (the entry refuses it)  |
| bad enum value                    | refused                     | refused                          |
| usage error exit code             | 1                           | thrown; the entry returns 2      |
| in-process tests                  | `runMain` calls `process.exit` | `cli()` returns or throws     |
| lazy subcommands + help text      | yes (help loads every module) | yes (help reads the route's description) |
| startup over bare Node            | about 0 ms                  | about 0 ms                       |

citty is smaller (35 KB) and was the owner's first thought, but making it strict means writing
the parser's job ourselves. cac and commander are chain-style (one fat entry); cleye loads every
command eagerly.

## The entry (`src/cli.ts`)

`pkg-doctor new ts-cli` writes it; the four vibes-repo CLIs use the same text. What it does, top
to bottom:

```ts
const commands = {
  measure: lazy(async () => (await import("./commands/measure.ts")).default, {
    name: "measure",
    description: "Print the width x height of the text, in monospace cells",
  }),
};
```

- **The route table.** `lazy()` keeps the name and description, so `--help` lists every command
  without loading any. Give each route **its own loader function**: `lazy()` stores the meta on
  the function it is given, so two routes sharing one loader end up with one name.
- **The entry command** runs when no command is named: it says so on stderr and exits 2. A tool
  whose bare call means something (`pkg-doctor` = check) makes that command the entry and passes
  `fallbackToEntry: true`, so `pkg-doctor tools/x` still means "check tools/x". A one-command
  tool (`code-rules [root]`) has only the entry.
- **`main(argv): Promise<number>`** runs `cli()` with `strict: true` (unknown flags are errors),
  `renderHeader: null` (no banner on every run), `renderValidationErrors: null` (gunshi would
  print them to stdout), `version` from `package.json` (imported `with { type: "json" }`) and
  `onBeforeCommand: noExtraPositionals`. A thrown `AggregateError` is a usage error: each message
  goes to stderr as `<name>: <message>`, then `run "<name> --help" for usage`, exit 2. Any other
  throw is a failure: one line, exit 1, no stack. A command's own `process.exitCode` is the
  result otherwise; `main` restores the caller's `process.exitCode`, so tests can call it freely.
- **`if (import.meta.main) process.exitCode = await main(process.argv.slice(2));`** runs it as
  a program (Node 24, Deno; true through yarn's bin link too).
- **Exporting `main`** (another package calls it): move the route table and `main` to
  `src/main.ts`, export them from the index, and leave `src/cli.ts` as the shebang, one import and
  the guard. The bin file must stay an entry nothing imports, or `dist/cli.js` is an empty
  re-export (pkg-doctor `bin-entry`).

## A command (`src/commands/<name>.ts`)

```ts
import { define } from "gunshi";
import { measureText } from "@vibes-repo-example/example-ts";
import { readInput } from "../input.ts";

export default define({
  args: {
    text: { type: "positional", required: false, description: "The text (or use --file)" },
    file: { type: "string", short: "f", description: "Read the text from this file" },
    json: { type: "boolean", description: "Print the whole box as JSON, for programs" },
  },
  run: ({ values }) => {
    const text = readInput(values); // throws on an unreadable file: exit 1, one line
    if (text === undefined) {
      console.error("example-cli-ts: measure needs text or --file");
      process.exitCode = 2;
      return;
    }
    const box = measureText(text);
    console.log(values.json ? JSON.stringify(box) : `${box.width} x ${box.height}`);
  },
});
```

- No `name` or `description` here: the route has them.
- `values` is typed from `args`. Types: `string`, `boolean` (`negatable: true` adds `--no-x`),
  `number`, `enum` (`choices: [...] as const`), `positional` (`required: false`,
  `multiple: true`), `custom` (`parse`). `short` is the one-letter alias; `default` shows in help.
- Failure: throw an `Error` whose message is the one line, or print it and set
  `process.exitCode = 1` when there is output to finish first (a check listing its findings).

## Tests

```ts
async function run(...argv: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void out.push(a.join(" ")));
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void err.push(a.join(" ")));
  return { code: await main(argv), out: out.join("\n"), err: err.join("\n") };
}
afterEach(() => vi.restoreAllMocks());
```

Shared by a tool's test files: put it in `tests/fixtures.ts`. The one run as a program:
`spawnSync(process.execPath, [fileURLToPath(new URL("../src/cli.ts", import.meta.url)), ...])`
(`import.meta.dirname` is `string | undefined` under Deno's types).

## Quirks (gunshi 0.37)

- The root `--help` prints the current command's arguments on every command row. Only visible
  when the entry takes arguments (`pkg-doctor`); each `<command> --help` is right.
- `type: "number"` with no value after it crashes inside gunshi (a `TypeError`, exit 1). Prefer
  `string` plus your own parse, or `custom`, until that is fixed upstream.
- Extra positionals pass gunshi; the entry's `noExtraPositionals` refuses them (a command with a
  `multiple` positional takes any number).
