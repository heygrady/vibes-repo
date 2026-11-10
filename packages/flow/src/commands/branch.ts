import { define } from "gunshi";
import { armedRecord } from "../features/ceremony/auto-merge.ts";
import { ceremony } from "../features/ceremony/ceremony.ts";
import { branchNameProblem } from "../features/branch/name.ts";
import { openBranch } from "../features/branch/open.ts";
import { readPr } from "../features/finish/pr.ts";
import { run } from "./run.ts";

export default define({
  args: {
    name: { type: "positional", description: "<type>/<slug>, for example feat/my-feature" },
    what: { type: "positional", description: "What the branch is for, in a few words" },
    json: { type: "boolean", description: "Print the result as JSON, for programs" },
  },
  run: ({ values }) =>
    run((root) => {
      // An armed ceremony that GitHub has merged is carried on first (pull, clean up, release),
      // so the new branch starts from the merged main with the done line, as after --merge.
      const name = String(values.name ?? "");
      const armed = armedRecord(root);
      if (
        armed &&
        !branchNameProblem(name) &&
        String(values.what ?? "").trim() &&
        readPr(root, armed.branch).state === "merged"
      ) {
        const r = ceremony(root, { say: values.json ? undefined : (l) => console.error(l) });
        if (!values.json) console.error(`ceremony: ${r.branch} landed as PR #${r.pr}`);
      }
      const r = openBranch(root, name, String(values.what ?? ""));
      if (values.json) return console.log(JSON.stringify(r));
      if (r.action === "joined") return console.log(`joined ${r.branch}`);
      console.log(`opened ${r.branch} from origin/main, pushed with -u, BRANCH OPEN written`);
      if (r.carried > 0)
        console.log(`${r.carried} modified tracked file(s) carried over from main`);
    }),
});
