import { rmSync } from "node:fs";
import { join } from "node:path";
import { applyVersions, planVersions, tagName } from "@heygrady/publish";
import { RefusalError } from "../../errors.ts";
import { git, localTags, tryGit } from "../../git.ts";
import { changedFiles } from "../commit/changes.ts";

type Plan = ReturnType<typeof planVersions>;

/**
 * Before anything is written: `tags-taken`, naming each tag the plan would make that already
 * exists; then `dirty-tree`, naming each file the version step would write (a manifest, a
 * CHANGELOG, a changeset) that is uncommitted, as in a declared package. publish refuses those
 * too, but only after the gate has run.
 */
export function refuseUnversionable(root: string): void {
  const plan = planVersions(root);
  const taken = plan
    .map((v) => tagName(v.pkg, v.to))
    .filter((tag) => tryGit(root, ["rev-parse", "-q", "--verify", `refs/tags/${tag}`]))
    .toSorted();
  if (taken.length > 0) throw new RefusalError(["tags-taken"], taken.join(", "));
  const writes = new Set(
    plan.flatMap((v) => [
      v.pkg.manifest,
      `${v.pkg.dir}/CHANGELOG.md`,
      `${v.pkg.dir}/deno.json`,
      ...v.changesets.map((c) => c.path),
    ]),
  );
  const busy = changedFiles(root)
    .map((c) => c.path)
    .filter((p) => writes.has(p))
    .toSorted();
  if (busy.length > 0)
    throw new RefusalError(
      ["dirty-tree"],
      `the version step writes these and they are uncommitted (a declared package?): commit them or end the declaration, then rerun:\n${busy.join("\n")}`,
    );
}

/**
 * The version step, all or nothing: if it throws half way (a second package's tag exists, a
 * manifest will not write), what it wrote is undone, exactly that (`undoVersionStep`). Other
 * sessions' uncommitted files (a declared package) are never touched: no `reset --hard`.
 */
export function versionOrUndo(root: string, plan: Plan, o: { tag?: boolean } = {}): string[] {
  const head = git(root, ["rev-parse", "HEAD"]);
  const tags = new Set(localTags(root));
  const dirty = new Set(changedFiles(root).map((c) => c.path));
  try {
    return applyVersions(root, plan, o);
  } catch (error) {
    undoVersionStep(root, head, tags, dirty);
    const why = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${why}\nthe version step was undone: no version commits or tags were left (${plan.length} package(s) planned)`,
    );
  }
}

/**
 * Undo the version step and nothing else: delete the tags that were not there before, move the
 * branch back to `head` without touching the tree or the index (`reset --soft`), then put back
 * from `head` only the step's own paths: those its commits changed, and those it wrote but did not
 * commit (dirty now, clean before). publish writes no file that was dirty when it began
 * (`refuseUnsafe`), so every one of those paths is the step's; every other dirty file, staged or
 * not, stays exactly as it was.
 */
function undoVersionStep(
  root: string,
  head: string,
  tags: ReadonlySet<string>,
  dirtyBefore: ReadonlySet<string>,
): void {
  for (const tag of localTags(root)) if (!tags.has(tag)) git(root, ["tag", "-d", tag]);
  const lines = (out: string) => out.split("\n").filter(Boolean);
  const committed = lines(git(root, ["diff", "--name-only", "--no-renames", head, "HEAD"]));
  const written = changedFiles(root)
    .flatMap((c) => (c.from ? [c.path, c.from] : [c.path]))
    .filter((p) => !dirtyBefore.has(p));
  const touched = [...new Set([...committed, ...written])];
  git(root, ["reset", "-q", "--soft", head]);
  if (touched.length === 0) return;
  const atHead = new Set(
    lines(git(root, ["ls-tree", "-r", "--name-only", head, "--", ...touched])),
  );
  const restore = touched.filter((p) => atHead.has(p));
  if (restore.length > 0)
    git(root, ["restore", "-q", "--source", head, "--staged", "--worktree", "--", ...restore]);
  for (const p of touched.filter((p) => !atHead.has(p))) {
    tryGit(root, ["rm", "-q", "--cached", "--ignore-unmatch", "--", p]);
    rmSync(join(root, p), { force: true });
  }
}
