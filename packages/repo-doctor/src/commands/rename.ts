import { define } from "gunshi";
import { renameForPublish } from "../links/rename.ts";
import { report, sync } from "./sync.ts";

export default define({
  args: {
    folder: { type: "positional", description: "The TS workspace folder (packages/corpus-units)" },
    to: {
      type: "string",
      description: "The new name (default: @<owner>/<repo>-<folder>, the registry's namespace)",
    },
    sync,
  },
  run: ({ values }) => {
    const root = process.cwd();
    const result = renameForPublish(root, values.folder, values.to);
    if (typeof result === "string") {
      console.error(`repo-doctor: ${result}`);
      process.exitCode = 1;
      return;
    }
    console.log(`${result.from} -> ${result.to}`);
    for (const todo of result.todo) console.log(`todo: ${todo}`);
    report(
      root,
      { language: "ts", name: result.to, changed: result.changed, sync: result.sync },
      values.sync,
    );
  },
});
