import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { readHost, type Host } from "./host.ts";
import { pinPyIndex } from "./index-backend.ts";
import { linkedPyDir, linkPy, pinPy } from "./py.ts";
import { linkedTsDir, linkTs, pinTs } from "./ts.ts";

/** What a link or a pin changed, and the install that makes it real. */
export interface LinkResult {
  readonly language: "ts" | "py";
  readonly name: string;
  /** One line per manifest change. */
  readonly changed: readonly string[];
  /** The commands to run after it, in order (`yarn`; `uv sync`). */
  readonly sync: readonly (readonly string[])[];
}

/** Link the package at `path` (in another repo): `yarn link`'s portal, or a uv editable path source. */
export function link(at: string, path: string): LinkResult | string {
  const root = realpathSync(at);
  const host = readHost(path);
  if (typeof host === "string") return host;
  if (host.repo === root) return `${path} is in this repo: use a workspace dependency instead`;
  if (host.language === "ts")
    return { language: "ts", name: host.name, changed: linkTs(root, host), sync: [["yarn"]] };
  return {
    language: "py",
    name: host.name,
    changed: linkPy(root, host),
    sync: [["uv", "sync", "--inexact"]],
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
 * The repo's defaults for `pin`, from `pkg-doctor.json`:
 * `{ "pin": { "backend": "index", "index": "<name>" } }`. Switching backends is this line.
 */
export function pinDefaults(root: string): PinOptions {
  try {
    const raw = JSON.parse(readFileSync(join(root, "pkg-doctor.json"), "utf8")) as {
      pin?: PinOptions;
    };
    return raw.pin ?? {};
  } catch {
    return {};
  }
}

/**
 * Switch `name` to its portable form (unlink): the GitHub Packages range for TS; for Python the
 * git source at the version tag, or with the `index` backend a private index and a range. A
 * pinned Python package with `tag` given moves to that tag (a bump). Returns why not, and
 * changes nothing, when there is no portable form to switch to.
 */
export function pin(at: string, name: string, given: PinOptions = {}): LinkResult | string {
  const root = realpathSync(at);
  const options = { ...pinDefaults(root), ...given };
  const tsDir = linkedTsDir(root, name);
  const pyDir = linkedPyDir(root, name);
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
