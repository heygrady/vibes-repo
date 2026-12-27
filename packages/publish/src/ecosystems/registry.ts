import { cargo } from "./cargo.ts";
import { node } from "./node.ts";
import type { Ecosystem, Versioned } from "./types.ts";
import { uv } from "./uv.ts";

/** Every language the version step knows, in the order a folder is tried (a new one is a line here). */
export const ECOSYSTEMS: readonly Ecosystem[] = [node, uv, cargo];

/** The ecosystem that found a workspace. */
export function ecosystemOf(pkg: Pick<Versioned, "kind">): Ecosystem {
  const found = ECOSYSTEMS.find((e) => e.kind === pkg.kind);
  if (!found) throw new Error(`no ecosystem for kind ${pkg.kind}`);
  return found;
}
