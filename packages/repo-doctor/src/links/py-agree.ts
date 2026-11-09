import { normalize } from "../py-declared.ts";
import { readText } from "../workspaces.ts";
import { PROJECTS } from "./drift.ts";
import { field, findLinks, uvSources } from "./find.ts";
import { sourceManifest } from "./py.ts";
import { type Checkout, closure, commitOf, graphAt, manifestAt, pyCheckout } from "./py-set.ts";

/** Where each of the consumer's Python links and pins comes from, read before a batch changes them. */
export function pyCheckouts(root: string, projects: string = PROJECTS): Map<string, Checkout> {
  const out = new Map<string, Checkout>();
  for (const l of findLinks(root)) {
    if (l.language !== "py" || out.has(l.name)) continue;
    const at = pyCheckout(root, l.name, projects);
    if (at) out.set(l.name, at);
  }
  return out;
}

/** The tag the consumer's git source for `name` names, if it is pinned. */
function pinnedTag(root: string, name: string): string | undefined {
  const manifest = sourceManifest(root, name);
  const table = manifest ? (uvSources(readText(root, manifest)).get(name) ?? "") : "";
  return field(table, "git") ? field(table, "tag") : undefined;
}

/**
 * Why the consumer's pins, after a batch is written, disagree, naming both tags; undefined when
 * they agree. Two ways (ticket 261108-standards-pin-same-tag-for-workspace-deps):
 *
 * - **A split set.** `a` depends on `b` in their host at `a`'s tag, but `b` is pinned at a tag
 *   on another commit (pin them as a set: `pin <a>`).
 * - **A tagged package's own pins.** `a`'s pyproject at its tag pins `b` (a git source with a
 *   tag) at one tag and the batch at another. uv would report "conflicting URLs" for `b`.
 *
 * Only pairs that touch the batch are read; packages with no checkout here cannot be read.
 */
export function disagreement(
  root: string,
  checkouts: ReadonlyMap<string, Checkout>,
  batch: readonly string[],
): string | undefined {
  const pinned = new Map<string, { tag: string; at: Checkout }>();
  for (const [name, at] of checkouts) {
    const tag = pinnedTag(root, name);
    if (tag) pinned.set(name, { tag, at });
  }
  for (const [a, { tag, at }] of pinned) {
    const graph = graphAt(at.repo, tag);
    const deps = closure(graph, a);
    for (const [b, other] of pinned) {
      if (b === a || other.at.repo !== at.repo || !deps.has(normalize(b))) continue;
      if (!batch.includes(a) && !batch.includes(b)) continue;
      if (commitOf(at.repo, other.tag) !== commitOf(at.repo, tag))
        return `${a} at ${tag} takes ${b} from that commit (a workspace dependency in ${at.repo}), but ${b} would be pinned at ${other.tag}: they pin as a set, so pin ${a} and both move to one tag.`;
    }
    if (!batch.includes(a)) continue;
    const own = graph.get(normalize(a));
    const toml = own ? manifestAt(at.repo, tag, own.subdirectory) : "";
    for (const [b, table] of uvSources(toml)) {
      const theirs = field(table, "tag");
      const ours = pinnedTag(root, b);
      if (theirs && ours && theirs !== ours)
        return `${a} at ${tag} pins ${b} at ${theirs} in its own pyproject.toml, but this batch pins ${b} at ${ours}: uv would report conflicting URLs for ${b}. Release ${a} with ${b} at ${ours}, or pin ${b} --tag ${theirs}.`;
    }
  }
  return undefined;
}
