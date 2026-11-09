import { getYaml, keysAt } from "../registry/yaml.ts";

const PREAPPROVED = /^npmPreapprovedPackages:[ \t]*(.*)$/m;
const unquote = (s: string): string => s.trim().replace(/^(["'])(.*)\1$/, "$2");

/**
 * The scopes a `.yarnrc.yml` routes to their own registry: each `npmScopes` entry with an
 * `npmRegistryServer`. These are ours (or a collaborator's), so they are exempt from the gate:
 * holding our own fresh versions back protects nothing.
 */
export function routedScopes(yml: string): string[] {
  return keysAt(yml, ["npmScopes"]).filter(
    (scope) => (getYaml(yml, ["npmScopes", scope, "npmRegistryServer"]) ?? "") !== "",
  );
}

/** npm's twin: each `@scope:registry=` line in an `.npmrc`. */
export function npmRoutedScopes(ini: string): string[] {
  const out: string[] = [];
  for (const line of ini.split("\n")) {
    const m = /^\s*@([\w.-]+):registry\s*=\s*\S/.exec(line);
    if (m?.[1] && !out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

/** The globs listed under `npmPreapprovedPackages`, inline (`[...]`) or as a block list. */
export function preapprovedGlobs(yml: string): string[] {
  const inline =
    PREAPPROVED.exec(yml)?.[1]
      ?.replace(/\s+#.*$/, "")
      .trim() ?? "";
  if (inline.startsWith("["))
    return inline
      .replace(/^\[|\]$/g, "")
      .split(",")
      .map(unquote)
      .filter(Boolean);
  // The block list runs over indented items, comment lines and blank lines; only items count.
  const block =
    /^npmPreapprovedPackages:[ \t]*\n((?:[ \t]+-.*\n?|[ \t]*#.*\n?|[ \t]*\n)*)/m.exec(yml)?.[1] ??
    "";
  return block
    .split("\n")
    .flatMap((line) => /^[ \t]+-\s*(.*?)\s*(?:#.*)?$/.exec(line)?.[1] ?? [])
    .map(unquote)
    .filter(Boolean);
}

/** `yml` with `glob` added to `npmPreapprovedPackages` (inline or block list), or the key added. */
export function withPreapproval(yml: string, glob: string): string {
  const inline = PREAPPROVED.exec(yml)?.[1]?.trim() ?? "";
  if (inline === "") {
    if (/^npmPreapprovedPackages:/m.test(yml))
      return yml.replace(/^npmPreapprovedPackages:[ \t]*\n/m, (m) => `${m}  - "${glob}"\n`);
    return `${yml.trimEnd()}${yml.trim() ? "\n\n" : ""}npmPreapprovedPackages: ["${glob}"]\n`;
  }
  if (inline.startsWith("[") && inline.endsWith("]")) {
    const items = inline.slice(1, -1).trim();
    return yml.replace(
      PREAPPROVED,
      `npmPreapprovedPackages: [${items ? `${items}, ` : ""}"${glob}"]`,
    );
  }
  throw new Error(
    `.yarnrc.yml: cannot add ${glob} to npmPreapprovedPackages (${inline}): add it by hand`,
  );
}

/** Yarn's `npmMinimalAgeGate` in days: minutes as a number, or a duration (`7d`, `12h`, `1w`). */
export function gateDays(value: string | undefined): number | undefined {
  if (value === undefined || value === "") return undefined;
  const m = /^(\d+(?:\.\d+)?)\s*(m|h|d|w)?$/.exec(value.trim());
  if (!m) return Number.NaN;
  const minutes = { m: 1, h: 60, d: 1440, w: 10080 }[m[2] ?? "m"] ?? 1;
  return (Number(m[1]) * minutes) / 1440;
}
