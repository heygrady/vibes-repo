import { defineConfig } from "vite-plus";

// Built only to publish (GitHub Packages); in the workspace the source runs.
export default defineConfig({
  pack: {
    entry: ["src/index.ts", "src/setup.ts"],
    platform: "node",
    format: ["esm"],
    fixedExtension: false,
    dts: true,
  },
});
