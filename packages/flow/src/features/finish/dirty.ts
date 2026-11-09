import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { currentBranch, rawGit } from "../../git.ts";
import { LOG_DIR, parseLog } from "../ceremony/log.ts";
import { changedFiles } from "../commit/changes.ts";
import { groupChanges } from "../commit/groups.ts";

/** Dirty paths of one commit group, and the open tickets that name them. */
export interface DirtyGroup {
  readonly id: string;
  readonly paths: readonly string[];
  /** Open tickets (file names without `.md`) that mention a path, or are one; at most three. */
  readonly owners: readonly string[];
}

const TICKETS = ".devnotes/tickets/open";

/**
 * The day file holding only the `RELEASE CEREMONY done` line, on main: `finish` leaves it
 * uncommitted there (main takes PRs only) and the next `vibes-flow branch` carries it. Expected,
 * not dirt. Undefined when anything else is changed, or off main.
 */
export function carriedDoneLine(root: string): string | undefined {
  if (currentBranch(root) !== "main") return undefined;
  const changes = changedFiles(root);
  if (changes.length !== 1) return undefined;
  const { path, status } = changes[0]!;
  const day = new RegExp(`^${LOG_DIR}/(\\d{4}-\\d\\d-\\d\\d)\\.md$`).exec(path)?.[1];
  if (!day) return undefined;
  let added: string[];
  if (status === "??") {
    added = readFileSync(join(root, path), "utf8")
      .split("\n")
      .filter((l) => l.trim() && !l.startsWith("#"));
  } else {
    const diff = (rawGit(root, ["diff", "HEAD", "--", path]) ?? "").split("\n");
    if (diff.some((l) => l.startsWith("-") && !l.startsWith("---"))) return undefined;
    added = diff.filter((l) => l.startsWith("+") && !l.startsWith("+++")).map((l) => l.slice(1));
    added = added.filter((l) => l.trim());
  }
  return added.length === 1 && parseLog(added[0]!, day)[0]?.kind === "ceremony-done"
    ? path
    : undefined;
}

/** The tree's dirty paths by commit group, each with its owners (the carried done line left out). */
export function dirtyGroups(root: string): DirtyGroup[] {
  if (carriedDoneLine(root)) return [];
  const tickets = existsSync(join(root, TICKETS))
    ? readdirSync(join(root, TICKETS))
        .filter((f) => f.endsWith(".md"))
        .map((f) => ({
          name: f.slice(0, -3),
          path: `${TICKETS}/${f}`,
          text: readFileSync(join(root, TICKETS, f), "utf8"),
        }))
    : [];
  return groupChanges(root, changedFiles(root)).map((g) => ({
    id: g.id,
    paths: g.paths,
    owners: tickets
      .filter((t) => g.paths.some((p) => p === t.path || t.text.includes(p)))
      .map((t) => t.name)
      .slice(0, 3),
  }));
}

/** One line per group: `<group>: <paths> (named in <tickets>)` or `(unclaimed)`. */
export function formatDirty(groups: readonly DirtyGroup[]): string[] {
  return groups.map(
    (g) =>
      `${g.id}: ${g.paths.join(", ")} (${g.owners.length ? `named in ${g.owners.join(", ")}` : "unclaimed"})`,
  );
}
