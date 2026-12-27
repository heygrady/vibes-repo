/**
 * Pure manifest parity and entry extraction for published artifact verification (`verify.ts`).
 * Workspace code imports `src/*.ts` while consumers install `publishConfig` (`dist/*.js`);
 * keeping them aligned catches drift before packing.
 */

export interface PackageManifest {
  readonly name?: string;
  readonly private?: boolean;
  readonly exports?: unknown;
  readonly bin?: string | Readonly<Record<string, string>>;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly optionalDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
  readonly publishConfig?: {
    readonly exports?: unknown;
    readonly bin?: string | Readonly<Record<string, string>>;
    readonly access?: string;
    readonly registry?: string;
  };
  readonly vibes?: {
    readonly kind?: string;
    readonly verify?: {
      /** Subpaths (e.g. `"./setup"`) that need a host runtime (Vitest, browser); still typechecked. */
      readonly skipRuntime?: readonly string[];
    };
  };
}

/** Map a published `./dist/<x>.js` (or `.mjs`/`.cjs`) path back to its `./src/<x>.ts` source. */
export function distToSource(file: string): string {
  return file.replace(/^\.\/dist\/(.*)\.(?:m|c)?js$/, "./src/$1.ts");
}

/**
 * Derive the expected workspace `exports` from `publishConfig.exports`: strip `types` conditions,
 * map `./dist/*.js` to `./src/*.ts`, and unwrap single-`default` objects to a string.
 */
export function expectedSourceExports(published: unknown): unknown {
  if (typeof published === "string") return distToSource(published);
  if (!published || typeof published !== "object" || Array.isArray(published)) return published;
  const out: Record<string, unknown> = {};
  for (const [subpath, target] of Object.entries(published as Record<string, unknown>)) {
    if (typeof target === "string") {
      out[subpath] = distToSource(target);
      continue;
    }
    if (!target || typeof target !== "object" || Array.isArray(target)) {
      out[subpath] = target;
      continue;
    }
    const mapped: Record<string, unknown> = {};
    for (const [cond, val] of Object.entries(target as Record<string, unknown>)) {
      if (cond === "types") continue;
      mapped[cond] = typeof val === "string" ? distToSource(val) : val;
    }
    const keys = Object.keys(mapped);
    out[subpath] = keys.length === 1 && "default" in mapped ? mapped.default : mapped;
  }
  return out;
}

/** Derive expected workspace `bin` from `publishConfig.bin`. */
export function expectedSourceBin(
  published: string | Readonly<Record<string, string>>,
): string | Record<string, string> {
  if (typeof published === "string") return distToSource(published);
  const out: Record<string, string> = {};
  for (const [name, file] of Object.entries(published)) out[name] = distToSource(file);
  return out;
}

/**
 * Check that a package's workspace `exports` and `bin` mirror `publishConfig.exports` and
 * `publishConfig.bin` when both are declared. Returns a list of human-readable failures.
 */
export function checkManifestParity(folder: string, manifest: PackageManifest): string[] {
  const failures: string[] = [];
  const pubExports = manifest.publishConfig?.exports;
  if (pubExports !== undefined && manifest.exports !== undefined) {
    const expected = expectedSourceExports(pubExports);
    if (JSON.stringify(manifest.exports) !== JSON.stringify(expected)) {
      failures.push(`${folder}: exports and publishConfig.exports differ`);
    }
  }
  const pubBin = manifest.publishConfig?.bin;
  if (pubBin !== undefined && manifest.bin !== undefined) {
    const pkgName = manifest.name ?? folder;
    const actual = Object.fromEntries(binEntries(pkgName, manifest.bin));
    const expected = Object.fromEntries(
      binEntries(pkgName, pubBin).map(([cmd, file]) => [cmd, distToSource(file)]),
    );
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      failures.push(`${folder}: bin and publishConfig.bin differ`);
    }
  }
  return failures;
}

/**
 * Import specifiers to verify for an unpacked package (skips `./package.json`, wildcards, and
 * non-JS asset subpaths such as `.json` or `.css`). Pass `skipSubpaths` to omit subpaths that
 * require a host runtime (e.g. Vitest setup files or browser-only entries).
 */
export function exportSpecifiers(
  name: string,
  exportsField: unknown,
  skipSubpaths: readonly string[] = [],
): string[] {
  if (!exportsField) return [];
  const skip = new Set(skipSubpaths);
  if (typeof exportsField === "string") return skip.has(".") ? [] : [name];
  if (typeof exportsField !== "object" || Array.isArray(exportsField)) return [];
  const specifiers: string[] = [];
  for (const subpath of Object.keys(exportsField as Record<string, unknown>)) {
    if (!subpath.startsWith(".")) continue;
    if (subpath.includes("*")) continue;
    if (/\.(?:json|css|wasm|md)$/i.test(subpath)) continue;
    if (skip.has(subpath)) continue;
    specifiers.push(subpath === "." ? name : `${name}/${subpath.slice(2)}`);
  }
  return specifiers;
}

/** Normalize a package's `bin` field into `[commandName, relativePath]` pairs. */
export function binEntries(
  pkgName: string,
  binField: string | Readonly<Record<string, string>> | undefined,
): Array<[string, string]> {
  if (!binField) return [];
  if (typeof binField === "string") {
    const base = pkgName.includes("/") ? (pkgName.split("/")[1] ?? pkgName) : pkgName;
    return [[base, binField]];
  }
  return Object.entries(binField);
}
