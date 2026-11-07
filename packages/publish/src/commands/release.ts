import { define } from "gunshi";
import { repoRoot } from "../git.ts";
import { release, releaseOptions } from "../release.ts";

export default define({
  args: {
    push: {
      type: "boolean",
      negatable: true,
      description: "Push the branch and tags; default vibes.json publish.push (the repo's backup)",
    },
  },
  run: ({ values }) => {
    const root = repoRoot();
    const lines = release(root, releaseOptions(root, values.push));
    if (lines.length > 0) console.log(lines.join("\n"));
  },
});
