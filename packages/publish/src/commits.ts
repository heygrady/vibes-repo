/** A conventional commit, as much of it as versioning needs. */
export interface Commit {
  readonly sha: string;
  readonly type: string;
  readonly scope?: string;
  /** `!` after the type or scope, or a `BREAKING CHANGE:` footer. */
  readonly breaking: boolean;
  /** The first line, as written. */
  readonly header: string;
}

const HEADER = /^(\w+)(?:\(([^)]+)\))?(!)?:\s*\S/;
const BREAKING_FOOTER = /^BREAKING[ -]CHANGE:/m;

/** Parse a commit message; undefined when the header is not conventional. */
export function parseCommit(sha: string, message: string): Commit | undefined {
  const text = message.trim();
  const newline = text.indexOf("\n");
  const header = (newline === -1 ? text : text.slice(0, newline)).trim();
  const match = HEADER.exec(header);
  if (!match) return undefined;
  const body = newline === -1 ? "" : text.slice(newline + 1);
  return {
    sha,
    type: (match[1] ?? "").toLowerCase(),
    scope: match[2],
    breaking: match[3] === "!" || BREAKING_FOOTER.test(body),
    header,
  };
}
