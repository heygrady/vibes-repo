import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { define } from "gunshi";
import { commitMsg } from "../commit-msg.ts";
import { loadConfig } from "../config.ts";
import { repoRoot } from "../git.ts";
import { say } from "../say.ts";

export default define({
  args: {
    file: { type: "positional", description: "The message file git passes (.git/COMMIT_EDITMSG)" },
  },
  run: ({ values }) => {
    const root = repoRoot();
    const { commitMsg: choice } = loadConfig(root);
    if (choice === false) return;
    if (typeof choice === "object" && "command" in choice) {
      // The repo's own linter (commitlint), given the message file last.
      const done = spawnSync("sh", ["-c", `${choice.command} "$1"`, "commit-msg", values.file], {
        cwd: root,
        stdio: "inherit",
      });
      process.exitCode = done.status ?? 1;
      return;
    }
    const { lines, exitCode } = commitMsg(readFileSync(values.file, "utf8"), root);
    say(lines);
    process.exitCode = exitCode;
  },
});
