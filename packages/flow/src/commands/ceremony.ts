import { define } from "gunshi";
import { usage } from "../errors.ts";
import { ceremony } from "../features/ceremony/ceremony.ts";
import { run } from "./run.ts";

export default define({
  args: {
    next: { type: "string", description: "Cut this <type>/<slug> branch after the merge" },
    what: {
      type: "positional",
      required: false,
      description: "With --next: what the next branch is for",
    },
    version: {
      type: "boolean",
      description:
        "Version the packages with pending changesets (only when the owner says release)",
    },
    json: { type: "boolean", description: "Print the result as JSON, for programs" },
  },
  run: ({ values }) =>
    run((root) => {
      if (values.next && !values.what)
        throw usage(
          '--next needs what the branch is for: vibes-flow ceremony --next <type>/<slug> "<what>"',
        );
      if (values.what && !values.next) throw usage("a description needs --next <type>/<slug>");
      const r = ceremony(root, {
        version: values.version,
        next: values.next ? { name: values.next, what: String(values.what) } : undefined,
        say: values.json ? undefined : (l) => console.log(l),
      });
      if (values.json) console.log(JSON.stringify(r));
      else
        console.log(`done: ${r.branch} merged as PR #${r.pr}${r.next ? `; now on ${r.next}` : ""}`);
    }),
});
