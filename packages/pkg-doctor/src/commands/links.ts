import { define } from "gunshi";
import { findLinks } from "../links/index.ts";

export default define({
  args: {
    json: { type: "boolean", description: "The links as JSON, for programs" },
  },
  run: ({ values }) => {
    const links = findLinks(process.cwd());
    if (values.json) {
      console.log(JSON.stringify(links, null, 2));
      return;
    }
    if (links.length === 0) {
      console.log("no links to other repos");
      return;
    }
    for (const l of links) {
      const at = l.tag ? `${l.target} @ ${l.tag}` : l.target;
      console.log(`${l.language}  ${l.state.padEnd(6)}  ${l.name}  ${at}  (${l.manifest})`);
    }
  },
});
