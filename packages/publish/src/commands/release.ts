import { define } from "gunshi";
import { repoRoot } from "../git.ts";
import { release } from "../release.ts";

export default define({
  args: {
    push: {
      type: "boolean",
      negatable: true,
      description:
        "Run (or skip) the github stage's push; default vibes.json publish.push, true with an upstream",
    },
  },
  run: ({ values }) => {
    release(repoRoot(), { push: values.push, say: (line) => console.log(line), stream: true });
  },
});
