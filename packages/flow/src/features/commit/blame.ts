import { existsSync } from "node:fs";
import { join } from "node:path";
import { inScope } from "./scope.ts";

/** A repo-relative file path in tool output, before any `:line:col` or `::test`. */
const PATH = /(?:^|[\s'"`([])((?:[\w@.+-]+\/)+[\w@+-][\w@.+-]*\.[A-Za-z]\w*)/gm;

/**
 * Which files a failing gate's output names, split by the scope: inside is this pass's to look
 * at, outside is another session's work showing through the whole-tree gate (the worker probe saw
 * code-rules failures in packages it never touched). Only names that are files in the repo count;
 * output that names none splits into nothing, and is reported as it is.
 */
export function gateBlame(
  root: string,
  scope: readonly string[],
  output: string,
): { inside?: string[]; outside?: string[] } {
  const named = [...new Set([...output.matchAll(PATH)].map((m) => m[1]!.replace(/^\.\//, "")))]
    .filter((p) => existsSync(join(root, p)))
    .toSorted();
  const inside = named.filter((p) => inScope(scope, p));
  const outside = named.filter((p) => !inScope(scope, p));
  return { ...(inside.length ? { inside } : {}), ...(outside.length ? { outside } : {}) };
}
