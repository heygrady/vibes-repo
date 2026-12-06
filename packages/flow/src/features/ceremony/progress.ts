import { LAND_STEPS, landLabel } from "../land/steps.ts";

/**
 * The ceremony's steps outside GitHub mode, in order: it versions on the branch, waits for CI,
 * and stops at the ready-to-merge checkpoint before `finish` (the merge).
 */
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
 * The ceremony's steps in GitHub mode: it versions on the branch (no tags: CI tags on `main`), the
 * `pr` step commits the done line and pushes once, and after it one `land` step, which is
 * `vibes-flow land`'s own steps (`LAND_STEPS`), then `next`.
 */
export const GITHUB_STEPS = [
  "announce",
  "clean",
  "pin",
  "gate",
  "version",
  "pr",
  "land",
  "next",
] as const;

/**
 * Outside GitHub mode: `through` (the default) runs every step in one go; `checkpoint` (opt-in:
 * `--checkpoint` or `publish.checkpoint`) stops after the CI wait; `merge` goes on from there. In
 * GitHub mode the ceremony lands the PR itself and the mode is not read.
 */
export type CeremonyMode = "checkpoint" | "merge" | "through";

const LABEL: Readonly<Record<string, string>> = { finish: "merge" };

const after = (step: string, than: string): boolean =>
  STEPS.indexOf(step as (typeof STEPS)[number]) >= STEPS.indexOf(than as (typeof STEPS)[number]);

/** The command that takes `step` next, outside GitHub mode. */
function commandFor(step: string, mode: CeremonyMode): string {
  return mode === "checkpoint" && after(step, "finish")
    ? "yarn vibes-flow ceremony --merge"
    : "yarn vibes-flow ceremony";
}

/** A check box (its label, done or not, the command that takes it) or a divider line. */
type Entry =
  | { readonly label: string; readonly done: boolean; readonly command: string }
  | { readonly divider: string };

/** `[x]` done, `[ ]` to do, and the command beside the first open box. */
function render(entries: readonly Entry[]): string[] {
  let pointed = false;
  return entries.map((e) => {
    if ("divider" in e) return e.divider;
    if (e.done) return `[x] ${e.label}`;
    if (pointed) return `[ ] ${e.label}`;
    pointed = true;
    return `[ ] ${e.label.padEnd(9)} <- next: ${e.command}`;
  });
}

/**
 * The ceremony as check boxes, printed at every stop. Outside GitHub mode a line marks the
 * ready-to-merge checkpoint. In GitHub mode the `land` step shows as the landing's own steps,
 * each done from `landDone` (the landing's record) until the whole landing is.
 */
export function progressLines(
  done: readonly string[],
  mode: CeremonyMode = "through",
  github = false,
  landDone: readonly string[] = [],
): string[] {
  if (!github)
    return render(
      STEPS.flatMap((step): Entry[] => {
        const box = {
          label: LABEL[step] ?? step,
          done: done.includes(step),
          command: commandFor(step, mode),
        };
        return step === "finish" && mode === "checkpoint"
          ? [
              {
                divider:
                  "--- ready to merge (this repo asks for a checkpoint: publish.checkpoint; --merge goes on)",
              },
              box,
            ]
          : [box];
      }),
    );
  const command = "yarn vibes-flow ceremony";
  const landed = done.includes("land") ? [...LAND_STEPS] : landDone;
  return render(
    GITHUB_STEPS.flatMap((step): Entry[] =>
      step === "land"
        ? [
            {
              divider:
                "--- lands on green: merge, then CI tags and publishes what the PR versioned",
            },
            ...LAND_STEPS.map((s) => ({ label: landLabel(s), done: landed.includes(s), command })),
          ]
        : [{ label: step, done: done.includes(step), command }],
    ),
  );
}
