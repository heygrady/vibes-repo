import type { Runner, RunResult } from "../../src/gh/runner.ts";

const AUTH = `github.com
  ✓ Logged in to github.com account heygrady (keyring)
  - Token: gho_************************************
  - Token scopes: 'gist', 'read:org', 'repo', 'workflow'
`;

const RULESET = (rules: string[], include = ["~DEFAULT_BRANCH"], enforcement = "active") =>
  JSON.stringify({
    id: 1,
    name: "main",
    enforcement,
    conditions: { ref_name: { include, exclude: [] } },
    rules: rules.map((type) => ({ type })),
  });

/** Responses recorded from `gh` against a GitHub-mode repo that is as it should be. */
export const HEALTHY: Record<string, RunResult> = {
  "gh auth status": { status: 0, stdout: AUTH, stderr: "" },
  "yarn npm whoami --scope heygrady": { status: 0, stdout: "heygrady\n", stderr: "" },
  "gh api repos/heygrady/demo": {
    status: 0,
    stdout: JSON.stringify({
      private: true,
      allow_merge_commit: true,
      allow_squash_merge: false,
      allow_rebase_merge: false,
      delete_branch_on_merge: true,
      allow_auto_merge: true,
    }),
    stderr: "",
  },
  "gh api repos/heygrady/demo/rulesets": { status: 0, stdout: '[{"id":1}]', stderr: "" },
  "gh api repos/heygrady/demo/rulesets/1": {
    status: 0,
    stdout: RULESET(["deletion", "non_fast_forward", "pull_request"]),
    stderr: "",
  },
  "gh api repos/heygrady/demo/branches/main/protection": {
    status: 1,
    stdout: '{"message":"Branch not protected"}',
    stderr: "gh: Branch not protected (HTTP 404)",
  },
  "gh api repos/heygrady/demo/actions/permissions/workflow": {
    status: 0,
    stdout: '{"default_workflow_permissions":"read","can_approve_pull_request_reviews":true}',
    stderr: "",
  },
  "gh secret list -R heygrady/demo --app actions": {
    status: 0,
    stdout: "HEYGRADY_TOKEN\t2026-11-08T03:21:55Z\n",
    stderr: "",
  },
  "gh secret list -R heygrady/demo --app dependabot": {
    status: 0,
    stdout: "HEYGRADY_TOKEN\t2026-11-08T03:21:55Z\n",
    stderr: "",
  },
  "gh api repos/heygrady/demo/collaborators": {
    status: 0,
    stdout: '[{"login":"heygrady","role_name":"admin"},{"login":"caomania","role_name":"write"}]',
    stderr: "",
  },
  "gh api user/packages?package_type=npm&per_page=100": {
    status: 0,
    stdout: JSON.stringify([
      { name: "demo-doctor", visibility: "private", repository: { full_name: "heygrady/demo" } },
      { name: "other", visibility: "public", repository: { full_name: "heygrady/other" } },
    ]),
    stderr: "",
  },
};

/** The recorded responses, with some replaced; a call nobody recorded fails loudly. */
export function recorded(overrides: Record<string, RunResult | null> = {}): Runner {
  const table = { ...HEALTHY, ...overrides };
  return (command, args) =>
    table[`${command} ${args.join(" ")}`] ?? {
      status: 1,
      stdout: "",
      stderr: `unrecorded: ${command} ${args.join(" ")}`,
    };
}

export const json = (value: unknown): RunResult => ({
  status: 0,
  stdout: JSON.stringify(value),
  stderr: "",
});

export { RULESET };
