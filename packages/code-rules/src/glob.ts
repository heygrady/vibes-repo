/** `*` within a segment, `**` across segments, `?` one character; everything else literal. */
export function globToRegExp(glob: string): RegExp {
  let out = "";
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i] ?? "";
    if (ch === "*" && glob[i + 1] === "*") {
      const slash = glob[i + 2] === "/";
      out += slash ? "(?:.*/)?" : ".*";
      i += slash ? 2 : 1;
    } else if (ch === "*") out += "[^/]*";
    else if (ch === "?") out += "[^/]";
    else out += ch.replaceAll(/[.+^${}()|[\]\\]/g, String.raw`\$&`);
  }
  return new RegExp(`^${out}$`);
}

/**
 * A repo-relative path matches a pattern when the glob matches it or any folder above it, so
 * `tools/project-*` covers every file in those folders.
 */
export function matchesPath(path: string, pattern: string): boolean {
  const re = globToRegExp(pattern.replace(/^\.\//, "").replace(/\/+$/, ""));
  const parts = path.split("/");
  return parts.some((_, i) => re.test(parts.slice(0, i + 1).join("/")));
}
