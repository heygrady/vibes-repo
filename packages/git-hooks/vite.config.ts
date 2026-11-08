import { defineConfig } from "vite-plus";

// Built only to publish (GitHub Packages); in the workspace and through links the source runs.
export default defineConfig({
  pack: {
    entry: ["src/index.ts", "src/cli.ts"],
    platform: "node",
    format: ["esm"],
    fixedExtension: false,
    dts: true,
  },
});
