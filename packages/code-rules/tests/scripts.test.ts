import { describe, expect, it } from "vite-plus/test";
import { checkRootScripts, isContractScript } from "../src/rules/index.ts";
import { tempRepo } from "./fixtures.ts";

/** The findings for a repo with these files, as `<severity> <key> <path>`. */
function found(files: Record<string, string>): string[] {
  return checkRootScripts(tempRepo(files)).map((v) => `${v.severity} ${v.key} ${v.path}`);
}

const scripts = (s: Record<string, string>) => JSON.stringify({ scripts: s });
const tasks = (t: Record<string, string>) => JSON.stringify({ tasks: t });

describe("root-scripts", () => {
  it("knows the contract names and their parts", () => {
    expect(
      [
        "check",
        "fmt:check",
        "test:slow",
        "check:py",
        "lint:deno",
        "test:e2e",
        "release:destinations",
      ].map(isContractScript),
    ).toEqual([true, true, true, true, true, true, true]);
    expect(["ocr:batch", "rom:build", "format", "release"].map(isContractScript)).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it("is quiet for a root with the contract alone", () => {
    expect(
      found({ "package.json": scripts({ check: "vp check", "test:py": "uv run pytest" }) }),
    ).toEqual([]);
  });

  it("fails a root script or deno task outside the contract", () => {
    expect(
      found({
        "package.json": scripts({ check: "vp check", "ocr:batch": "uv run ocr" }),
        "deno.json": tasks({ "rom:build": "deno run -A tools/rom/main.ts" }),
      }),
    ).toEqual(["error script ocr:batch package.json", "error script rom:build deno.json"]);
  });

  it("lets AGENTS.md name a repo command, in code only", () => {
    const agents =
      "# x\n\n| `deno task rom:build` | build the ROM |\n| `gpu:host` | the GPU host |\n\nhooks:install in prose does not count.\n";
    expect(
      found({
        "AGENTS.md": agents,
        "deno.json": tasks({ "rom:build": "a", "gpu:host": "b", "hooks:install": "c" }),
      }),
    ).toEqual(["error script hooks:install deno.json"]);
  });

  it("looks only at the root manifests, not a workspace's own", () => {
    expect(found({ "packages/a/package.json": scripts({ "ocr:batch": "x" }) })).toEqual([]);
  });
});
