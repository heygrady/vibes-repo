import { homedir } from "node:os";
import { define } from "gunshi";
import { runRegistry } from "../registry/index.ts";

/**
 * `repo-doctor registry [--apply]`: the machine's registry config in both clients from one
 * policy. It writes the person's home directory, so it only looks unless `--apply` is given.
 */
export default define({
  args: {
    apply: {
      type: "boolean",
      description: "Write ~/.yarnrc.yml and ~/.npmrc (default: list what would change)",
    },
  },
  run: ({ values }) => {
    console.log(runRegistry(homedir(), values.apply === true).lines.join("\n"));
  },
});
