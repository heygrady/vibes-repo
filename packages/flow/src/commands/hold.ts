import { define } from "gunshi";
import { hold } from "../features/ceremony/hold.ts";
import { run } from "./run.ts";

export default define({
  args: { snag: { type: "positional", description: "The known snag, in a line" } },
  run: ({ values }) =>
    run((root) => {
      if (!values.snag)
        throw new AggregateError([new Error('name the snag: vibes-flow hold "<snag>"')]);
      console.log(hold(root, String(values.snag)));
    }),
});
