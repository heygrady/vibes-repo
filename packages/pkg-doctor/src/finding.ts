import type { Finding as LayerFinding } from "@heygrady/repo-doctor";
import type { RuleId } from "./layers.ts";

/** One way a workspace is off policy: repo-doctor's shape, over both layers' rule ids. */
export type Finding = LayerFinding<RuleId>;
