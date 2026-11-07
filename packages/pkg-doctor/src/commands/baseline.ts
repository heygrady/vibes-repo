import { define } from "gunshi";
import { baseline } from "../loose.ts";
import { config, refuseMissing } from "./folders.ts";

export default define({
  args: {
    config,
    init: { type: "boolean", description: "Record today's findings as the legacy debt (once)" },
    force: { type: "boolean", description: "With --init: start over from an existing baseline" },
    ticket: { type: "string", description: "With --init: the onboarding ticket to record" },
  },
  run: ({ values }) => {
    if (refuseMissing(process.cwd(), [], values.config)) return;
    const result = baseline(process.cwd(), values.init ?? false, {
      config: values.config,
      ticket: values.ticket,
      force: values.force,
    });
    if (result.ok) console.log(result.message);
    else {
      console.error(`pkg-doctor: ${result.message}`);
      process.exitCode = 1;
    }
  },
});
