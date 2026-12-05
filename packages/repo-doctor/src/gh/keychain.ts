import { secretRefs } from "./context.ts";
import type { Context } from "./context.ts";
import type { Runner } from "./runner.ts";
import { storeNames } from "./secrets.ts";

/** The Keychain service the owner files CI secrets under (one per machine, login keychain). */
export const SERVICE = "vibes-ci";

export interface SecretsOutcome {
  /** Lines for stdout. Names and commands only; never a value. */
  readonly lines: string[];
  /** 0 ok, 1 when a needed name is missing from the Keychain or a `gh secret set` failed. */
  readonly code: 0 | 1;
}

/**
 * Secrets set from a file with `gh secret set NAME -R repo < file`, by design not in the Keychain
 * (a multi-line PEM does not survive a Keychain round trip). The Keychain bin leaves them alone.
 */
export const FILE_SECRETS: readonly string[] = ["RELEASE_APP_KEY"];

/** The names the repo needs: every `secrets.NAME` in its workflows (not GITHUB_TOKEN). */
export function neededSecrets(ctx: Context): string[] {
  return secretRefs([...ctx.workflows.values()].join("\n"));
}

/** In the Keychain? Exit status only: `-w` is never passed for a dry run, so no value is read. */
function inKeychain(run: Runner, name: string): boolean {
  return run("security", ["find-generic-password", "-s", SERVICE, "-a", name]).status === 0;
}

/**
 * The Keychain secrets bin. Dry run lists, per needed name, whether the Keychain and the repo
 * have it, with the exact `security add-generic-password` command for a missing one. With
 * `apply`, each name in the Keychain is read (`-w`) and piped to `gh secret set` on stdin: the
 * value lives in this function's local only, never in argv, output or a file. A name missing
 * from the Keychain is a refusal for that name, reported and exit 1 at the end.
 */
export function runSecrets(run: Runner, ctx: Context, apply: boolean): SecretsOutcome {
  const names = neededSecrets(ctx);
  const lines = [`${ctx.repo}: ${apply ? "apply" : "dry run"} (Keychain service ${SERVICE})`];
  // A private git source needs a clone token that reaches its repo; name every one it must reach.
  if (ctx.gitHosts.length > 0)
    lines.push(
      `  git sources pin ${ctx.gitHosts.join(", ")}: the token CI clones them with needs Contents: read on every one (else uv sync gets 403)`,
    );
  if (names.length === 0) return { lines: [...lines, "  no workflow reads a secret"], code: 0 };
  const have = storeNames(run, ctx.repo, "actions");
  let code: 0 | 1 = 0;
  for (const name of names) {
    if (FILE_SECRETS.includes(name)) {
      const repoHas = have === undefined ? "unknown" : have.includes(name) ? "yes" : "no";
      lines.push(
        `  ${name}: set from a file, not the Keychain; repo has it: ${repoHas}`,
        ...(repoHas === "no" ? [`    gh secret set ${name} -R ${ctx.repo} < <key.pem>`] : []),
      );
      continue;
    }
    const keychain = inKeychain(run, name);
    const repoHas = have === undefined ? "unknown" : have.includes(name) ? "yes" : "no";
    if (!keychain) {
      code = 1;
      lines.push(
        `  ${name}: not in the Keychain${apply ? " (refused)" : ""}; repo has it: ${repoHas}`,
        `    security add-generic-password -U -s ${SERVICE} -a ${name} -w`,
      );
      continue;
    }
    if (!apply) {
      lines.push(`  ${name}: in the Keychain; repo has it: ${repoHas}`);
      continue;
    }
    const read = run("security", ["find-generic-password", "-s", SERVICE, "-a", name, "-w"]);
    if (read.status !== 0) {
      code = 1;
      lines.push(`  ${name}: the Keychain would not give it up (refused)`);
      continue;
    }
    const set = run("gh", ["secret", "set", name, "-R", ctx.repo], read.stdout.replace(/\n$/, ""));
    if (set.status !== 0) code = 1;
    lines.push(`  ${name}: ${set.status === 0 ? "set" : "gh secret set failed"}`);
  }
  if (!apply)
    lines.push(
      code === 0
        ? "  all needed names are in the Keychain; run again with --apply to set them"
        : "  add the missing names, then run again (--apply sets the rest)",
    );
  return { lines, code };
}
