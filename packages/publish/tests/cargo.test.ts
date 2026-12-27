import { describe, expect, it } from "vite-plus/test";
import { cargo, cargoPathDeps } from "../src/index.ts";

describe("cargo ecosystem adapter", () => {
  it("reads [package] version and ignores versions in other tables", () => {
    const toml = `[workspace]
version = "9.9.9"

[package]
name = "sim-wasm"
version = "0.2.3"
edition = "2024"

[dependencies]
serde = { version = "1.0.0" }
`;
    expect(cargo.versionIn(toml)).toBe("0.2.3");
  });

  it("returns undefined when version is inherited from workspace", () => {
    const toml = `[package]
name = "sim-core"
version.workspace = true
`;
    expect(cargo.versionIn(toml)).toBeUndefined();
  });

  it("extracts intra-workspace path dependencies from [dependencies]", () => {
    const toml = `[package]
name = "sim-wasm"
version = "0.1.0"

[dependencies]
sim-core = { path = "../sim-core" }
serde = "1.0"
sim-math = { path = "../sim-math", features = ["simd"] }

[dev-dependencies]
sim-bench = { path = "../sim-bench" }
`;
    const byDir = new Map([
      ["crates/sim-core", "sim-core"],
      ["crates/sim-math", "sim-math"],
      ["crates/sim-bench", "sim-bench"],
    ]);
    expect(cargoPathDeps("/repo", "crates/sim-wasm", toml, byDir)).toEqual([
      "sim-core",
      "sim-math",
    ]);
  });
});
