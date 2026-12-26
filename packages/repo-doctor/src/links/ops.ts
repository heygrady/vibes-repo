import { existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { vibesConfigOrUndefined } from "@heygrady/vibes-config";
import { fixYarnrc, OWN_SCOPE } from "./yarnrc.ts";
import { PROJECTS, withDrift } from "./drift.ts";
import { findLinks, manifests, STANDARD_ROOT } from "./find.ts";
import { readHost, type Host } from "./host.ts";
import { pinPyIndex } from "./index-backend.ts";
import { linkedPyDir, linkPy, pinPy, sourceManifests } from "./py.ts";
import { findPyHost } from "./python-compat.ts";
import { disagreement, pyCheckouts } from "./py-agree.ts";
import { moveOverrides, splitSources } from "./py-overrides.ts";
import { commitOf, pinSet, pyCheckout, type PinRequest } from "./py-set.ts";
import { linkedTsDir, linkTs, pinTs } from "./ts.ts";
import { tsSiblings } from "./ts-set.ts";

/** What a link or a pin changed, and the install that makes it real. */
export interface LinkResult {
  readonly language: "ts" | "py";
  readonly name: string;
  /** One line per manifest change. */
  readonly changed: readonly string[];
  /** The commands to run after it, in order (`yarn`; `uv sync`). */
  readonly sync: readonly (readonly string[])[];
}

/**
 * Link the package at `path` (in another repo): `yarn link`'s portal, or a uv editable path
 * source in the member that declares it. `to` names the workspace that will use it when none
 * declares it yet (`docs/links.md`).
 */
export function link(at: string, path: string, to?: string): LinkResult | string {
  const root = realpathSync(at);
  const host = readHost(path);
  if (typeof host === "string") return host;
  if (host.repo === root) return `${path} is in this repo: use a workspace dependency instead`;
  if (host.language === "ts") {
    // Its same-checkout workspace deps resolve only through a portal of their own: link the set.
    const changed = [
      ...linkTs(root, host, to),
      ...tsSiblings(host).flatMap((sibling) => linkTs(root, sibling, undefined, true)),
    ];
    return { language: "ts", name: host.name, changed, sync: [["yarn"]] };
  }
  const changed = linkPy(root, host, to);
  if (typeof changed === "string") return changed;
  // The lock first, so it is never left stale; then the install, inexact so extras stay.
  return {
    language: "py",
    name: host.name,
    changed,
    sync: [
      ["uv", "lock"],
      ["uv", "sync", "--inexact"],
    ],
  };
}

function hostAt(dir: string | undefined): Host | undefined {
  if (!dir) return undefined;
  const host = readHost(dir);
  return typeof host === "string" ? undefined : host;
}

/** How `pin` pins a Python package: `git` tags (the default) or a private `index` (future). */
export interface PinOptions {
  readonly tag?: string;
  readonly backend?: "git" | "index";
  readonly index?: string;
  readonly indexUrl?: string;
}

/**
 * The repo's defaults for `pin`, from `vibes.json`:
 * `{ "crossRepo": { "pin": { "backend": "index", "index": "<name>" } } }`. Switching backends
 * is this line. An invalid vibes.json gives no defaults (`pkg-doctor` says why).
 */
export function pinDefaults(root: string): PinOptions {
  return vibesConfigOrUndefined(root)?.crossRepo?.pin ?? {};
}

/**
 * Switch `name` to its portable form (unlink): the GitHub Packages range for TS; for Python the
 * git source at the version tag, or with the `index` backend a private index and a range. A
 * pinned Python package with `tag` given moves to that tag (a bump). A Python package neither
 * linked nor pinned yet is found by name in the local checkouts (`findPyHost`) and pinned in one
 * step (its first pin). Returns why not, and changes nothing, when there is no portable form to
 * switch to.
 */
export function pin(
  at: string,
  name: string,
  given: PinOptions = {},
  projects: string = PROJECTS,
  standard: string = STANDARD_ROOT,
): LinkResult | string {
  const root = realpathSync(at);
  const options = { ...pinDefaults(root), ...given };
  const tsDir = linkedTsDir(root, name);
  let pyDir = linkedPyDir(root, name);
  if (!tsDir && !pyDir && !name.startsWith("@") && sourceManifests(root, name).length === 0) {
    const found = findPyHost(name, projects, standard);
    if (typeof found === "string") return found;
    pyDir = found.dir;
  }
  if (tsDir || (!pyDir && name.startsWith("@"))) {
    const done = pinTs(root, name, hostAt(tsDir), options.tag);
    return typeof done === "string"
      ? done
      : { language: "ts", name, changed: done, sync: [["yarn"]] };
  }
  const done =
    options.backend === "index"
      ? pinPyIndex(root, name, hostAt(pyDir), {
          index: options.index,
          url: options.indexUrl,
          tag: options.tag,
        })
      : pinPy(root, name, hostAt(pyDir), options.tag);
  return typeof done === "string"
    ? done
    : {
        language: "py",
        name,
        changed: done,
        sync: [
          ["uv", "lock", "--upgrade-package", name],
          ["uv", "sync", "--inexact"],
        ],
      };
}

/**
 * Pin several links as one change: each is pinned without an install, then one install covers
 * them all (`yarn` once; `uv lock --upgrade-package` for every Python link, then one
 * `uv sync --inexact`). Links that depend on each other (a still-portal tool needing a
 * `workspace:*` sibling, rig-core on match-core) cannot be installed one at a time, so this is
 * the way to pin more than one. A TS pin of `@heygrady` packages also gets the `.yarnrc.yml`
 * the `yarn-github-scope` rule asks for. All or nothing: when any link is refused (no tag, no
 * remote), or the Python pins it leaves disagree (a split set, or a tagged package's own pins:
 * `disagreement`), every manifest is put back as it was and the refusal is returned.
 */
export function pinMany(
  at: string,
  requests: readonly PinRequest[],
  given: PinOptions = {},
  projects: string = PROJECTS,
): LinkResult[] | string {
  const root = realpathSync(at);
  // Read before the pins: a linked package's checkout is its path source, which a pin replaces.
  const checkouts = pyCheckouts(root, projects);
  const files = [...manifests(root).node, ...manifests(root).python, ".yarnrc.yml"];
  const before = new Map(
    files.map((f) => [f, existsSync(join(root, f)) ? readFileSync(join(root, f), "utf8") : null]),
  );
  const restore = (): void => {
    for (const [f, text] of before)
      if (text === null) rmSync(join(root, f), { force: true });
      else writeFileSync(join(root, f), text);
  };
  const results: LinkResult[] = [];
  try {
    for (const { name, tag } of requests) {
      const done = pin(root, name, { ...given, ...(tag ? { tag } : {}) }, projects);
      if (typeof done === "string") {
        restore();
        return `${name}: ${done} Nothing was pinned.`;
      }
      results.push(done);
    }
    const ts = results.filter((r) => r.language === "ts");
    const py = results.filter((r) => r.language === "py");
    const why = disagreement(
      root,
      checkouts,
      py.map((r) => r.name),
    );
    if (why) {
      restore();
      return `${why} Nothing was pinned.`;
    }
    const names = py.map((r) => r.name);
    const split = splitSources(root, names);
    if (split) {
      restore();
      return `${split} Nothing was pinned.`;
    }
    const overrides = moveOverrides(root, names);
    const out: LinkResult[] = [];
    if (ts.length > 0) {
      const extra = ts.some((r) => r.name.startsWith(`@${OWN_SCOPE}/`)) ? fixYarnrc(root) : [];
      out.push({
        language: "ts",
        name: ts.map((r) => r.name).join(", "),
        changed: [...ts.flatMap((r) => r.changed), ...extra],
        sync: [["yarn"]],
      });
    }
    if (py.length > 0)
      out.push({
        language: "py",
        name: py.map((r) => r.name).join(", "),
        changed: [...py.flatMap((r) => r.changed), ...overrides],
        sync: [
          ["uv", "lock", ...py.flatMap((r) => ["--upgrade-package", r.name])],
          ["uv", "sync", "--inexact"],
        ],
      });
    return out;
  } catch (error) {
    restore();
    throw error;
  }
}

/**
 * `pin --latest`: every pinned package (both languages, the standard's own tools included) whose
 * host checkout has a newer `<folder>@<version>` tag is re-pinned to it (for Python, the newest
 * whose `requires-python` admits this repo's Python: `withDrift`), as one `pinMany`
 * change. Read locally, no network: a host with no checkout here is left as it is. Linked
 * packages stay linked. An empty list means everything was already current.
 */
export function pinLatest(
  at: string,
  projects: string = PROJECTS,
  standard: string = STANDARD_ROOT,
): LinkResult[] | string {
  const root = realpathSync(at);
  const behind = withDrift(
    findLinks(root, standard, { standingPins: true }),
    projects,
    standard,
    root,
  );
  const requests = new Map<string, PinRequest>();
  // Which requests came from a set of two or more: a set's one tag outranks a package's own newest.
  const fromSet = new Set<string>();
  for (const l of behind) {
    if (l.state !== "pinned" || !l.latest) continue;
    // A Python package moves with its set, at the set's dependent's newest tag (pinSet); when a
    // newer tag was skipped for its requires-python, at the newest one that admits this repo's.
    const at = l.skipped ? l.latest : undefined;
    const set = l.language === "py" ? pinSet(root, l.name, at, projects) : [l];
    if (typeof set === "string") return set;
    for (const r of set) {
      const tag = r.tag ?? l.latest;
      const seen = requests.get(r.name)?.tag;
      const member = set.length > 1;
      // Siblings ride one tag (host-core, match-core and rig-core all ride `rig-core@X`): a package
      // whose own newest tag is older than its set's takes the set's.
      if (seen && seen !== tag && member === fromSet.has(r.name)) {
        // One release tags every package on one commit, so two tags can name the same source.
        const host = pyCheckout(root, r.name, projects)?.repo;
        const commit = host && commitOf(host, seen);
        if (commit && commit === commitOf(host, tag)) continue;
        return `${r.name} would be pinned at both ${seen} and ${tag}: pin its set by name (pin ${l.name}). Nothing was pinned.`;
      }
      if (seen && !member && fromSet.has(r.name)) continue;
      if (member) fromSet.add(r.name);
      requests.set(r.name, { name: r.name, tag });
    }
  }
  return requests.size === 0 ? [] : pinMany(root, [...requests.values()], {}, projects);
}

/**
 * `pin <name>`: a TS package alone; a Python package with its set (`pinSet`: the consumer's
 * packages from its host that it depends on or that depend on it, at one tag), through
 * `pinMany`, so the pins it leaves are checked to agree. Returns why not, changing nothing.
 */
export function pinNamed(
  at: string,
  name: string,
  given: PinOptions = {},
  projects: string = PROJECTS,
): LinkResult[] | string {
  const root = realpathSync(at);
  if (linkedTsDir(root, name) || (!linkedPyDir(root, name) && name.startsWith("@"))) {
    const done = pin(root, name, given);
    return typeof done === "string" ? done : [done];
  }
  const set = pinSet(root, name, given.tag, projects);
  if (typeof set === "string") return set;
  const { tag: _tag, ...rest } = given;
  return pinMany(root, set, rest, projects);
}
