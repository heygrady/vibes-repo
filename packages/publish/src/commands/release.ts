import { define } from "gunshi";
import { repoRoot } from "../git.ts";
import { release } from "../release.ts";

export default define({
  args: {
    push: { type: "boolean", description: "Push the branch and tags (only where the repo pushes)" },
  },
  run: ({ values }) => {
    const lines = release(repoRoot(), { push: values.push });
    if (lines.length > 0) console.log(lines.join("\n"));
  },
});
