import { define } from "gunshi";
import { usage } from "../errors.ts";
import { closeBranch } from "../features/ceremony/hold.ts";
import { run } from "./run.ts";

export default define({
  args: {
    action: { type: "positional", description: "close" },
    branch: { type: "positional", description: "The branch whose BRANCH OPEN to close" },
  },
  run: ({ values }) =>
    run((root) => {
      if (values.action !== "close" || !values.branch)
        throw usage("usage: vibes-flow log close <branch>");
      console.log(closeBranch(root, String(values.branch)));
    }),
});
