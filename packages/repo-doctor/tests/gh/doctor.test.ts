import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { ghDoctor, offCount, renderReport } from "../../src/gh/index.ts";
import { home, repo } from "../fixtures.ts";
import { json, RULESET, recorded } from "./recorded.ts";

const VIBES = JSON.stringify({
  kind: "library",
  visibility: "private",
  publish: { strategy: "registry", prs: true },
  environments: { local: {}, ci: {} },
});

const RELEASE = `jobs:\n  r:\n    env:\n      YARN_NPM_AUTH_TOKEN: \${{ secrets.HEYGRADY_TOKEN }}\n    steps:\n      - uses: changesets/action@v1\n        env:\n          GITHUB_TOKEN: \${{ secrets.GITHUB_TOKEN }}\n`;
const DEPENDABOT = "registries:\n  gh:\n    token: ${{ secrets.HEYGRADY_TOKEN }}\n";

/** A GitHub-mode repo that reads one secret from its workflow and from dependabot.yml. */
function demo(extra: Record<string, string | null> = {}): string {
  return repo({
    "vibes.json": VIBES,
    ".github/workflows/release.yml": RELEASE,
    ".github/dependabot.yml": DEPENDABOT,
    ...extra,
  });
}

const rows = (root: string, overrides = {}) =>
  ghDoctor(recorded(overrides), root, "heygrady/demo", HOME).rows;
const byCheck = (found: ReturnType<typeof rows>, check: string) =>
  found.filter((r) => r.check === check);

/** A home whose rc files are as `repo-doctor registry --apply` writes them. */
const HOME = home({}, true);

