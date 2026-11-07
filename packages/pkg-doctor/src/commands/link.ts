import { define } from "gunshi";
import { link } from "../links/index.ts";
import { report, sync } from "./sync.ts";

export default define({
  args: {
    path: {
      type: "positional",
      description: "The package folder in the other repo (a package.json or pyproject.toml)",
    },
    sync,
  },
  run: ({ values }) => {
    const root = process.cwd();
    const result = link(root, values.path);
    if (typeof result === "string") {
      console.error(`pkg-doctor: ${result}`);
      process.exitCode = 1;
      return;
    }
    report(root, result, values.sync);
  },
});
