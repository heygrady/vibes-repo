/**
 * A fixture brand for the tests (docs/brands.md): one kind, one rule keyed to it, a release step
 * in the local stage and an explicit no-op in the others. Plain JS, as a published brand's entry is.
 */
const manifest = (ctx) =>
  `${JSON.stringify({ name: ctx.name, version: "0.0.0", type: "module", exports: { ".": "./src/index.ts" } }, null, 2)}\n`;

export default {
  brandApi: 1,
  name: "demo",
  kinds: {
    "ts-widget": {
      manifest: "package.json",
      describe: "a demo widget: package.json, src/index.ts, a test, README, docs/",
      make: (ctx) => [
        { path: `${ctx.dir}/package.json`, text: manifest(ctx) },
        { path: `${ctx.dir}/src/index.ts`, text: "export const widget = 1;\n" },
        { path: `${ctx.dir}/tests/index.test.ts`, text: "" },
        { path: `${ctx.dir}/README.md`, text: `# ${ctx.leaf}\n\n${ctx.description}\n` },
        { path: `${ctx.dir}/docs/widget.md`, text: "" },
      ],
    },
  },
  rules: [
    {
      id: "widget-doc",
      kinds: ["ts-widget"],
      check: (w) => (w.has("WIDGET.md") ? [] : [{ severity: "error", message: "no WIDGET.md" }]),
    },
  ],
  release: (pkg, stage) =>
    stage === "local"
      ? { name: "announce", run: (p) => `announced ${p.tag}` }
      : { name: "announce", noOp: `nothing to announce in ${stage}` },
  skills: ["widget-feature"],
};
