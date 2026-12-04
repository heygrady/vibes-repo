import { existsSync, readFileSync, rmSync } from "node:fs";
import { relative } from "node:path";
import { git, rawGit, tryGit } from "../../git.ts";
import { appendLine, dayLogPath, logLoginFor } from "./log.ts";

/** The trailer key that marks a commit flow wrote itself: `Vibes-Flow: <kind> <branch>`. */
export const FLOW_TRAILER = "Vibes-Flow";

/** What flow commits on its own: a log line (open, announce, done) or the done line's revert. */
export type OwnKind = "open" | "announce" | "done" | "revert-done";

/** The trailer's value for one of flow's own commits. */
export const ownMark = (kind: OwnKind, branch: string): string => `${kind} ${branch}`;

/** The `-m` arguments for a commit flow writes itself: the subject, then the trailer paragraph. */
export const ownMessageArgs = (subject: string, kind: OwnKind, branch: string): string[] => [
  "-m",
  subject,
  "-m",
  `${FLOW_TRAILER}: ${ownMark(kind, branch)}`,
];

/** The `Vibes-Flow` trailer values on `rev` (usually one); empty when it is not flow's own. */
export function flowMarks(root: string, rev = "HEAD"): string[] {
  const out = tryGit(root, [
    "log",
    "-1",
    `--format=%(trailers:key=${FLOW_TRAILER},valueonly)`,
    rev,
  ]);
  return (out ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

export interface OwnCommit {
  /** The day log the line went into. */
  readonly logFile: string;
  readonly sha: string;
}

/**
 * Append `line` to today's log and commit that line alone, marked with the `Vibes-Flow` trailer.
 * The commit holds the day file as HEAD has it plus this one line: lines another session left
 * uncommitted in the same file stay uncommitted in the working tree (theirs to commit, never swept
 * into flow's commit), and nothing else staged rides along (the commit is built in a private index).
 * The real index then shows the day file as HEAD has it, so the others' lines read as unstaged.
 */
export function commitOwnLine(
  root: string,
  line: string,
  subject: string,
  kind: OwnKind,
  branch: string,
  now: Date = new Date(),
): OwnCommit {
  const login = logLoginFor(root);
  const file = dayLogPath(root, now, login);
  const rel = relative(root, file);
  const before = existsSync(file) ? readFileSync(file, "utf8") : undefined;
  const atHead = rawGit(root, ["show", `HEAD:${rel}`]);
  appendLine(root, line, now, login);
  const after = readFileSync(file, "utf8");
  const content =
    before === undefined || before === atHead ? after : ownedContent(atHead, before, line);
  const blob = git(root, ["hash-object", "-w", "--stdin"], { input: content });
  const index = git(root, [
    "rev-parse",
    "--path-format=absolute",
    "--git-path",
    "vibes-flow-index",
  ]);
  const env = { GIT_INDEX_FILE: index };
  try {
    git(root, ["read-tree", "HEAD"], { env });
    git(root, ["update-index", "--add", "--cacheinfo", `100644,${blob},${rel}`], { env });
    git(root, ["commit", "-q", ...ownMessageArgs(subject, kind, branch)], { env });
  } finally {
    rmSync(index, { force: true });
  }
  git(root, ["reset", "-q", "--", rel]);
  return { logFile: file, sha: git(root, ["rev-parse", "HEAD"]) };
}

/**
 * The day file to commit when others' lines sit uncommitted in it: HEAD's copy plus `line`; a file
 * HEAD lacks starts from the working copy's heading alone.
 */
function ownedContent(atHead: string | undefined, before: string, line: string): string {
  const base = atHead ?? (before.startsWith("#") ? `${before.split("\n")[0]}\n\n` : "");
  return `${base}${base === "" || base.endsWith("\n") ? "" : "\n"}${line}\n`;
}
