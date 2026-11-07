import {
  DOC_NOTE,
  fileIn,
  type PlannedFile,
  pyproject,
  readme,
  type TemplateContext,
} from "./context.ts";

/** A uv member: the siblings' build backend, `src/<module>/`, a pytest test. */
export function pyLibrary(ctx: TemplateContext): PlannedFile[] {
  const m = ctx.module;
  return [
    fileIn(ctx, "pyproject.toml", pyproject(ctx, [])),
    fileIn(ctx, `src/${m}/__init__.py`, `"""${ctx.description}"""\n`),
    fileIn(
      ctx,
      `tests/test_${m}.py`,
      `import ${m}\n\n\ndef test_imports():\n    assert ${m}.__doc__\n`,
    ),
    fileIn(
      ctx,
      "README.md",
      readme(ctx, `${ctx.leaf}.md`, [
        `\`${m}\`: nothing exported yet; a line per export as they land`,
      ]),
    ),
    fileIn(ctx, `docs/${ctx.leaf}.md`, `# ${ctx.leaf}\n\n${DOC_NOTE}`),
  ];
}
