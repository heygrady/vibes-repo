import { define } from "gunshi";
import { linkSkills, STANDARD_SKILLS } from "@heygrady/repo-doctor";

export default define({
  args: {
    add: {
      type: "string",
      multiple: true,
      description: "An optional skill to link as well (repeat for more)",
    },
    drop: {
      type: "string",
      multiple: true,
      description: "A skill to stop linking (repeat for more)",
    },
    package: {
      type: "string",
      description: `The skills package (default ${STANDARD_SKILLS})`,
    },
    relay: {
      type: "string",
      multiple: true,
      description: "A worker to add a relay for: helium, terra, sol (repeat for more)",
    },
    "dry-run": { type: "boolean", description: "Say what would change; write nothing" },
  },
  run: ({ values }) => {
    const result = linkSkills(process.cwd(), {
      package: values.package,
      add: values.add,
      drop: values.drop,
      relay: values.relay,
      dryRun: values["dry-run"],
    });
    if (typeof result === "string") {
      console.error(`pkg-doctor: ${result}`);
      process.exitCode = 1;
      return;
    }
    if (result.length === 0) console.log("skills: every link is in place");
    for (const line of result) console.log(line);
  },
});
