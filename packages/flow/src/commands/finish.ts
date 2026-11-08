import { define } from "gunshi";
import { finish } from "../features/finish/finish.ts";
import { run } from "./run.ts";

export default define({
  args: {
    json: { type: "boolean", description: "Print the result as JSON, for programs" },
  },
  run: ({ values }) =>
    run((root) => {
      const r = finish(root, { say: values.json ? undefined : (l) => console.log(l) });
      if (values.json) console.log(JSON.stringify(r));
      else
        console.log("next: you are on a fresh main; open the next branch with `vibes-flow branch`");
    }),
});
