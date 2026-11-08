import { define } from "gunshi";
import { openBranch } from "../features/branch/open.ts";
import { run } from "./run.ts";

export default define({
  args: {
    name: { type: "positional", description: "<type>/<slug>, for example feat/my-feature" },
    what: { type: "positional", description: "What the branch is for, in a few words" },
    json: { type: "boolean", description: "Print the result as JSON, for programs" },
  },
  run: ({ values }) =>
    run((root) => {
      const r = openBranch(root, String(values.name ?? ""), String(values.what ?? ""));
      if (values.json) return console.log(JSON.stringify(r));
      if (r.action === "joined") return console.log(`joined ${r.branch}`);
      console.log(`opened ${r.branch} from origin/main, pushed with -u, BRANCH OPEN written`);
      if (r.carried > 0)
        console.log(`${r.carried} modified tracked file(s) carried over from main`);
    }),
});
