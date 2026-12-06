import { define } from "gunshi";
import {
  findHops,
  findLinks,
  PROJECTS,
  partialLinks,
  STANDARD_PACKAGES,
  STANDARD_ROOT,
  withDrift,
} from "../links/index.ts";
import { skillsStatus } from "../skills/link.ts";

export default define({
  args: {
    json: { type: "boolean", description: "The links as JSON, for programs" },
  },
  run: ({ values }) => {
    // The standard's own tools are listed only when a pinned one is behind its checkout.
    const links = withDrift(
      findLinks(process.cwd(), STANDARD_ROOT, { standingPins: true }),
      PROJECTS,
      STANDARD_ROOT,
      process.cwd(),
    ).filter((l) => l.latest || !STANDARD_PACKAGES.includes(l.name));
    // A TS link without its same-checkout workspace deps: `yarn` fails, so it is said either way.
    const partial = partialLinks(process.cwd());
    // Links in a linked checkout: a dependency this repo never names.
    const hops = findHops(process.cwd(), STANDARD_ROOT);
    if (values.json) {
      console.log(JSON.stringify(links, null, 2));
      return;
    }
    const skills = skillsStatus(process.cwd());
    if (skills) console.log(skills);
    for (const p of partial)
      console.log(
        `warn: ${p.name} is linked without its workspace deps from the same checkout (${p.missing.join(", ")}): repo-doctor link ${p.dir}`,
      );
    if (links.length === 0 && hops.length === 0) {
      console.log("no links to other repos");
      return;
    }
    for (const l of links) {
      const at = l.tag ? `${l.target} @ ${l.tag}` : l.target;
      const behind = l.latest ? `  behind: ${l.latest} (repo-doctor pin --latest)` : "";
      const skipped = l.skipped ? `\n    ${l.skipped}` : "";
      console.log(
        `${l.language}  ${l.state.padEnd(6)}  ${l.name}  ${at}  (${l.manifest})${behind}${skipped}`,
      );
    }
    for (const h of hops)
      console.log(
        `${h.language}  hop     ${h.name}  ${h.target}  (via ${h.via.join(" > ")}; ${h.manifest} in ${h.repo})`,
      );
  },
});
