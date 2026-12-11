import { define } from "gunshi";
import { openBranch } from "../features/branch/open.ts";
import { flowRemote } from "../git.ts";
import { run } from "./run.ts";

export default define({
  args: {
    name: { type: "positional", description: "<type>/<slug>, for example feat/my-feature" },
    what: { type: "positional", description: "What the branch is for, in a few words" },
    json: { type: "boolean", description: "Print the result as JSON, for programs" },
    force: {
      type: "boolean",
      description: "Open a second hot branch even though another is open and not landed",
    },
  },
  run: ({ values }) =>
    run((root) => {
      const r = openBranch(root, String(values.name ?? ""), String(values.what ?? ""), new Date(), {
        force: values.force === true,
      });
      if (values.json) return console.log(JSON.stringify(r));
      if (r.action === "joined") return console.log(`joined ${r.branch}`);
      const remote = flowRemote(root);
      console.log(
        remote
          ? `opened ${r.branch} from ${remote}/main, pushed with -u, BRANCH OPEN written`
          : `opened ${r.branch} from main (local-only: no remote, nothing pushed), BRANCH OPEN written`,
      );
      if (r.carried > 0)
        console.log(`${r.carried} modified tracked file(s) carried over from main`);
    }),
});
