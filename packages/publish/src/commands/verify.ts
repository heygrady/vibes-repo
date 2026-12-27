import { define } from "gunshi";
import { repoRoot } from "../git.ts";
import { verifyPackages } from "../verify.ts";

export default define({
  args: {
    "skip-types": { type: "boolean", description: "Skip tsc type checks under bundler/nodenext" },
    "skip-bins": { type: "boolean", description: "Skip --help smoke checks on declared bins" },
    json: { type: "boolean", description: "Print the result as JSON, for programs" },
  },
  run: ({ values }) => {
    const result = verifyPackages(repoRoot(), {
      types: !values["skip-types"],
      bins: !values["skip-bins"],
      say: values.json ? undefined : (line) => console.log(line),
    });
    if (values.json) {
      console.log(JSON.stringify(result));
      if (result.failures.length > 0) process.exitCode = 1;
      return;
    }
    if (result.failures.length > 0) {
      console.error(`verify failed (${result.failures.length}):`);
      for (const failure of result.failures) console.error(`- ${failure}`);
      process.exitCode = 1;
    }
  },
});
