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
  // Comments are matched whole too, so a quote or bracket in one does not end or add an item.
  const match = new RegExp(`^${key}\\s*=\\s*\\[((?:"[^"]*"|#[^\\n]*|[^\\]"#])*)\\]`, "m").exec(
    body,
  );
  if (!match) return undefined;
  const items = stringItems(match[1] ?? "");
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
  return [...body.matchAll(/^"?([A-Za-z0-9._-]+)"?\s*=/gm)].map((m) => m[1] ?? "");
}

export function stringValue(toml: string, sectionName: string, key: string): string | undefined {
  return new RegExp(`^${key}\\s*=\\s*"([^"]*)"`, "m").exec(sectionText(toml, sectionName))?.[1];
}

export function formatArray(key: string, items: readonly string[]): string {
  return `${key} = [\n${items.map((item) => `  "${item}",`).join("\n")}\n]`;
}

/**
 * `item` added to the array at `span` (from `stringArray`), editing only the lines it touches: a
 * multi-line array keeps its comments and layout and gains one line before the `]`. A one-line
 * array (which holds no comments) is rewritten in the standard layout.
 */
export function appendArrayItem(
  toml: string,
  key: string,
  found: { span: Span; items: string[] },
  item: string,
): string {
  const text = toml.slice(found.span.start, found.span.end);
  if (!text.includes("\n"))
    return (
      toml.slice(0, found.span.start) +
      formatArray(key, [...found.items, item]) +
      toml.slice(found.span.end)
    );
  const close = text.lastIndexOf("\n") + 1;
  let head = text.slice(0, close);
  // The last item needs its comma before a new line follows it; a comment after it stays put.
  const last = [...head.matchAll(/"[^"]*"|#[^\n]*/g)].filter((m) => m[0].startsWith('"')).at(-1);
  if (last) {
    const after = last.index + last[0].length;
    if (!/^[ \t]*,/.test(head.slice(after))) head = `${head.slice(0, after)},${head.slice(after)}`;
  }
  const indent = /\n([ \t]+)"/.exec(head)?.[1] ?? "  ";
  const next = `${head}${indent}"${item}",\n${text.slice(close)}`;
  return toml.slice(0, found.span.start) + next + toml.slice(found.span.end);
}

/**
 * The array at `span` without the items `drop` matches: a multi-line array loses only those
 * items' own lines (their trailing comments go with them) and keeps the rest as written.
 */
export function removeArrayItems(
  toml: string,
  key: string,
  found: { span: Span; items: string[] },
  drop: (item: string) => boolean,
): string {
  const text = toml.slice(found.span.start, found.span.end);
  const kept = found.items.filter((i) => !drop(i));
  const own = (line: string) => /^[ \t]*"([^"]*)"[ \t]*,?[ \t]*(?:#.*)?$/.exec(line)?.[1];
  let next = text
    .split("\n")
    .filter((line) => {
      const item = own(line);
      return item === undefined || !drop(item);
    })
    .join("\n");
  // An item that shared a line with others is still there: fall back to the standard layout.
  if (!text.includes("\n") || stringItems(next).length !== kept.length)
    next = formatArray(key, kept);
  return toml.slice(0, found.span.start) + next + toml.slice(found.span.end);
}

/** The quoted strings in an array's text, skipping comments. */
function stringItems(text: string): string[] {
  return [...text.matchAll(/"([^"]*)"|#[^\n]*/g)]
    .filter((m) => m[1] !== undefined)
    .map((m) => m[1] ?? "");
}
