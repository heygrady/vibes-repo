import { define } from "gunshi";
import { repoRoot } from "../git.ts";
import { install } from "../install.ts";
import { say } from "../say.ts";

export default define({
  run: () => say(install(repoRoot())),
});
