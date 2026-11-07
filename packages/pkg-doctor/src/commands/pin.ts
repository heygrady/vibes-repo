import { define } from "gunshi";
import { pin } from "../links/index.ts";
import { report, sync } from "./sync.ts";

export default define({
  args: {
    name: { type: "positional", description: "The linked or pinned package's name" },
    tag: {
      type: "string",
      description: "The <folder>@<version> tag to pin (default: the host's newest)",
    },
    backend: {
      type: "enum",
      choices: ["git", "index"],
      description:
        "Python: git (a git source at the tag, the default) or index (a private index; future)",
    },
    index: { type: "string", description: "index backend: the [[tool.uv.index]] name" },
    "index-url": {
      type: "string",
      description: "index backend: its URL, the first time (the token comes from env)",
    },
    sync,
  },
  run: ({ values }) => {
    const root = process.cwd();
    const result = pin(root, values.name, {
      tag: values.tag,
      backend: values.backend as "git" | "index" | undefined,
      index: values.index,
      indexUrl: values["index-url"],
    });
    if (typeof result === "string") {
      console.error(`pkg-doctor: ${result}`);
      process.exitCode = 1;
      return;
    }
    if (result.changed.length === 0) console.log(`${values.name}: already pinned there`);
    report(root, result, values.sync);
  },
});
