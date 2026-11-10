/**
 * The brand extension point (pkg-doctor `docs/brands.md`): a brand is a package that adds package
 * kinds, rules keyed by kind, release steps per environment and the names of its skills. A repo
 * declares its brands in `vibes.json` `"brands"`. The interface lives here, in the repo layer,
 * because both pkg-doctor (kinds, rules) and publish (release steps) load brands and both build
 * on repo-doctor; what a kind is stays pkg-doctor's (`K`, its `KindSpec`).
 */

/**
 * The brand API these tools speak. A brand states the one it was built for (`brandApi`); a newer
 * one is refused, since its kinds or steps may mean something these tools cannot do. Bump it
 * only for a change an older brand would misread, and say so in pkg-doctor `docs/brands.md`.
 */
export const BRAND_API = 1;

/** Publish's release stages, one per environment (publish skill). */
export const RELEASE_STAGES = ["local", "github", "web-host"] as const;
export type ReleaseStage = (typeof RELEASE_STAGES)[number];

/** What a brand rule sees of a workspace whose recorded kind it is keyed to. */
export interface BrandWorkspace {
  readonly root: string;
  /** Repo-relative folder, e.g. `packages/encoder`. */
  readonly dir: string;
  /** The kind its manifest records. */
  readonly kind: string;
  /** Its manifest's package or distribution name. */
  readonly name?: string;
  /** A file inside the workspace, or "" when there is none. */
  read(path: string): string;
  /** A path inside the workspace exists. */
  has(path: string): boolean;
}

/** One finding a brand rule reports; the tool adds the rule id, the path and the layer. */
export interface BrandFinding {
  readonly severity: "error" | "warning";
  readonly message: string;
  /** Tells two findings of the rule in one workspace apart (the baseline keeps it). */
  readonly key?: string;
}

/** A rule keyed by kind: it runs on every workspace that records one of `kinds`. */
export interface BrandRule {
  /** Reported as `<brand>/<id>`: lowercase words joined by `-`. */
  readonly id: string;
  /** The kinds it checks: the brand's own, or any other (a base kind such as `ts`). */
  readonly kinds: readonly string[];
  readonly check: (workspace: BrandWorkspace) => readonly BrandFinding[];
}

/** The package a release step is asked about: one of the brand's kinds, with a version. */
export interface ReleasePackage {
  readonly root: string;
  readonly dir: string;
  /** The folder name: the commit scope and the tag prefix. */
  readonly folder: string;
  readonly name: string;
  readonly kind: string;
  readonly version: string;
  /** `<folder>@<version>`. */
  readonly tag: string;
}

/**
 * A release step, or an explicit no-op with its reason: publish prints `run` or `no-op`, never
 * a silent skip. `run` returns a short detail for the line; it throws to stop the release.
 */
export type ReleaseStep =
  | { readonly name: string; readonly run: (pkg: ReleasePackage) => string | void }
  | { readonly name: string; readonly noOp: string };

/** What a brand package's entry exports as its default export. */
export interface Brand<K = unknown> {
  /** The brand API it was built for (`BRAND_API`). */
  readonly brandApi: number;
  /** Short and lowercase (`vibes-model`): its rule ids are `<name>/<rule>`. */
  readonly name: string;
  /** The kinds it adds, by name; merged over the base kinds (pkg-doctor's `KindSpec`). */
  readonly kinds?: Readonly<Record<string, K>>;
  readonly rules?: readonly BrandRule[];
  /** Its step for a package of one of its kinds, in one stage. */
  readonly release?: (pkg: ReleasePackage, stage: ReleaseStage) => ReleaseStep;
  /** The skills it ships, linked the usual way (`pkg-doctor skills`). */
  readonly skills?: readonly string[];
}
