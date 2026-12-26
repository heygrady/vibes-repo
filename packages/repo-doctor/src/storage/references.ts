/** What the model registries point at: a folder holding any of it is never deleted. */

import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";

const REGISTRY_FILES = ["registry.json", "registry.lock.json"];
const SKIPPED_DIRS = new Set(["node_modules", ".venv", ".git"]);
/** What separates a path from the prose around it. */
const DELIMITERS = /[\s'"`(),;:=[\]]+/;

export interface ReferenceProblem {
  readonly path: string;
  readonly message: string;
  /** The drive is away: not a finding (the check skips it), but nothing is deleted. */
  readonly unmounted?: boolean;
}

export interface References {
  /** `<model> <version>` of an entry that references `abs`, something in it, or a folder above it. */
  readonly by: (abs: string) => string | undefined;
  /** Registries that could not be read, so what they reference is unknown. */
  readonly problems: readonly ReferenceProblem[];
}

/**
 * The real path, following symlinks as far as the path exists. It remembers what it saw: nothing is
 * looked up under a folder that is not there. Registries name another machine's folders by the
 * thousand, and on a Mac a look under `/home` (an automount) takes about 20 ms.
 */
function realPaths(): (abs: string) => string {
  const seen = new Map<string, { real: string; there: boolean }>();
  const look = (abs: string): { real: string; there: boolean } => {
    const known = seen.get(abs);
    if (known) return known;
    const parent = dirname(abs);
    const above = parent === abs ? { real: abs, there: true } : look(parent);
    const there = above.there && existsSync(abs);
    const found = { real: there ? realpathSync(abs) : join(above.real, basename(abs)), there };
    seen.set(abs, found);
    return found;
  };
  return (abs) => look(abs).real;
}

const within = (path: string, dir: string): boolean =>
  path === dir || path.startsWith(`${dir}${sep}`);

/** Every string (keys too) that could be a path, whole or inside prose, cut before any glob. */
function pathsIn(value: unknown, out: Set<string>): Set<string> {
  if (typeof value === "string") {
    for (const token of [value, ...value.split(DELIMITERS)]) {
      if (!token.includes("/")) continue;
      const segments = token.replace(/\.+$/, "").split("/");
      const glob = segments.findIndex((s) => /[*{}<>?]/.test(s));
      out.add((glob < 0 ? segments : segments.slice(0, glob)).join("/"));
    }
  } else if (typeof value === "object" && value !== null) {
    for (const [key, child] of Object.entries(value)) {
      if (!Array.isArray(value)) pathsIn(key, out);
      pathsIn(child, out);
    }
  }
  return out;
}

/**
 * Read `.archive/models/<model>/registry.json` and `registry.lock.json`, and every
 * `packages/**​/registry.lock.json`. A relative path is tried against the repo, the registry's own
 * folder and the archive root.
 */
export function readReferences(repo: string): References {
  const realOf = realPaths();
  const repoReal = realpathSync(repo);
  const archive = join(repo, ".archive");
  const roots = new Set(
    [repo, archive, join(repo, ".local")].flatMap((r) => [resolve(r), realOf(r)]),
  );
  const referenced = new Map<string, string>();
  const problems: ReferenceProblem[] = [];
  const problem = (abs: string, message: string): void => {
    problems.push({ path: relative(repo, abs), message });
  };

  const add = (value: unknown, label: string, dir: string): void => {
    for (const path of pathsIn(value, new Set())) {
      for (const base of [repo, dir, archive]) {
        const abs = resolve(base, path);
        // A link inside a doomed folder is lost with it, and so is the target of a link: keep both.
        const lexical = join(realOf(dirname(abs)), basename(abs));
        for (const p of [lexical, realOf(abs)]) {
          // "the .local/ folder" in a note is not a reference to everything under it.
          if (!roots.has(p) && !referenced.has(p)) referenced.set(p, label);
        }
      }
    }
  };

  const read = (file: string, fallbackModel: string): void => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      problem(file, "registry is unreadable or not valid JSON: what it references is unknown");
      return;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      problem(file, "registry is not an object: what it references is unknown");
      return;
    }
    const { model: named, versions, ...rest } = parsed as Record<string, unknown>;
    const model = typeof named === "string" && named ? named : fallbackModel;
    const entries: Array<[string, unknown]> = Array.isArray(versions)
      ? versions.map((v, i) => [String((v as { version?: unknown } | null)?.version ?? i), v])
      : Object.entries((versions ?? {}) as object);
    for (const [version, entry] of entries) add(entry, `${model} ${version}`, dirname(file));
    for (const [key, value] of Object.entries(rest)) add(value, `${model} ${key}`, dirname(file));
  };

  const models = join(archive, "models");
  // lstat sees the `.archive` link even when the drive behind it is gone.
  if (lstatSync(archive, { throwIfNoEntry: false })) {
    try {
      // Throws when the drive is unmounted; a mounted archive without models references nothing.
      if (readdirSync(archive).includes("models")) {
        for (const entry of readdirSync(models, { withFileTypes: true })) {
          const dir = join(models, entry.name);
          if (entry.isSymbolicLink() && !existsSync(dir)) {
            problem(dir, "model folder is a broken link: what it references is unknown");
          }
          if (!existsSync(dir) || !statSync(dir).isDirectory()) continue;
          // A folder with no registry (an old project's weights) references nothing.
          for (const file of REGISTRY_FILES) {
            if (existsSync(join(dir, file))) read(join(dir, file), entry.name);
          }
        }
      }
    } catch {
      problems.push({
        path: relative(repo, models),
        message: "the archive is not mounted or unreadable: its registries are unknown",
        unmounted: true,
      });
    }
  }

  const walkLocks = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (SKIPPED_DIRS.has(entry.name)) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walkLocks(full);
      else if (entry.name === "registry.lock.json") {
        read(full, relative(join(repo, "packages"), full).split(sep)[0]!);
      }
    }
  };
  if (existsSync(join(repo, "packages"))) walkLocks(join(repo, "packages"));

  return {
    problems,
    by: (abs) => {
      const target = realOf(abs);
      // Above the target: only inside the repo's storage, never the repo or a root itself.
      for (const [path, label] of referenced) {
        if (within(path, target)) return label;
        if (within(target, path) && within(path, repoReal) && path !== repoReal) return label;
      }
      return undefined;
    },
  };
}
