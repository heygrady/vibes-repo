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
  /** Open tickets (file names without `.md`) that claim a path (see `claims`); at most three. */
  readonly owners: readonly string[];
}

const TICKETS = ".devnotes/tickets/open";

/**
 * The day file holding only the `RELEASE CEREMONY done` line, on main: vibes-flow before
 * 2026-12-03 left it uncommitted there after a merge, for the next `vibes-flow branch` to carry.
 * The done line now lands with its PR (`done-commit.ts`); this reads the older logs. Expected,
 * not dirt. Undefined when anything else is changed, or off main.
 */
export function carriedDoneLine(root: string): string | undefined {
  if (currentBranch(root) !== "main") return undefined;
  const changes = changedFiles(root);
  if (changes.length !== 1) return undefined;
  const { path, status } = changes[0]!;
  const day = new RegExp(
    `^${LOG_DIR}/(\\d{4}-\\d\\d-\\d\\d)(?:-[A-Za-z0-9][A-Za-z0-9-]*)?\\.md$`,
  ).exec(path)?.[1];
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

/** The path and its folders of two or more segments, most specific first. */
function claimable(path: string): string[] {
  const parts = path.split("/");
  const out = [path];
  for (let n = parts.length - 1; n >= 2; n--) out.push(parts.slice(0, n).join("/"));
  return out;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The open tickets that claim `path`: the ticket file itself, else the tickets naming the most
 * specific of the path or its folders (`packages/flow` claims `packages/flow/src/x.ts` unless a
 * ticket names the file or a deeper folder). A name counts only as a whole path, not a prefix
 * (`packages/ab` is not `packages/a`).
 */
function claims(path: string, tickets: readonly Ticket[]): string[] {
  const own = tickets.find((t) => t.path === path);
  if (own) return [own.name];
  for (const target of claimable(path)) {
    const re = new RegExp(`(^|[^\\w./-])${escape(target)}(?![\\w-]|[./]\\w)`);
    const named = tickets.filter((t) => re.test(t.text)).map((t) => t.name);
    if (named.length > 0) return named;
  }
  return [];
}

interface Ticket {
  readonly name: string;
  readonly path: string;
  readonly text: string;
}

/** The tree's dirty paths by commit group, each with its owners (the carried done line left out). */
export function dirtyGroups(root: string): DirtyGroup[] {
  if (carriedDoneLine(root)) return [];
  const tickets: Ticket[] = existsSync(join(root, TICKETS))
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
    owners: [...new Set(g.paths.flatMap((p) => claims(p, tickets)))].slice(0, 3),
  }));
}

/** One line per group: `<group>: <paths> (named in <tickets>)` or `(unclaimed)`. */
export function formatDirty(groups: readonly DirtyGroup[]): string[] {
  return groups.map(
    (g) =>
      `${g.id}: ${g.paths.join(", ")} (${g.owners.length ? `named in ${g.owners.join(", ")}` : "unclaimed"})`,
  );
}
