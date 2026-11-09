export interface Example {
  readonly dir: string;
  /** The libraries it uses: kept with it. */
  readonly needs: readonly string[];
  readonly what: string;
  /** A `.yarnrc.yml` package extension only it needs. */
  readonly yarnExtension?: string;
  /** A root Python dev dependency only it needs (and its pytest warning filter). */
  readonly pyDev?: string;
  /** What prose calls it besides its folder (`Astro`): a line naming it once it is dropped is listed. */
  readonly words?: readonly string[];
}

/** The template's example workspaces, by the kind `--keep` names them. */
export const EXAMPLES = {
  ts: { dir: "packages/example-ts", needs: [], what: "TS library" },
  py: { dir: "packages/example-py", needs: [], what: "Python library" },
  astro: {
    dir: "apps/example-app",
    needs: ["ts"],
    what: "Astro app (uses ts)",
    yarnExtension: "@astrojs/check",
    words: ["Astro", "Playwright"],
  },
  api: {
    dir: "apps/example-api",
    needs: ["py"],
    what: "FastAPI app (uses py)",
    pyDev: "httpx",
    words: ["FastAPI"],
  },
  "cli-ts": { dir: "tools/example-cli-ts", needs: ["ts"], what: "TS CLI tool, gunshi (uses ts)" },
  "cli-py": {
    dir: "tools/example-cli-py",
    needs: ["py"],
    what: "Python CLI tool, cyclopts (uses py)",
  },
} as const satisfies Record<string, Example>;

export type ExampleKind = keyof typeof EXAMPLES;

export const EXAMPLE_KINDS = Object.keys(EXAMPLES) as ExampleKind[];

export function isExampleKind(kind: string): kind is ExampleKind {
  return Object.hasOwn(EXAMPLES, kind);
}

/** What to keep: the kinds asked for plus the libraries they use, in the table's order. */
export function resolveKeep(asked: readonly ExampleKind[]): {
  keep: ExampleKind[];
  added: ExampleKind[];
} {
  const wanted = new Set<ExampleKind>(asked);
  for (const kind of asked) for (const need of EXAMPLES[kind].needs) wanted.add(need);
  const keep = EXAMPLE_KINDS.filter((k) => wanted.has(k));
  return { keep, added: keep.filter((k) => !asked.includes(k)) };
}
