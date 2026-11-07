import { defineConfig } from "vite-plus";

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
  test: {
    include: ["packages/*/tests/**/*.test.ts"],
  },
});
