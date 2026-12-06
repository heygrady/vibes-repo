import { define } from "gunshi";
import {
  findLinks,
  PROJECTS,
  pinLatest,
  pinNamed,
  STANDARD_ROOT,
  withDrift,
} from "../links/index.ts";
import { report, sync } from "./sync.ts";

export default define({
  args: {
    name: {
      type: "positional",
      required: false,
      description: "The linked or pinned package's name (with --latest: none, for every one)",
    },
    latest: {
      type: "boolean",
      description:
        "Re-pin to the host checkout's newest tag: the named package, or every pinned one that is behind",
    },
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
    if (values.latest && values.tag) return usage("--latest and --tag do not go together");
    if (values.latest && !values.name) {
      for (const line of skippedLines(root)) console.log(line);
      const results = pinLatest(root);
      if (typeof results === "string") return refuse(results);
      if (results.length === 0) console.log("every pinned package is at its host's newest tag");
      for (const r of results) report(root, r, values.sync);
      return;
    }
    if (!values.name) return usage("a package name is required (or --latest for every one)");
    let tag = values.tag;
    if (values.latest) {
      for (const line of skippedLines(root, values.name)) console.log(line);
      const latest = findLatest(root, values.name);
      if (!latest) {
        console.log(`${values.name}: already at its host's newest tag (or no checkout here)`);
        return;
      }
      tag = latest;
    }
    // A Python package pins with its set from the same host, at one tag (docs/links.md).
    const results = pinNamed(root, values.name, {
      tag,
      backend: values.backend as "git" | "index" | undefined,
      index: values.index,
      indexUrl: values["index-url"],
    });
    if (typeof results === "string") return refuse(results);
    if (results.every((r) => r.changed.length === 0))
      console.log(`${values.name}: already pinned there`);
    for (const r of results) report(root, r, values.sync);
  },
});

function usage(why: string): void {
  console.error(`repo-doctor: ${why}`);
  process.exitCode = 2;
}

function refuse(why: string): void {
  console.error(`repo-doctor: ${why}`);
  process.exitCode = 1;
}

function drifted(root: string) {
  return withDrift(
    findLinks(root, STANDARD_ROOT, { standingPins: true }),
    PROJECTS,
    STANDARD_ROOT,
    root,
  );
}

/** The newer tag for one pinned package, from the host's local checkout (Python: one its requires-python admits). */
function findLatest(root: string, name: string): string | undefined {
  return drifted(root).find((l) => l.name === name && l.state === "pinned" && l.latest)?.latest;
}

/** The newer tags `--latest` passes over, and why (their requires-python leaves out this repo's Python). */
function skippedLines(root: string, name?: string): string[] {
  return drifted(root).flatMap((l) => (l.skipped && (!name || l.name === name) ? [l.skipped] : []));
}
