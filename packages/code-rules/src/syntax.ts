/**
 * Just enough lexing for the rules: blank out comments (and, with `blankStrings`, string contents)
 * keeping line breaks, so regexes see code only. Not a parser: regex literals and nested template
 * literals are not tracked.
 */
export function stripTsComments(text: string, options: { blankStrings?: boolean } = {}): string {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const ch = text[i] ?? "";
    const next = text[i + 1] ?? "";
    if (ch === "/" && next === "/") {
      while (i < text.length && text[i] !== "\n") {
        out += " ";
        i += 1;
      }
    } else if (ch === "/" && next === "*") {
      const end = text.indexOf("*/", i + 2);
      const stop = end === -1 ? text.length : end + 2;
      out += text.slice(i, stop).replaceAll(/[^\n]/g, " ");
      i = stop;
    } else if (ch === '"' || ch === "'" || ch === "`") {
      let j = i + 1;
      while (j < text.length && text[j] !== ch) j += text[j] === "\\" ? 2 : 1;
      const literal = text.slice(i, j + 1);
      out += options.blankStrings
        ? `${ch}${literal.slice(1, -1).replaceAll(/[^\n]/g, " ")}${ch}`
        : literal;
      i = j + 1;
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

/** Blank out `#` comments and triple-quoted strings (docstrings) in Python source. */
export function stripPyComments(text: string): string {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const ch = text[i] ?? "";
    const triple = text.slice(i, i + 3);
    if (triple === '"""' || triple === "'''") {
      const end = text.indexOf(triple, i + 3);
      const stop = end === -1 ? text.length : end + 3;
      out += text.slice(i, stop).replaceAll(/[^\n]/g, " ");
      i = stop;
    } else if (ch === "#") {
      while (i < text.length && text[i] !== "\n") i += 1;
    } else if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== ch && text[j] !== "\n") j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j + 1;
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

/**
 * Module specifiers a TS/JS/Astro file imports or re-exports from. Statements are found in a copy
 * with strings blanked (so code inside strings never counts) and the specifier is read back from
 * the same offsets in the original; both copies keep every character's position.
 */
export function tsImportSpecifiers(text: string): string[] {
  const code = stripTsComments(text);
  const blank = stripTsComments(text, { blankStrings: true });
  const patterns = [
    /\b(?:import|export)\s[^;]*?\bfrom\s*(["'])/dg,
    /\bimport\s*(["'])/dg,
    /\bimport\s*\(\s*(["'])/dg,
  ];
  const specifiers: string[] = [];
  for (const re of patterns) {
    for (const match of blank.matchAll(re)) {
      const open = match.indices?.[1]?.[0];
      if (open === undefined) continue;
      const close = code.indexOf(code[open] ?? "", open + 1);
      if (close > open) specifiers.push(code.slice(open + 1, close));
    }
  }
  return specifiers;
}

/** Absolute modules a Python file imports (`from a.b import c` -> `a.b`, `import a.b` -> `a.b`). */
export function pyImportModules(code: string): string[] {
  const from = [...code.matchAll(/^\s*from\s+([A-Za-z_][\w.]*)\s+import\b/gm)].map(
    (m) => m[1] ?? "",
  );
  const plain = [...code.matchAll(/^\s*import\s+([^\n]+)/gm)].flatMap((m) =>
    (m[1] ?? "").split(",").map((part) => part.trim().split(/\s+/)[0] ?? ""),
  );
  return [...from, ...plain].filter(Boolean);
}
