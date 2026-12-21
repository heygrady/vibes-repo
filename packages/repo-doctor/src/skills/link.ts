import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  unlinkSync,
  symlinkSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { findWorkspaceDirs } from "../workspaces.ts";
import { readCatalog, skillFolders } from "./catalog.ts";
import { renderRelays } from "./relays.ts";

/** vibes-repo's skills, published as one package (cross-repo skill). */
export const STANDARD_SKILLS = "@heygrady/vibes-repo-skills";

/** Where the repo's agents read skills (Codex and the others; `.claude/skills` links to it). */
export const SKILLS_DIR = ".agents/skills";

/** A link to one of the standard skills made before the package: into a vibes-repo checkout. */
const CHECKOUT_LINK = /(^|\/)vibes-repo\/skills\/[a-z0-9-]+\/?$/;

/**
 * A link made before `name` was a package: into a checkout of the repo that publishes it
 * (`@scope/<repo>-skills` lives in `<repo>/skills/`). Other repos' checkouts are not this
 * package's to touch.
 */
function checkoutLink(name: string): RegExp {
  const repo = name.replace(/^@[^/]+\//, "").replace(/-skills$/, "");
  return new RegExp(`(^|/)${repo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/skills/[a-z0-9-]+/?$`);
}

export interface SkillLinkOptions {
  /** The skills package (default the standard's). */
  readonly package?: string;
  /** Optional skills to link as well. */
  readonly add?: readonly string[];
  /** Skills to stop linking (core ones too, when a repo says so). */
  readonly drop?: readonly string[];
  /** Workers to add a relay for (`relays.ts`); the ones the repo has are always rendered. */
  readonly relay?: readonly string[];
  /** Say what would change; write nothing. */
  readonly dryRun?: boolean;
}

/**
 * Where the package's skills are, as the link target's base relative to `.agents/skills`: the
 * repo's own skills workspace when it is the package (vibes-repo itself), else the package in
 * `node_modules` (pinned from the registry, or linked to a checkout: the same path either way).
 */
function source(root: string, name: string): { base: string; dir: string } | undefined {
  const own = findWorkspaceDirs(root).find((w) => w.kind === "skills" && w.name === name);
  if (own) return { base: `../../${own.dir}`, dir: join(root, own.dir) };
  const installed = join(root, "node_modules", name);
  return existsSync(join(installed, "README.md"))
    ? { base: `../../node_modules/${name}`, dir: installed }
    : undefined;
}

/**
 * Write `.agents/skills/<name>` as a relative link into the skills package for the core skills,
 * the optional ones the repo already links, and `add`; drop `drop` and any skill the package no
 * longer has. A link of ours made the old way (absolute, or into a vibes-repo checkout) is
 * rewritten. The repo's own skills (folders) and links to other packages are left alone.
 * The standard package also renders the repo's worker relays (`renderRelays`).
 * Returns one line per change, or why nothing can be done.
 */
export function linkSkills(at: string, o: SkillLinkOptions = {}): string[] | string {
  const root = realpathSync(at);
  const name = o.package ?? STANDARD_SKILLS;
  const src = source(root, name);
  if (!src)
    return `${name} is not installed: repo-doctor pin ${name} (or link a checkout's skills/), then yarn`;
  const real = realpathSync(src.dir);
  const catalog = readCatalog(src.dir).filter((e) => skillFolders(src.dir).includes(e.name));
  const known = new Set(catalog.map((e) => e.name));
  for (const n of [...(o.add ?? []), ...(o.drop ?? [])])
    if (!known.has(n)) return `${n} is not in ${name}'s catalog (its README.md); nothing changed`;
  const relays =
    name === STANDARD_SKILLS ? renderRelays(root, src.dir, { add: o.relay, dryRun: o.dryRun }) : [];
  if (typeof relays === "string") return `${relays}; nothing changed`;
  const dir = join(root, SKILLS_DIR);
  const ours = new Map<string, string>();
  const unreleased: string[] = [];
  for (const entry of existsSync(dir) ? readdirSync(dir) : []) {
    const path = join(dir, entry);
    if (!lstatSync(path).isSymbolicLink()) continue;
    const target = readlinkSync(path);
    const parent = dirname(resolve(dir, target));
    const intoPackage = existsSync(parent) && realpathSync(parent) === real;
    const fromCheckout = checkoutLink(name).test(target);
    // A checkout link to a skill the installed version does not have yet is someone's unreleased
    // skill, live from the checkout: it stays until a release carries it.
    if (fromCheckout && !intoPackage && !known.has(entry)) {
      unreleased.push(
        `${SKILLS_DIR}/${entry} left alone: not in the installed ${name} yet (${target})`,
      );
      continue;
    }
    if (intoPackage || fromCheckout || target.startsWith(src.base)) ours.set(entry, target);
  }
  const wanted = new Set([
    ...catalog.filter((e) => e.tier === "core").map((e) => e.name),
    ...[...ours.keys()].filter((n) => known.has(n)),
    ...(o.add ?? []),
  ]);
  for (const n of o.drop ?? []) wanted.delete(n);
  const lines: string[] = [...unreleased];
  const write = !o.dryRun;
  for (const [entry, target] of ours)
    if (!wanted.has(entry)) {
      if (write) unlinkSync(join(dir, entry));
      lines.push(`${SKILLS_DIR}/${entry} removed (was ${target})`);
    }
  for (const skill of [...wanted].toSorted()) {
    const path = join(dir, skill);
    const target = `${src.base}/${skill}`;
    const was = ours.get(skill);
    if (was === target) continue;
    const exists = was !== undefined || existsSync(path) || isLink(path);
    if (exists && was === undefined) {
      lines.push(`${SKILLS_DIR}/${skill} left alone: the repo has its own ${skill} there`);
      continue;
    }
    if (write) {
      mkdirSync(dir, { recursive: true });
      if (was !== undefined) unlinkSync(path);
      symlinkSync(target, path);
    }
    lines.push(`${SKILLS_DIR}/${skill} -> ${target}${was ? ` (was ${was})` : ""}`);
  }
  return [...lines, ...relays];
}

function isLink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

/** Is `name` a skills package: the standard's, or one whose installed manifest says so. */
function isSkillsPackage(root: string, name: string): boolean {
  if (name === STANDARD_SKILLS) return true;
  const manifest = join(root, "node_modules", name, "package.json");
  if (!existsSync(manifest)) return false;
  const pkg = JSON.parse(readFileSync(manifest, "utf8")) as { vibes?: { kind?: string } };
  return pkg.vibes?.kind === "skills";
}

/**
 * After `pin`, `link` or `pin --latest`: relink `.agents/skills` for each skills package among
 * `names` (the links are the same path pinned or linked, so this mostly repairs and adds). Not
 * installed yet (`--no-sync`) says what to run.
 */
export function skillsAfterPin(at: string, names: readonly string[]): string[] {
  const root = realpathSync(at);
  return names
    .filter((n) => isSkillsPackage(root, n))
    .flatMap((n) => {
      const done = linkSkills(root, { package: n });
      return typeof done === "string"
        ? [`next: yarn, then pkg-doctor skills (${n} is not installed yet)`]
        : done;
    });
}

/**
 * One line for `repo-doctor links` when the skill links need work: links `pkg-doctor skills`
 * would write or repair, or links still into a vibes-repo checkout with the package not
 * installed. Undefined when there is nothing to do.
 */
export function skillsStatus(at: string): string | undefined {
  const root = realpathSync(at);
  const planned = linkSkills(root, { dryRun: true });
  if (typeof planned !== "string")
    return planned.length > 0
      ? `skills: ${planned.length} link(s) or relay(s) to write or repair (pkg-doctor skills)`
      : undefined;
  const dir = join(root, SKILLS_DIR);
  const old = (existsSync(dir) ? readdirSync(dir) : []).filter(
    (e) => isLink(join(dir, e)) && CHECKOUT_LINK.test(readlinkSync(join(dir, e))),
  );
  return old.length > 0
    ? `skills: ${old.length} link(s) into a vibes-repo checkout; repo-doctor pin ${STANDARD_SKILLS}, then pkg-doctor skills`
    : undefined;
}
