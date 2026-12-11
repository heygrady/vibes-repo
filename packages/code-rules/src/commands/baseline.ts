import { define } from "gunshi";
import { adoptBaseline, initBaseline, tightenBaseline } from "../loose.ts";
import { config, refuseMissingRoot, root } from "./args.ts";

export default define({
  args: {
    root,
    config,
    init: { type: "boolean", description: "Record today's findings as the legacy debt (once)" },
    force: { type: "boolean", description: "With --init: start over from an existing baseline" },
    ticket: { type: "string", description: "With --init: the onboarding ticket to record" },
    adopt: {
      type: "string",
      description: "Record a new pattern rule's findings as debt (once, when the rule lands)",
    },
  },
  run: ({ values }) => {
    const dir = values.root ?? process.cwd();
    if (refuseMissingRoot(dir, values.config)) return;
    const options = { config: values.config, ticket: values.ticket, force: values.force };
    const result =
      values.adopt !== undefined
        ? adoptBaseline(dir, values.adopt, options)
        : values.init
          ? initBaseline(dir, options)
          : tightenBaseline(dir, options);
    if (result.ok) console.log(result.message);
    else {
      console.error(`code-rules: ${result.message}`);
      process.exitCode = 1;
    }
  },
});
