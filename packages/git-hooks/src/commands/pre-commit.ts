import { define } from "gunshi";
import { loadConfig } from "../config.ts";
import { repoRoot } from "../git.ts";
import { preCommit } from "../hooks.ts";
import { say } from "../say.ts";

export default define({
  run: async () => {
    const root = repoRoot();
    const { lines, exitCode } = await preCommit(root, loadConfig(root));
    say(lines);
    process.exitCode = exitCode;
  },
});
