import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  rmdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, posix } from "node:path";

/**
 * The policy: every test lives in the workspace's `tests/` folder, mirroring `src/`
 * (`src/foo/bar.ts` -> `tests/foo/bar.test.ts`; Python `src/<module>/foo/bar.py` ->
 * `tests/foo/test_bar.py`). Tests in `test/`, `__tests__/` or next to the code in `src/` are moved.
 */
const TEST_FILE = /(\.(test|spec)\.[cm]?[jt]sx?|^test_.*\.py|_test\.py|^conftest\.py)$/;
const STRAY_DIRS = new Set(["test", "__tests__"]);
const SKIP = new Set(["node_modules", "dist", "build", "coverage", "__pycache__"]);
const JS_FILE = /\.[cm]?[jt]sx?$/;
const PY_RELATIVE = /^\s*from\s+\.+\w*\s+import\b/m;

export interface TestMove {
  /** Workspace-relative paths, `/`-separated. */
  readonly from: string;
  readonly to: string;
}

function walk(dir: string, rel: string, out: string[]): void {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name) || name.startsWith(".")) continue;
    const path = join(dir, name);
    const r = rel ? `${rel}/${name}` : name;
    if (statSync(path).isDirectory()) walk(path, r, out);
    else out.push(r);
  }
}

/** Where a stray test file belongs under `tests/`, or undefined when it is already there. */
function destination(file: string, python: boolean): string | undefined {
  const parts = file.split("/");
  if (parts[0] === "tests") return undefined;
  const inStrayDir = parts.some((p) => STRAY_DIRS.has(p));
  if (parts[0] === "src") {
    if (!inStrayDir && !TEST_FILE.test(parts.at(-1) ?? "")) return undefined;
    parts.shift();
    if (python && parts.length > 1) parts.shift(); // drop the module folder
  } else if (STRAY_DIRS.has(parts[0] ?? "")) parts.shift();
  else return undefined;
  return ["tests", ...parts.filter((p) => !STRAY_DIRS.has(p))].join("/");
}

/** Test files that are not in `tests/`, and where each one goes. */
export function strayTests(root: string, dir: string, python: boolean): TestMove[] {
  const files: string[] = [];
  const base = join(root, dir);
  walk(join(base, "src"), "src", files);
  for (const d of STRAY_DIRS) walk(join(base, d), d, files);
  return files.flatMap((from) => {
    const to = destination(from, python);
    return to ? [{ from, to }] : [];
  });
}

/** Deno's test names (`*_test.ts`) and the standard's (`*.test.ts`). */
const JS_TEST_FILE = /(_test|\.test|\.spec)\.[cm]?[jt]sx?$/;
const DENO_TEST_FILE = /_test\.[cm]?[jt]sx?$/;

/** Every JS/TS test file in the workspace outside a `tests/` folder, wherever it sits (Deno's view). */
export function jsTestsOutsideTests(root: string, dir: string): string[] {
  const files: string[] = [];
  walk(join(root, dir), "", files);
  return files.filter((f) => {
    const parts = f.split("/");
    return !parts.includes("tests") && JS_TEST_FILE.test(parts.at(-1) ?? "");
  });
}

/**
 * Deno-named tests (`*_test.ts`) outside `tests/` that `strayTests` does not move: a Deno member
 * that gains a `package.json` still has them beside the code, and `fix` leaves them (moving them
 * is the repo's own decision, as for a Deno member).
 */
export function denoNamedTests(root: string, dir: string): string[] {
  const moved = new Set(strayTests(root, dir, false).map((m) => m.from));
  return jsTestsOutsideTests(root, dir).filter(
    (f) => !moved.has(f) && DENO_TEST_FILE.test(f.split("/").at(-1) ?? ""),
  );
}

export function hasTestsFolder(root: string, dir: string): boolean {
  return existsSync(join(root, dir, "tests"));
}

function relativeSpecifier(fromFile: string, target: string): string {
  const spec = posix.relative(posix.dirname(fromFile), target);
  return spec.startsWith(".") ? spec : `./${spec}`;
}

/** Point a moved JS/TS file's relative imports (and mocks) at the same targets from its new place. */
function rewriteImports(text: string, move: TestMove, moved: ReadonlyMap<string, string>): string {
  return text.replace(
    /((?:from|import|require|mock|importActual)\s*\(?\s*)(["'])(\.\.?\/[^"']*)\2/g,
    (whole, lead: string, quote: string, spec: string) => {
      const target = posix.normalize(posix.join(posix.dirname(move.from), spec));
      const now = moved.get(target) ?? target;
      return `${lead}${quote}${relativeSpecifier(move.to, now)}${quote}`;
    },
  );
}

function removeEmptyDirs(dir: string, stop: string): void {
  let d = dir;
  while (d.startsWith(stop) && d !== stop && existsSync(d) && readdirSync(d).length === 0) {
    rmdirSync(d);
    d = dirname(d);
  }
}

/**
 * Move stray tests into `tests/`, rewriting relative imports in JS/TS. Returns the files left in
 * place, with why: a destination that already exists, or a Python test with relative imports.
 */
export function moveStrayTests(root: string, dir: string, python: boolean): string[] {
  const base = join(root, dir);
  const moves = strayTests(root, dir, python);
  const left: string[] = [];
  const doable = moves.filter((m) => {
    const text = readFileSync(join(base, m.from), "utf8");
    if (existsSync(join(base, m.to))) left.push(`${m.from}: ${m.to} already exists`);
    else if (m.from.endsWith(".py") && PY_RELATIVE.test(text))
      left.push(`${m.from}: relative imports; import by package name, then move it`);
    else return true;
    return false;
  });
  const moved = new Map(doable.map((m) => [m.from, m.to]));
  for (const m of doable) {
    const src = join(base, m.from);
    const dest = join(base, m.to);
    mkdirSync(dirname(dest), { recursive: true });
    if (JS_FILE.test(m.from)) {
      writeFileSync(dest, rewriteImports(readFileSync(src, "utf8"), m, moved));
      rmSync(src);
    } else renameSync(src, dest);
    removeEmptyDirs(dirname(src), base);
  }
  return left.map((l) => `${dir}/${l}`);
}
