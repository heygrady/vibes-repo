/** The ceremony's steps, in order; `wait` is the last one before the ready-to-merge checkpoint. */
export const STEPS = [
  "announce",
  "clean",
  "pin",
  "gate",
  "version",
  "pr",
  "wait",
  "finish",
  "release",
  "next",
] as const;

/**
 * `checkpoint` (the default) stops after the CI wait; `merge` runs from there (the session that
 * holds the owner's approval); `through` runs every step in one go.
 */
export type CeremonyMode = "checkpoint" | "merge" | "through";

const LABEL: Readonly<Record<string, string>> = { finish: "merge" };

/** The command that takes `step` next. */
function commandFor(step: string, mode: CeremonyMode): string {
  if (mode === "through") return "yarn vibes-flow ceremony --through";
  return STEPS.indexOf(step as (typeof STEPS)[number]) >= STEPS.indexOf("finish")
    ? "yarn vibes-flow ceremony --merge"
    : "yarn vibes-flow ceremony";
}

/**
 * The ceremony as check boxes, printed at every stop: `[x]` done, `[ ]` to do, the next command on
 * the first open step, and the checkpoint line between the CI wait and the merge.
 */
export function progressLines(
  done: readonly string[],
  mode: CeremonyMode = "checkpoint",
): string[] {
  const out: string[] = [];
  let pointed = false;
  for (const step of STEPS) {
    if (step === "finish" && mode !== "through")
      out.push("--- ready to merge (the session that holds the owner's approval runs --merge)");
    const label = LABEL[step] ?? step;
    if (done.includes(step)) out.push(`[x] ${label}`);
    else if (pointed) out.push(`[ ] ${label}`);
    else {
      pointed = true;
      out.push(`[ ] ${label.padEnd(9)} <- next: ${commandFor(step, mode)}`);
    }
  }
  return out;
}
