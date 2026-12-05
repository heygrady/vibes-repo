import type { KindManifest } from "@heygrady/repo-doctor";
import type { PlannedFile, TemplateContext } from "../templates/context.ts";
import { pyCli } from "../templates/py-cli.ts";
import { pyModelPackage } from "../templates/py-model-package.ts";
import { pyStore, storeNotes } from "../templates/py-store.ts";
import { pyLibrary } from "../templates/py.ts";
import { tsCli } from "../templates/ts-cli.ts";
import { tsLibrary } from "../templates/ts.ts";

/** A store keeps its two contracts in `datasets.py` and `products.py`: that is its kind. */
function isStore(e: Evidence): boolean {
  return e.scripts && e.has(`src/${e.module}/products.py`) && e.has(`src/${e.module}/datasets.py`);
}

/** What `fix` sees of an existing workspace when it infers a kind (`infer.ts`). */
export interface Evidence {
  /** Repo-relative folder, e.g. `tools/report`. */
  readonly dir: string;
  /** Its top folder: `apps`, `packages`, `tools`, or another the root names (`skills`). */
  readonly top: string;
  /** The one manifest that holds its kind. */
  readonly manifest: KindManifest;
  /** `package.json` names a `bin`. */
  readonly bin: boolean;
  /** pyproject has a `[project.scripts]` table. */
  readonly scripts: boolean;
  /** The Python import name; undefined for a TS workspace. */
  readonly module?: string;
  /** A path inside the workspace exists. */
  has(path: string): boolean;
}

/**
 * One package kind: what `new` makes and what `fix` infers. The same shape for the base kinds
 * here (the built-in brand, `brands.ts`) and for the kinds a brand declared in `vibes.json` adds
 * (docs/brands.md): `knownKinds(root)` merges a brand's over these.
 */
export interface KindSpec {
  /** The manifest that records it: a TS kind's `package.json`, a Python kind's pyproject. */
  readonly manifest: KindManifest;
  /** One line for `new --list`: what the kind is and what `new` gives it. */
  readonly describe: string;
  /** The files `new` writes. A kind without it is recorded and checked, but not made by `new`. */
  readonly make?: (ctx: TemplateContext) => PlannedFile[];
  /** Lines `new` prints after writing: what the owner does by hand (never written for them). */
  readonly after?: (ctx: TemplateContext) => string[];
  /** The evidence that an existing workspace is this kind. Without it, `fix` never infers it. */
  readonly evidence?: (e: Evidence) => boolean;
  /**
   * Weak evidence (the folder alone): the kind is inferred only when no strong kind matches, so
   * a bin beats `packages/`, and a brand's kind beats the base kind it refines.
   */
  readonly fallback?: boolean;
}

export type KindRegistry = Readonly<Record<string, KindSpec>>;

/**
 * The base kinds, shipped with the package layer. A kind named `*-cli` is a CLI: its entry must
 * keep its work behind a main guard (code-rules `main-guard`).
 */
export const BASE_KINDS: KindRegistry = {
  ts: {
    manifest: "package.json",
    describe:
      "node workspace: package.json (named like its siblings, exports ./src/index.ts), src/index.ts + one module, a vitest test, README, docs/",
    make: tsLibrary,
    evidence: (e) => e.top === "packages",
    fallback: true,
  },
  py: {
    manifest: "pyproject.toml",
    describe:
      "uv member: pyproject.toml (the siblings' build backend, the root's requires-python), src/<module>/__init__.py, a pytest test, README, docs/; registered in the root pyproject",
    make: pyLibrary,
    evidence: (e) => e.top === "packages",
    fallback: true,
  },
  "ts-cli": {
    manifest: "package.json",
    describe:
      "node CLI tool (gunshi): a bin at src/cli.ts with the route table, src/commands/hello.ts, a domain module, tests that drive main(argv), README, docs/run.md",
    make: tsCli,
    evidence: (e) => e.bin,
  },
  "py-cli": {
    manifest: "pyproject.toml",
    describe:
      "uv CLI tool (cyclopts): a [project.scripts] entry, src/<module>/cli.py with the routes, commands/hello.py, a domain module, tests that drive the app, README, docs/run.md; registered in the root pyproject",
    make: pyCli,
    evidence: (e) => e.scripts && !isStore(e),
  },
  "py-store": {
    manifest: "pyproject.toml",
    describe:
      "uv data store (the vibes-store skill): a py-cli plus the contracts (datasets.py, products.py), a reader (scan with columns and filters), a SQLite catalog, Store, status/verify/publish commands, a toy dataset, tests (conformance, boundary, reader, CLI), docs (overview, datasets, reader, run); depends on vibes-store",
    make: pyStore,
    after: storeNotes,
    evidence: isStore,
  },
  "py-model-package": {
    manifest: "pyproject.toml",
    describe:
      "uv model package: a stable interface at src/<module>/__init__.py (contract types, layer reader, registry.current), features/ for the model's parts (contract, registry), tests mirroring src/, README, docs/ (parts table, contract, registry); depends on rig-core (vibes-model)",
    make: pyModelPackage,
    evidence: (e) => e.has(`src/${e.module}/features/registry.py`),
  },
  "ts-app": {
    manifest: "package.json",
    describe:
      "node app under apps/ (no template: vibes-repo-example's apps/example-app is the Astro example)",
    evidence: (e) => e.top === "apps",
    fallback: true,
  },
  "py-app": {
    manifest: "pyproject.toml",
    describe:
      "Python app under apps/ (no template: vibes-repo-example's apps/example-api is the FastAPI example)",
    evidence: (e) => e.top === "apps",
    fallback: true,
  },
  skills: {
    manifest: "package.json",
    describe:
      "a package of agent skills: content, not code (a README catalog, one folder per skill); the TS rules do not apply",
  },
};

/** The kinds `new` can make, and what each gets: those with a template. */
export function makeableKinds(registry: KindRegistry = BASE_KINDS): Record<string, string> {
  return Object.fromEntries(
    Object.entries(registry)
      .filter(([, spec]) => spec.make)
      .map(([kind, spec]) => [kind, spec.describe]),
  );
}
