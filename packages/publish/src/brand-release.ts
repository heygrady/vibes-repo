import {
  type LoadedBrand,
  loadBrands,
  readKind,
  type ReleasePackage,
  type ReleaseStage,
  type ReleaseStep,
} from "@heygrady/repo-doctor";
import { tagName } from "./history.ts";
import type { Versioned } from "./ecosystems/types.ts";
import { findPackages } from "./packages.ts";

/** Ask every brand for its steps in one stage and print each as run or no-op. */
export type BrandSteps = (stage: ReleaseStage, say: (line: string) => void) => void;

/**
 * The declared brands' release steps (pkg-doctor `docs/brands.md`). A brand that did not load
 * stops the release before anything runs: its steps would be a silent skip. In each stage that
 * runs, each brand is asked about each package of one of its own kinds, and its answer is printed
 * like a built-in step: `  <brand>/<step> <folder>: run (...)` or `: no-op: <reason>`.
 */
export function brandSteps(root: string): BrandSteps {
  const load = loadBrands(root);
  if (load.findings.length > 0)
    throw new Error(
      `a declared brand did not load; fix it before releasing (pkg-doctor check):\n  ${load.findings.map((f) => f.message).join("\n  ")}`,
    );
  const brands = load.brands.filter((b) => b.brand.release);
  if (brands.length === 0) return () => {};
  return (stage, say) => {
    for (const pkg of findPackages(root)) {
      const kind = readKind(root, pkg.dir);
      if (kind === undefined) continue;
      for (const loaded of brands) ask(loaded, stage, say, root, pkg, kind);
    }
  };
}

function ask(
  { brand }: LoadedBrand,
  stage: ReleaseStage,
  say: (line: string) => void,
  root: string,
  pkg: Versioned,
  kind: string,
): void {
  if (!brand.release || !Object.hasOwn(brand.kinds ?? {}, kind)) return;
  const { dir, folder, name, version } = pkg;
  const asked: ReleasePackage = { root, dir, folder, name, kind, version, tag: tagName(pkg) };
  const step = brand.release(asked, stage) as ReleaseStep | undefined;
  const head = `  ${brand.name}/${step?.name ?? "release"} ${folder}`;
  if (!step) return say(`${head}: no-op: the brand names no step for ${stage}`);
  if ("noOp" in step) return say(`${head}: no-op: ${step.noOp}`);
  const detail = step.run(asked);
  say(`${head}: run${detail ? ` (${detail})` : ""}`);
}
