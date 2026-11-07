/** Just enough TOML for workspace manifests: sections, string arrays, table keys. */

export interface Span {
  readonly start: number;
  readonly end: number;
}

/** The body of `[name]`, from after its header line to the next header (or the end). */
export function section(toml: string, name: string): Span | undefined {
  const header = new RegExp(`^\\[${name.replaceAll(".", "\\.")}\\][ \\t]*$`, "m").exec(toml);
  if (!header) return undefined;
  const start = header.index + header[0].length;
  const next = /^\[/m.exec(toml.slice(start));
  return { start, end: next ? start + next.index : toml.length };
}

export function sectionText(toml: string, name: string): string {
  const span = section(toml, name);
  return span ? toml.slice(span.start, span.end) : "";
}

/** The `key = [ ... ]` array inside a section: its span in the file and its string items. */
export function stringArray(
  toml: string,
  sectionName: string,
  key: string,
): { span: Span; items: string[] } | undefined {
  const sec = section(toml, sectionName);
  if (!sec) return undefined;
  const body = toml.slice(sec.start, sec.end);
  // Quoted strings are matched whole: extras like `psycopg[binary]` contain brackets.
  const match = new RegExp(`^${key}\\s*=\\s*\\[((?:"[^"]*"|[^\\]"])*)\\]`, "m").exec(body);
  if (!match) return undefined;
  const items = [...(match[1] ?? "").matchAll(/"([^"]*)"/g)].map((m) => m[1] ?? "");
  const start = sec.start + match.index;
  return { span: { start, end: start + match[0].length }, items };
}

/** Requirement strings reduced to distribution names (`pypdfium2>=5` -> `pypdfium2`). */
export function requirementName(requirement: string): string {
  return /^[A-Za-z0-9._-]+/.exec(requirement)?.[0] ?? requirement;
}

/** Keys of a table such as `[tool.uv.sources]`. */
export function tableKeys(toml: string, sectionName: string): string[] {
  const body = sectionText(toml, sectionName);
  return [...body.matchAll(/^([A-Za-z0-9._-]+)\s*=/gm)].map((m) => m[1] ?? "");
}

export function stringValue(toml: string, sectionName: string, key: string): string | undefined {
  return new RegExp(`^${key}\\s*=\\s*"([^"]*)"`, "m").exec(sectionText(toml, sectionName))?.[1];
}

export function formatArray(key: string, items: readonly string[]): string {
  return `${key} = [\n${items.map((item) => `  "${item}",`).join("\n")}\n]`;
}
