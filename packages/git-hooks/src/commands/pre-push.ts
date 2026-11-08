import { readFileSync } from "node:fs";
import { define } from "gunshi";
import { loadConfig } from "../config.ts";
import { repoRoot } from "../git.ts";
import { prePush } from "../pre-push.ts";
import { say } from "../say.ts";

export default define({
  // git passes the remote's name and URL; the guard reads the refs on stdin instead.
  args: {
    remote: { type: "positional", multiple: true, description: "remote name and URL (from git)" },
  },
  run: () => {
    const { lines, exitCode } = prePush(
      readFileSync(0, "utf8"),
      loadConfig(repoRoot()).protectedBranches,
    );
    say(lines);
    process.exitCode = exitCode;
  },
});
