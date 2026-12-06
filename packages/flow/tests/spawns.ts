/**
 * Count the git processes a flow command starts: `countGit` puts a logging `git`
 * (tests/bin-git/git) first on PATH for the length of `run`, then restores PATH. Every git flow
 * spawns inherits PATH, so each one is logged; git's own children (pack-objects, upload-pack)
 * run from git's exec path and are not. Build stub gh and fixtures before the call, not inside.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isFixedFact } from "../src/git.ts";
import { tempDir } from "./temp.ts";

const SHIM = join(import.meta.dirname, "bin-git");
const REAL = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();

export function countGit<T>(run: () => T): { result: T; calls: string[] } {
  const log = join(tempDir("vibes-flow-gitlog-"), "git.log");
  writeFileSync(log, "");
  const saved = {
    PATH: process.env.PATH,
    log: process.env.FLOW_GIT_LOG,
    real: process.env.FLOW_GIT_REAL,
  };
  process.env.PATH = `${SHIM}:${saved.PATH}`;
  process.env.FLOW_GIT_LOG = log;
  process.env.FLOW_GIT_REAL = REAL;
  try {
    const result = run();
    return { result, calls: readFileSync(log, "utf8").split("\n").filter(Boolean) };
  } finally {
    process.env.PATH = saved.PATH;
    if (saved.log === undefined) delete process.env.FLOW_GIT_LOG;
    else process.env.FLOW_GIT_LOG = saved.log;
    if (saved.real === undefined) delete process.env.FLOW_GIT_REAL;
    else process.env.FLOW_GIT_REAL = saved.real;
  }
}

/** The fixed facts (`isFixedFact`) asked of git more than once in `calls`: none within one run. */
export function repeatedFacts(calls: readonly string[]): string[] {
  const facts = calls.filter((c) => isFixedFact(c.split(" ")));
  return facts.filter((c, i) => facts.indexOf(c) !== i);
}

/** The calls that go to a remote for refs: `fetch` and `pull` (a local `fetch .` is not one). */
export const remoteFetches = (calls: readonly string[]): string[] =>
  calls.filter((c) => /^(fetch|pull)\b/.test(c) && !c.startsWith("fetch -q . "));
