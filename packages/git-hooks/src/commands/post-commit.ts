import { define } from "gunshi";
import { repoRoot } from "../git.ts";
import { postCommit } from "../hooks.ts";
import { say } from "../say.ts";

export default define({
  run: async () => say((await postCommit(repoRoot())).lines),
});
