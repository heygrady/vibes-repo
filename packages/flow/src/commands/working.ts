import { define } from "gunshi";
import { usage } from "../errors.ts";
import { declareWorking, doneWorking, parseDuration } from "../features/working/working.ts";
import { run } from "./run.ts";

export default define({
  args: {
    package: {
      type: "positional",
      description: "The package: a workspace folder (packages/x) or skills/<name>",
    },
    note: { type: "positional", description: "Who and why, in a line (name the ticket)" },
    for: { type: "string", description: "How long: 30m, 2h, 1d (a rerun renews it)" },
    done: { type: "boolean", description: "End the declaration" },
  },
  run: ({ values }) =>
    run((root) => {
      const pkg = String(values.package ?? "");
      if (!pkg) throw usage('name the package: vibes-flow working <package> --for 2h "<why>"');
      if (values.done) {
        if (values.for || values.note) throw usage("--done takes the package alone");
        return console.log(doneWorking(root, pkg));
      }
      const minutes = parseDuration(String(values.for ?? ""));
      if (minutes === undefined) throw usage("say how long: --for 30m, 2h or 1d");
      console.log(declareWorking(root, pkg, minutes, String(values.note ?? "")));
    }),
});
