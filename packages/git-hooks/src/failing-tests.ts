// oxlint-disable-next-line no-control-regex
const ANSI = /\u001B\[[0-9;]*[A-Za-z]/g;
/** pytest's short summary (`FAILED path::test - why`, `ERROR path::test`). */
const PYTEST = /^(?:FAILED|ERROR) (\S+::\S+|\S+\.py)/;
/** vitest's failed test or file (` FAIL  path > suite > test`, ` × path > test`). */
const VITEST = /^\s*(?:FAIL|×)\s+(\S+\.[cm]?[jt]sx?(?: > .+?)?)(?:\s+\d+ms)?\s*$/;

/**
 * The tests a red run names, in the order it names them, once each: pytest's short summary
 * lines and vitest's FAIL lines. A red gate leads with these, because the end of a test run's
 * output is often duration tables or another test's stderr, not the failure
 * (tecmo-super-bowl, 2026-12-15: a commit pass could not tell which test was red).
 */
export function failingTests(output: string): string[] {
  const seen = new Set<string>();
  for (const raw of output.replace(ANSI, "").split("\n")) {
    const line = raw.trimEnd();
    const name = PYTEST.exec(line)?.[1] ?? VITEST.exec(line)?.[1];
    if (name) seen.add(name.trim());
  }
  return [...seen];
}
