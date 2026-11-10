/**
 * The ceremony's steps, in order. After `pr` it takes one of two paths: `arm` (GitHub auto-merge,
 * the default) or `wait` (the local CI wait, then the ready-to-merge checkpoint).
 */
export const STEPS = [
  "announce",
  "clean",
  "pin",
  "gate",
  "version",
  "pr",
  "arm",
  "wait",
  "finish",
  "release",
  "next",
] as const;

/**
 * `checkpoint` (the default) stops after arming auto-merge, or on the fallback after the CI wait;
 * `merge` runs the fallback's merge (the session that holds the owner's approval); `through` runs
 * every step in one go and merges itself, with no auto-merge.
 */
export type CeremonyMode = "checkpoint" | "merge" | "through";

/** `auto`: GitHub merges on green. `manual`: the CI wait and the `--merge` checkpoint. */
export type MergePath = "auto" | "manual";

/** The path a ceremony is on: manual once it waited or fell back, or under `--through`. */
export function mergePath(
  done: readonly string[],
  mode: CeremonyMode = "checkpoint",
  merge?: MergePath,
): MergePath {
  if (mode === "through") return "manual";
  return merge ?? (done.includes("wait") ? "manual" : "auto");
}

const LABEL: Readonly<Record<string, string>> = { finish: "merge" };

const after = (step: string, than: string): boolean =>
  STEPS.indexOf(step as (typeof STEPS)[number]) >= STEPS.indexOf(than as (typeof STEPS)[number]);

/** The command (or the event) that takes `step` next. */
function commandFor(step: string, mode: CeremonyMode, path: MergePath): string {
  if (mode === "through") return "yarn vibes-flow ceremony --through";
  if (!after(step, "finish")) return "yarn vibes-flow ceremony";
  return path === "auto"
    ? "GitHub merges on green; then yarn vibes-flow finish"
    : "yarn vibes-flow ceremony --merge";
}

/**
 * The ceremony as check boxes, printed at every stop: `[x]` done, `[ ]` to do, the next command on
 * the first open step, and a line where the merge changes hands: GitHub's auto-merge, or the
 * ready-to-merge checkpoint after the CI wait (with `why` auto-merge was not armed).
 */
export function progressLines(
  done: readonly string[],
  mode: CeremonyMode = "checkpoint",
  merge?: MergePath,
  why?: string,
): string[] {
  const path = mergePath(done, mode, merge);
  const out: string[] = [];
  let pointed = false;
  for (const step of STEPS) {
    if (step === (path === "auto" ? "wait" : "arm")) {
      if (step === "arm" && why) out.push(`--- auto-merge not armed: ${why}`);
      continue;
    }
    if (step === "finish" && mode !== "through")
      out.push(
        path === "auto"
          ? "--- GitHub merges on green (auto-merge); nobody merges by hand"
          : "--- ready to merge (the session that holds the owner's approval runs --merge)",
      );
    const label = LABEL[step] ?? step;
    if (done.includes(step)) out.push(`[x] ${label}`);
    else if (pointed) out.push(`[ ] ${label}`);
    else {
      pointed = true;
      out.push(`[ ] ${label.padEnd(9)} <- next: ${commandFor(step, mode, path)}`);
    }
  }
  return out;
}
