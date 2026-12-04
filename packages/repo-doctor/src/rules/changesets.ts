import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../finding.ts";

const DIR = ".changeset";
/** What the old post-commit hook wrote in every kept changeset (`@heygrady/publish`). */
const KEPT = /^Commits to \S+ since .+, kept by vibes-publish:/m;

const warn = (key: string, message: string): Finding => ({
  rule: "changesets",
  severity: "warning",
  path: ".",
  key,
  message,
  fixable: false,
});

function mdFiles(root: string, dir: string): string[] {
  if (!existsSync(join(root, dir))) return [];
  return readdirSync(join(root, dir))
    .filter((f) => f.endsWith(".md") && !f.startsWith(".") && !/^readme\.md$/i.test(f))
    .toSorted()
    .map((f) => `${dir}/${f}`);
}

/**
 * `changesets`: what is left of the changesets layout once versions come from git history alone
 * (vibes-repo ADR 0003, `@heygrady/publish`): the old opt-in `.changeset/config.json` (the opt-in
 * is `vibes.json` `publish.strategy`), the `.changeset/python/` folder (one flat folder now), kept
 * changesets the old post-commit hook committed, and a commit-msg hook that is not the shared
 * Conventional Commits check (`vibes-hooks.json` `commitMsg: true`, the default).
 */
export function checkChangesets(root: string): Finding[] {
  const out: Finding[] = [];
  if (existsSync(join(root, DIR, "config.json")))
    out.push(
      warn(
        "config",
        `${DIR}/config.json is the changesets CLI's config, no longer the opt-in: vibes.json publish.strategy (tags or registry) is; delete it (fixed, linked, ignore and pre mode were never honoured).`,
      ),
    );
  const python = mdFiles(root, `${DIR}/python`);
  if (existsSync(join(root, DIR, "python")))
    out.push(
      warn(
        "python",
        `${DIR}/python/ is the old layout: move hand-written override files up into ${DIR}/ (one flat folder for every language), delete kept ones, then the folder${python.length > 0 ? ` (${python.join(", ")})` : ""}.`,
      ),
    );
  const kept = [...mdFiles(root, DIR), ...python].filter((p) =>
    KEPT.test(readFileSync(join(root, p), "utf8")),
  );
  if (kept.length > 0)
    out.push(
      warn(
        "kept",
        `kept changesets from the old post-commit hook (${kept.join(", ")}): versions come from git history now, delete them.`,
      ),
    );
  const hooks = join(root, "vibes-hooks.json");
  if (existsSync(hooks)) {
    let choice: unknown;
    try {
      choice = (JSON.parse(readFileSync(hooks, "utf8")) as { commitMsg?: unknown }).commitMsg;
    } catch {
      choice = undefined;
    }
    if (choice !== undefined && choice !== true)
      out.push(
        warn(
          "commit-msg",
          `vibes-hooks.json commitMsg is ${JSON.stringify(choice)}: set "commitMsg": true, the shared Conventional Commits check vibes-publish versions with (drop commitlint).`,
        ),
      );
  }
  return out;
}
