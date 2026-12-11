/**
 * `*` within a segment, `**` across segments, `?` one character, `{a,b}` either; everything else
 * literal.
 */
export function globToRegExp(glob: string): RegExp {
  let out = "";
  let braces = 0;
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i] ?? "";
    if (ch === "{") {
      braces += 1;
      out += "(?:";
    } else if (ch === "}" && braces > 0) {
      braces -= 1;
      out += ")";
    } else if (ch === "," && braces > 0) out += "|";
    else if (ch === "*" && glob[i + 1] === "*") {
      const slash = glob[i + 2] === "/";
      out += slash ? "(?:.*/)?" : ".*";
      i += slash ? 2 : 1;
    } else if (ch === "*") out += "[^/]*";
    else if (ch === "?") out += "[^/]";
    else out += ch.replaceAll(/[.+^${}()|[\]\\]/g, String.raw`\$&`);
  }
  // An unclosed `{` closes at the end rather than making a broken expression.
  return new RegExp(`^${out}${")".repeat(braces)}$`);
}

/** Each pattern compiles once per process: a check tests every file against every glob. */
const compiled = new Map<string, RegExp>();

/**
 * A repo-relative path matches a pattern when the glob matches it or any folder above it, so
 * `tools/project-*` covers every file in those folders.
 */
export function matchesPath(path: string, pattern: string): boolean {
  let re = compiled.get(pattern);
  if (re === undefined) {
    re = globToRegExp(pattern.replace(/^\.\//, "").replace(/\/+$/, ""));
    compiled.set(pattern, re);
  }
  const parts = path.split("/");
  return parts.some((_, i) => re.test(parts.slice(0, i + 1).join("/")));
}
