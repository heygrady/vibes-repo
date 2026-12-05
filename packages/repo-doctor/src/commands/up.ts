import { spawnSync } from "node:child_process";
import { define } from "gunshi";
import { externalDeps } from "../deps/external.ts";

export default define({
  args: {
    scope: {
      type: "positional",
      required: false,
      description: "The scope to bump, with or without the glob (default @heygrady)",
    },
    list: { type: "boolean", description: "Print the names it would pass to yarn up; run nothing" },
  },
  run: ({ values }) => {
    const scope = (values.scope ?? "@heygrady").replace(/\/\*$/, "");
    if (!scope.startsWith("@")) {
      console.error("repo-doctor: the scope starts with @, e.g. @heygrady");
      process.exitCode = 2;
      return;
    }
    const names = externalDeps(process.cwd(), scope);
    if (values.list) {
      for (const name of names) console.log(name);
      return;
    }
    if (names.length === 0) {
      console.log(`no ${scope}/* dependency comes from a registry here; nothing to bump`);
      return;
    }
    // Never a bare `yarn up` (it would move everything): names only, so the repo's own workspaces stay.
    const done = spawnSync("yarn", ["up", ...names], { stdio: "inherit" });
    if (done.status !== 0) process.exitCode = done.status ?? 1;
  },
});
