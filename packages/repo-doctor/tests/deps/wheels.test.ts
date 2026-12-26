import { describe, expect, it } from "vite-plus/test";
import { checkWheels } from "../../src/deps/wheels.ts";
import { repo } from "../fixtures.ts";

const REGISTRY = 'source = { registry = "https://pypi.org/simple" }';
const SDIST = 'sdist = { url = "https://files.example/a.tar.gz" }';

const locked = (name: string, tags: readonly string[], sdist = true): string =>
  [
    "[[package]]",
    `name = "${name}"`,
    'version = "1.2.0"',
    REGISTRY,
    ...(sdist ? [SDIST] : []),
    "wheels = [",
    ...tags.map((t) => `    { url = "https://files.example/x/${name}-1.2.0-${t}.whl", size = 1 },`),
    "]",
    "",
  ].join("\n");

const check = (python: string, ...packages: string[]) =>
  checkWheels(repo({ ".python-version": `${python}\n`, "uv.lock": packages.join("\n") }));

const MAC = "macosx_11_0_arm64";
const LINUX = "manylinux_2_27_x86_64.manylinux_2_28_x86_64";

describe("checkWheels", () => {
  it("names a package with wheels for older Pythons only, once for each platform", () => {
    const duck = locked("duckdb", [
      `cp312-cp312-${MAC}`,
      `cp314-cp314-${MAC}`,
      `cp314-cp314-${LINUX}`,
      `cp315-cp315-${LINUX}`,
    ]);
    const found = check("3.15", duck);
    expect(found.map((f) => [f.rule, f.severity, f.key])).toEqual([
      ["python-source-build", "warning", "duckdb this kind of Mac"],
    ]);
    expect(found[0]?.message).toContain("prebuilt files for Python 3.12 to 3.14 and none for 3.15");
    expect(check("3.14.2", duck)).toEqual([]);
  });

  it("knows the wheels that serve every later Python", () => {
    const stable = locked("cryptography", [`cp311-abi3-${MAC}`, `cp311-abi3-${LINUX}`]);
    const anyPython = locked("ruff", [`py3-none-${MAC}`, `py3-none-${LINUX}`]);
    const pure = locked("mixed", [`cp313-cp313-${MAC}`, "py3-none-any"]);
    expect(check("3.15", stable, anyPython, pure)).toEqual([]);
    expect(check("3.10", stable)).toHaveLength(2);
  });

  it("is quiet for what is not a lagging build", () => {
    const freeThreadedOnly = `cp315-cp315t-${MAC}`;
    expect(check("3.15", locked("pure", []))).toEqual([]); // sdist only: nothing to lag behind
    expect(check("3.15", locked("pywin32", ["cp313-cp313-win_amd64"]))).toEqual([]);
    expect(check("3.15", locked("nvidia-x", [`cp313-cp313-${LINUX}`], false))).toEqual([]);
    expect(check("3.15", locked("lib", [freeThreadedOnly]))).toHaveLength(1);
    expect(checkWheels(repo({ "uv.lock": locked("lib", [`cp313-cp313-${MAC}`]) }))).toEqual([]);
  });
});
