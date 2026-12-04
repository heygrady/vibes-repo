import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { ceremony } from "../../../src/features/ceremony/ceremony.ts";
import { finish } from "../../../src/features/finish/finish.ts";
import { landPr } from "../../../src/features/land/land-pr.ts";
import { readLandRecord } from "../../../src/features/land/record.ts";
import { declareWorking } from "../../../src/features/working/working.ts";
import { commit, sh, stubGh, templated, tempRepo, write } from "../../fixtures.ts";
import { fast, now, passing, stub } from "../ceremony/work.ts";
import { githubWork, landing, watch } from "../land/github-work.ts";

/** feat/x in GitHub mode with a workspace another session works in, pushed. */
const withWorkspace = templated(() => {
  const w = githubWork();
  write(w.root, "packages/s/package.json", `{ "name": "@d/s", "version": "0.0.0" }\n`);
  write(w.root, "packages/s/s.ts", "s");
  sh(w.root, "add", ".");
  sh(w.root, "commit", "-q", "-m", "chore(s): workspace");
  sh(w.root, "push", "-q", "origin", "feat/x");
  return w;
});

/** Another PR merged to main meanwhile, changing `path` there. */
function mainMoves(root: string, path: string, text: string): void {
  sh(root, "switch", "-q", "-c", "other", "origin/main");
  commit(root, path, text, "feat: someone else's PR");
  sh(root, "push", "-q", "origin", "other:main");
  sh(root, "switch", "-q", "feat/x");
  sh(root, "branch", "-q", "-D", "other");
}

const read = (root: string, path: string) => readFileSync(join(root, path), "utf8");

beforeAll(() => {
  withWorkspace.warm();
  tempRepo.warm();
});

describe("the finish carries other sessions' files across the switch to main", () => {
  it("lands with declared and undeclared dirty files present and brings them to main", () => {
    const { root, bare } = withWorkspace();
    mainMoves(root, "elsewhere.txt", "merged by someone else");
    declareWorking(root, "packages/s", 120, "261204-s: waiting on a pin", new Date());
    write(root, "packages/s/s.ts", "held work in progress"); // tracked, declared
    write(root, "a.txt", "another session's edit"); // tracked, the branch changed it
    write(root, "notes.txt", "untracked"); // untracked
    const gh = landing(bare);
    const r = landPr(root, { env: gh.env, now, wait: fast, watch });
    expect(r.steps).toContain("finish");
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(sh(root, "rev-parse", "HEAD")).toBe(sh(bare, "rev-parse", "main"));
    expect(read(root, "elsewhere.txt")).toBe("merged by someone else");
    expect(read(root, "packages/s/s.ts")).toBe("held work in progress");
    expect(read(root, "a.txt")).toBe("another session's edit");
    expect(read(root, "notes.txt")).toBe("untracked");
    expect(readLandRecord(root)).toBeUndefined();
  });

  it("refuses only where git would, after the merge, with nothing lost; a rerun resumes", () => {
    const { root, bare } = withWorkspace();
    mainMoves(root, "package.json", `{ "name": "demo", "private": true, "main": 1 }\n`);
    write(root, "package.json", `{ "name": "demo", "private": true, "mine": 1 }\n`);
    const gh = landing(bare);
    expect(() => landPr(root, { env: gh.env, now, wait: fast, watch })).toThrow(
      /refused \(carry-conflict\)[\s\S]*package\.json/,
    );
    expect(sh(root, "branch", "--show-current")).toBe("feat/x");
    expect(read(root, "package.json")).toContain('"mine": 1');
    expect(readLandRecord(root)?.done).not.toContain("finish");
    // The owner brings the file across (here: keeps main's), and the rerun finishes.
    sh(root, "checkout", "--", "package.json");
    const r = landPr(root, { env: gh.env, now, wait: fast, watch });
    expect(r.steps).toEqual(["finish"]);
    expect(sh(root, "branch", "--show-current")).toBe("main");
  });

  it("outside GitHub mode too: finish merges and carries a dirty tracked file", () => {
    const { root, bare } = tempRepo();
    sh(root, "switch", "-q", "-c", "feat/x");
    commit(root, "a.txt", "a", "feat: a");
    sh(root, "push", "-q", "-u", "origin", "feat/x");
    write(root, "a.txt", "someone's edit after the PR went green");
    const green = {
      state: "OPEN",
      number: 12,
      url: "u",
      mergeable: "MERGEABLE",
      statusCheckRollup: [{ status: "COMPLETED", conclusion: "SUCCESS" }],
    };
    const gh = stubGh(green, { merge: { branch: "feat/x", bare } });
    const r = finish(root, { settleSeconds: 0, env: gh.env, now });
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(sh(root, "rev-parse", "HEAD")).toBe(r.mergeCommit);
    expect(read(root, "a.txt")).toBe("someone's edit after the PR went green");
  });
});

describe("a GitHub-mode ceremony start", () => {
  it("does not refuse over a declared package's files, and does over undeclared ones", () => {
    const { root, bare } = withWorkspace();
    write(root, "stray.txt", "x");
    const gh = stub(bare);
    expect(() => ceremony(root, { env: gh.env, shell: passing, now, wait: fast })).toThrow(
      /refused \(dirty-tree\)[\s\S]*repo: stray\.txt \(unclaimed\)/,
    );
    sh(root, "clean", "-fq", "stray.txt");
    declareWorking(root, "packages/s", 120, "261204-s: waiting on a pin", new Date());
    sh(root, "add", ".devnotes");
    sh(root, "commit", "-q", "-m", "docs(devnotes): working in s");
    sh(root, "push", "-q", "origin", "feat/x");
    write(root, "packages/s/s.ts", "held");
    let why = "";
    try {
      ceremony(root, { env: gh.env, shell: passing, now, wait: fast, watch });
    } catch (e) {
      why = (e as Error).message;
    }
    // Whatever stops it later (the stub's PR), it is not the declared package's files.
    expect(why).not.toMatch(/dirty-tree/);
    expect(read(root, "packages/s/s.ts")).toBe("held");
  });
});
