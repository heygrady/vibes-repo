import { describe, expect, it } from "vite-plus/test";
import { checkEntryFiles } from "../src/rules/index.ts";
import { file, pyWorkspace, workspace } from "./fixtures.ts";

const ws = workspace("packages/feeds");
const py = pyWorkspace("packages/feeds");
const messages = (text: string, inner: string, w = ws): string[] =>
  checkEntryFiles([file(w, inner, text)]).map((v) => v.message);

describe("re-exports", () => {
  it("lets index.ts gather named exports", () => {
    const text = `// The surface.\nexport { a, type B } from "./a.ts";\nexport * as c from "./c.ts";\n`;
    expect(messages(text, "src/index.ts")).toEqual([]);
  });

  it("keeps implementation out of index.ts", () => {
    expect(messages(`export const a = 1;\n`, "src/index.ts")).toEqual([
      expect.stringMatching(/holds code beyond imports and exports/),
    ]);
  });

  it("bans export * from", () => {
    expect(messages(`export * from "./a.ts";\n`, "src/index.ts")).toEqual([
      expect.stringMatching(/name each export/),
    ]);
  });

  it("bans re-exports outside index.ts, in both forms", () => {
    expect(messages(`export { a } from "./a.ts";\n`, "src/old-name.ts")).toEqual([
      expect.stringMatching(/belong in index.ts/),
    ]);
    const forwarded = `import { a, b as c } from "./a.ts";\nexport { c };\nconst d = 1;\nexport { d };\n`;
    expect(messages(forwarded, "src/shim.ts")).toEqual([expect.stringMatching(/imported c;/)]);
  });

  it("ignores look-alikes in strings and comments", () => {
    const text = `const s = "export * from 'x'";\n// export { a } from "./a.ts";\nexport const t = s;\n`;
    expect(messages(text, "src/a.ts")).toEqual([]);
  });

  it("lets __init__.py import and list __all__ only", () => {
    const ok = `"""Doc."""\n\nfrom pkg.a import (\n    A,\n    b,\n)\nfrom .c import d\n\n__all__ = ["A", "b", "d"]\n`;
    expect(messages(ok, "src/demo_feeds/__init__.py", py)).toEqual([]);
    const bad = `from pkg.a import A\n\n\ndef helper():\n    return A\n`;
    expect(messages(bad, "src/demo_feeds/__init__.py", py)).toEqual([
      expect.stringMatching(/holds code beyond imports and __all__/),
    ]);
  });

  it("lets index.ts import then list names, the shape of imports plus __all__", () => {
    const text = `import { a } from "./a.ts";\nimport type { B } from "./b.ts";\nexport { a };\nexport type { B };\n`;
    expect(messages(text, "src/index.ts")).toEqual([]);
  });

  it("flags index.ts that mixes re-exports with code", () => {
    const text = `export { a } from "./a.ts";\nfunction helper() {}\n`;
    expect(messages(text, "src/index.ts")).toEqual([
      expect.stringMatching(/holds code beyond imports and exports/),
    ]);
  });

  it("lets __init__.py hold only __all__ and relative re-export imports", () => {
    const text = `from .a import A as A\nimport pkg.b\n\n__all__ = ("A",)\n`;
    expect(messages(text, "src/demo_feeds/__init__.py", py)).toEqual([]);
  });

  it("flags __init__.py with imports plus code, naming the problem", () => {
    const text = `from .a import A\n\n__all__ = ["A"]\n\nVERSION = "1"\n`;
    expect(messages(text, "src/demo_feeds/__init__.py", py)).toEqual([
      "__init__.py holds code beyond imports and __all__; move it into a named module.",
    ]);
  });
});
