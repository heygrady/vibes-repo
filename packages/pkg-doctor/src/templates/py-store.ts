import { CORE } from "./py-store-core.ts";
import { CLI_FILES } from "./py-store-cli.ts";
import { DOCS } from "./py-store-docs.ts";
import { SOURCES } from "./py-store-src.ts";
import { OUTER_TESTS } from "./py-store-tests-outer.ts";
import { TESTS } from "./py-store-tests.ts";
import { fileIn, type PlannedFile, pyproject, readme, type TemplateContext } from "./context.ts";
import { CYCLOPTS } from "./py-cli.ts";

/** The library the store is built on, and where a repo outside vibes-repo gets it. */
export const STORE_GIT = "https://github.com/heygrady/vibes-repo.git";

/** DuckDB is pinned exactly (vibes-store skill, "Pinned tools"); a repo with its own pin edits it. */
const DEPENDENCIES = [CYCLOPTS, "duckdb==1.4.2", "pyarrow>=21", "vibes-store"];

/** Fill the placeholders of a template text: the module, the folder name, the package name. */
function fill(ctx: TemplateContext, text: string): string {
  const values: Record<string, string> = {
    module: ctx.module,
    leaf: ctx.leaf,
    name: ctx.name,
    desc: ctx.description.trim() || `the ${ctx.leaf} data store.`,
  };
  return text.replace(/@(module|leaf|name|desc)@/g, (_, key: string) => values[key] ?? "");
}

/** The text of a template file: placeholders filled, a section sign made a backtick. */
function render(ctx: TemplateContext, text: string): string {
  return fill(ctx, text).replaceAll("§", "`");
}

function sourceLine(ctx: TemplateContext): string {
  const source = ctx.vibesStoreSource;
  if (!source) throw new Error("py-store needs vibesStoreSource (how to reach vibes-store)");
  return `vibes-store = ${source}`;
}

/** The text a repo adds to its `docs/storage.md` Datasets table for the first dataset. */
export function inventoryRow(ctx: TemplateContext): string {
  const cells = [
    "`readings` (toy: replace it)",
    `\`${ctx.name}\``,
    "`toy.py` (replace it)",
    "event_at, available_at, key, value; sorted by event_at",
    "Parquet (zstd), one file per version",
    `\`.local/data/${ctx.leaf}\`: the catalog \`${ctx.leaf}.sqlite\`, versions under \`datasets/\``,
    "none",
    "keep every version; retire marks, never deletes (set the budget)",
    `\`${ctx.module}.open_store().read\``,
  ];
  return `| ${cells.join(" | ")} |`;
}

/** What `new` prints after it has written the package. */
export function storeNotes(ctx: TemplateContext): string[] {
  return [
    `${ctx.leaf}: add this row to the repo's docs/storage.md Datasets table (sharing class too):`,
    `  ${inventoryRow(ctx)}`,
    `${ctx.leaf}: replace the toy dataset (datasets.py, toy.py) and the sharing class, then`,
    `  run: uv run pytest ${ctx.dir}`,
  ];
}

/**
 * A data store (the vibes-store skill; design: vibes-repo .devnotes/projects/07-store-policy,
 * py-store-design.md): a py-cli plus the contracts, the reader, the catalog, the conformance and
 * boundary tests, and the docs. It runs and passes on day one with a toy dataset.
 */
export function pyStore(ctx: TemplateContext): PlannedFile[] {
  const m = ctx.module;
  const scripts = `\n[project.scripts]\n${ctx.leaf} = "${m}.cli:main"\n\n[tool.uv.sources]\n${sourceLine(ctx)}\n`;
  const src = { ...SOURCES, ...CORE, ...CLI_FILES };
  return [
    fileIn(ctx, "pyproject.toml", pyproject(ctx, DEPENDENCIES, scripts)),
    ...Object.entries(src).map(([file, text]) =>
      fileIn(ctx, `src/${m}/${file}`, render(ctx, text)),
    ),
    fileIn(ctx, `src/${m}/commands/__init__.py`, `"""One module per command."""\n`),
    ...Object.entries({ ...TESTS, ...OUTER_TESTS }).map(([file, text]) =>
      fileIn(ctx, `tests/${file}`, render(ctx, text)),
    ),
    ...Object.entries(DOCS).map(([file, text]) => fileIn(ctx, `docs/${file}`, render(ctx, text))),
    fileIn(
      ctx,
      "README.md",
      readme(
        ctx,
        "overview.md",
        [
          `\`${m}.open_store(root).read(dataset, columns, rows)\`: the read API (the only way in)`,
          `\`${m}.SCHEMAS\`: the datasets and their Arrow schemas`,
          `\`${m}.Product\`: what a source declares; a write is checked against it`,
          `\`${ctx.leaf} status | verify | publish\`: the commands (docs/run.md)`,
        ],
        `\`\`\`sh\nuv run ${ctx.leaf} --help\n\`\`\`\n\n`,
      ),
    ),
  ];
}
