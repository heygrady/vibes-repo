import { define } from "gunshi";
import { unhold } from "../features/ceremony/hold.ts";
import { run } from "./run.ts";

export default define({
  args: { snag: { type: "positional", description: "The snag text of the open hold" } },
  run: ({ values }) =>
    run((root) => {
      if (!values.snag)
        throw new AggregateError([new Error('name the snag: vibes-flow unhold "<snag>"')]);
      console.log(unhold(root, String(values.snag)));
    }),
});
