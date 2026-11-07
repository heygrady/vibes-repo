import { define } from "gunshi";
import { repoRoot } from "../git.ts";
import { describePlans, planVersions } from "../version.ts";

export default define({
  run: () => console.log(describePlans(planVersions(repoRoot()))),
});
