import { defineConfig } from "vite-plus";

const slow = process.env.SLOW_TESTS === "1";
// vibes-flow's commit plan asks for vitest's JSON report here, to name tests over a second.
const report = process.env.VIBES_TEST_REPORT;
const reporters: { reporters?: ["default", ["json", { outputFile: string }]] } = report
  ? { reporters: ["default", ["json", { outputFile: report }]] }
  : {};

const ignored = ["**/node_modules/**", "**/.yarn/**", "**/dist/**", ".local/**"];

export default defineConfig({
  fmt: {
    // Prose is formatted by hand; the skills' tables and wrapping are deliberate.
    ignorePatterns: [...ignored, "**/*.md"],
    printWidth: 100,
    semi: true,
    singleQuote: false,
    sortPackageJson: true,
  },
  lint: {
    ignorePatterns: ignored,
    plugins: ["typescript", "unicorn", "oxc", "import"],
    rules: {
      "max-lines": ["warn", { max: 300 }],
      "import/no-cycle": "error",
    },
    options: { typeAware: true, typeCheck: true },
    overrides: [{ files: ["**/*.test.ts"], plugins: ["vitest"] }],
  },
  // Fast tier by default; SLOW_TESTS=1 runs only the slow tier (test-doctor skill, tiers).
  test: slow
    ? { include: ["packages/*/tests/**/*.slow.test.ts"] }
    : {
        include: ["packages/*/tests/**/*.test.ts"],
        exclude: ["**/node_modules/**", "**/*.slow.test.ts"],
        // A fast test is milliseconds of work; the limit is for a machine stalled by other suites
        // (a 114 ms test once took 9 s), not a budget. Real waits are injected, not waited out.
        testTimeout: 15_000,
        // `--changed <ref>` (CI on a PR) runs only the tests the changed files reach; a change to
        // one of these runs them all. Not the manifests (vitest's default): the ceremony's version
        // step changes them on every PR that versions, and a dependency change moves yarn.lock.
        forceRerunTriggers: [
          "**/{vitest,vite}.config.*/**",
          "**/tsconfig*.json",
          "**/yarn.lock",
          "**/.yarnrc.yml",
          "**/.node-version",
          "**/packages/*/tests/fixtures*/**",
          "**/packages/*/tests/temp.ts",
        ],
        ...reporters,
      },
});