describe("ghDoctor", () => {
  it("is ok for a GitHub-mode repo that is as it should be", () => {
    const report = ghDoctor(recorded(), demo(), "heygrady/demo", HOME);
    expect(report.mode).toBe("github");
    expect(report.rows.filter((r) => r.status === "warn")).toEqual([]);
    expect(report.rows.map((r) => r.check)).toEqual([
      "gh auth",
      "registry token",
      "home secrets",
      "registry config",
      "repo settings",
      "delete on merge",
      "main ruleset",
      "required checks",
      "classic protection",
      "actions",
      "actions PRs",
      "actions secrets",
      "dependabot secrets",
      "collaborators",
      "packages",
    ]);
    expect(renderReport(report)).toMatch(/gh doctor: ok$/);
  });

  it("finds the repo from gh when --repo is not given, and refuses when there is none", () => {
    const run = recorded({
      "gh repo view --json nameWithOwner": json({ nameWithOwner: "heygrady/demo" }),
    });
    expect(ghDoctor(run, demo(), undefined, HOME).repo).toBe("heygrady/demo");
    expect(() => ghDoctor(recorded(), demo(), undefined, HOME)).toThrow(AggregateError);
  });

  it("flags a gh token without the scopes the repo's workflows need", () => {
    const row = byCheck(
      rows(demo(), {
        "gh auth status": {
          status: 0,
          stdout: "account heygrady\n  - Token scopes: 'gist', 'repo'\n",
          stderr: "",
        },
      }),
      "gh auth",
    )[0];
    expect(row).toMatchObject({ status: "warn", fix: "gh auth refresh -s workflow" });
  });

  it("flags a registry token Yarn cannot use, only for repos that publish to a registry", () => {
    const fail = { "yarn npm whoami --scope heygrady": { status: 1, stdout: "", stderr: "401" } };
    expect(byCheck(rows(demo(), fail), "registry token")[0]?.status).toBe("warn");
    const tags = demo({
      "vibes.json": VIBES.replace('"registry"', '"tags"'),
    });
    expect(byCheck(rows(tags, fail), "registry token")).toEqual([]);
  });

  it("reads the login out of Yarn's formatted whoami", () => {
    const yarn = {
      "yarn npm whoami --scope heygrady": {
        status: 0,
        stdout: "➤ YN0000: heygrady\n➤ YN0000: Done in 0s 221ms\n",
        stderr: "",
      },
    };
    expect(byCheck(rows(demo(), yarn), "registry token")[0]?.detail).toBe(
      "@heygrady reads as heygrady",
    );
  });

  it("wants merge commits only and delete-on-merge in GitHub mode, not in backup mode", () => {
    const squash = {
      "gh api repos/heygrady/demo": json({
        private: true,
        allow_merge_commit: true,
        allow_squash_merge: true,
        delete_branch_on_merge: false,
      }),
    };
    const found = rows(demo(), squash);
    const row = byCheck(found, "repo settings")[0];
    expect(row?.status).toBe("warn");
    expect(row?.fix).toContain("-X PATCH repos/heygrady/demo");
    // No auto-merge row: the release command merges with gh, GitHub's auto-merge is not used.
    expect(byCheck(found, "auto-merge")).toEqual([]);
    expect(byCheck(found, "delete on merge")[0]).toMatchObject({
      status: "warn",
      fix: "gh api -X PATCH repos/heygrady/demo -F delete_branch_on_merge=true",
    });
    const backup = demo({ "vibes.json": VIBES.replace(',"prs":true', "") });
    const quiet = rows(backup, squash);
    expect(byCheck(quiet, "repo settings")[0]?.status).toBe("ok");
    expect(byCheck(quiet, "delete on merge")).toEqual([]);
  });

  it("flags a vibes.json visibility that GitHub contradicts", () => {
    const row = byCheck(
      rows(demo(), { "gh api repos/heygrady/demo": json({ private: false }) }),
      "repo settings",
    )[0];
    expect(row?.detail).toContain("vibes.json says private, GitHub says public");
  });

  it("flags a required status check on main as off policy where a version PR runs", () => {
    const found = rows(demo(), {
      "gh api repos/heygrady/demo/rulesets/1": {
        status: 0,
        stdout: RULESET(["deletion", "non_fast_forward", "pull_request", "required_status_checks"]),
        stderr: "",
      },
    });
    expect(byCheck(found, "required checks")[0]).toMatchObject({ status: "warn" });
    expect(byCheck(found, "main ruleset")[0]?.status).toBe("ok");
  });

  it("needs no PR rule, even in GitHub mode, and counts rulesets that cover main only", () => {
    const noPr = {
      "gh api repos/heygrady/demo/rulesets/1": {
        status: 0,
        stdout: RULESET(["deletion", "non_fast_forward"]),
        stderr: "",
      },
    };
    expect(byCheck(rows(demo(), noPr), "main ruleset")[0]?.status).toBe("ok");
    const elsewhere = {
      "gh api repos/heygrady/demo/rulesets/1": {
        status: 0,
        stdout: RULESET(["deletion", "non_fast_forward", "pull_request"], ["refs/heads/dev"]),
        stderr: "",
      },
    };
    expect(byCheck(rows(demo(), elsewhere), "main ruleset")[0]?.detail).toContain(
      "no active ruleset on main",
    );
    const disabled = {
      "gh api repos/heygrady/demo/rulesets/1": {
        status: 0,
        stdout: RULESET(["deletion"], ["~DEFAULT_BRANCH"], "disabled"),
        stderr: "",
      },
    };
    expect(byCheck(rows(demo(), disabled), "main ruleset")[0]?.status).toBe("warn");
  });

  it("flags classic branch protection that rulesets replace", () => {
    const row = byCheck(
      rows(demo(), { "gh api repos/heygrady/demo/branches/main/protection": json({}) }),
      "classic protection",
    )[0];
    expect(row?.status).toBe("warn");
  });

  it("wants the default token read, and Actions allowed to create PRs where a version PR comes", () => {
    const write = {
      "gh api repos/heygrady/demo/actions/permissions/workflow": json({
        default_workflow_permissions: "write",
        can_approve_pull_request_reviews: false,
      }),
    };
    const found = rows(demo(), write);
    expect(byCheck(found, "actions")[0]?.detail).toContain("default token should be read");
    // GitHub mode: CI opens the version PR with the workflow's token.
    const prs = byCheck(found, "actions PRs")[0];
    expect(prs).toMatchObject({ status: "warn" });
    expect(prs?.detail).toContain("cannot open the version PR");
    expect(prs?.fix).toBe(
      "gh api -X PUT repos/heygrady/demo/actions/permissions/workflow -f default_workflow_permissions=read -F can_approve_pull_request_reviews=true",
    );
    // Backup mode with no changesets/action: no version PR, no row.
    const plain = demo({
      "vibes.json": VIBES.replace(',"prs":true', ""),
      ".github/workflows/release.yml": "jobs: {}\n",
    });
    expect(byCheck(rows(plain, write), "actions PRs")).toEqual([]);
  });

  it("says no workflows when the repo has none", () => {
    const bare = repo({ "vibes.json": VIBES });
    expect(byCheck(rows(bare), "actions")[0]).toMatchObject({
      status: "ok",
      detail: "no workflows",
    });
  });

  it("reports each referenced secret missing from its store, names only", () => {
    const found = rows(demo(), {
      "gh secret list -R heygrady/demo --app actions": { status: 0, stdout: "", stderr: "" },
      "gh secret list -R heygrady/demo --app dependabot": { status: 0, stdout: "", stderr: "" },
    });
    expect(byCheck(found, "actions secrets")[0]?.fix).toBe(
      "gh secret set HEYGRADY_TOKEN -R heygrady/demo",
    );
    expect(byCheck(found, "dependabot secrets")[0]?.fix).toBe(
      "gh secret set HEYGRADY_TOKEN -R heygrady/demo --app dependabot",
    );
    expect(JSON.stringify(found)).not.toContain("GITHUB_TOKEN");
  });

  it("notes a secret nothing reads", () => {
    const found = rows(demo(), {
      "gh secret list -R heygrady/demo --app actions": {
        status: 0,
        stdout: "HEYGRADY_TOKEN\t2026\nOLD_KEY\t2025\n",
        stderr: "",
      },
    });
    expect(byCheck(found, "actions secrets")[0]?.detail).toContain("nothing reads OLD_KEY");
  });

  it("lists a lone collaborator without a warning, and flags a package more public than its repo", () => {
    const found = rows(demo(), {
      "gh api repos/heygrady/demo/collaborators": json([{ login: "heygrady", role_name: "admin" }]),
      "gh api user/packages?package_type=npm&per_page=100": json([
        { name: "demo-x", visibility: "public", repository: { full_name: "heygrady/demo" } },
      ]),
    });
    expect(byCheck(found, "collaborators")[0]?.status).toBe("ok");
    expect(byCheck(found, "packages")[0]?.detail).toContain("demo-x is public");
  });

  it("turns an unreadable API into a warning, not a crash", () => {
    const report = ghDoctor(
      (cmd, args) =>
        cmd === "gh" && args[0] === "api"
          ? { status: 1, stdout: "", stderr: "HTTP 403" }
          : recorded()(cmd, args),
      demo(),
      "heygrady/demo",
      HOME,
    );
    expect(offCount(report)).toBeGreaterThan(4);
  });

  it("reads only the workflow yaml files for secret names", () => {
    const root = demo();
    mkdirSync(join(root, ".github/workflows"), { recursive: true });
    writeFileSync(join(root, ".github/workflows/notes.txt"), "secrets.IGNORED");
    expect(JSON.stringify(rows(root))).not.toContain("IGNORED");
  });
});
