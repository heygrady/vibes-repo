import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { main } from "../../src/main.ts";
import { templateRepo } from "./template.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("repo-doctor new-repo", () => {
  it("takes --keep none: a repo with no example workspaces", async () => {
    const out: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void out.push(a.join(" ")));
    const target = join(mkdtempSync(join(tmpdir(), "new-repo-cmd-")), "demo");
    const argv = ["new-repo", target, "--name", "acme", "--keep", "none", "--dry-run"];
    expect(await main([...argv, "--template", templateRepo()])).toBe(0);
    expect(out.join("\n")).toContain("kept: none");
    expect(existsSync(target)).toBe(false);
  });
});
