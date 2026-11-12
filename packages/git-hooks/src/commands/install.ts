import { define } from "gunshi";
import { repoRoot } from "../git.ts";
import { applyBackup, install, type Runner, runnerCommand } from "../install.ts";
import { say } from "../say.ts";

export default define({
  args: {
    runner: {
      type: "enum",
      choices: ["yarn", "node"] satisfies Runner[],
      default: "yarn",
      description: "How the hooks call vibes-hooks: yarn, or node by path (a repo without Yarn)",
    },
  },
  run: ({ values }) => {
    const root = repoRoot();
    say([...install(root, runnerCommand(values.runner as Runner)), ...applyBackup(root)]);
  },
});
