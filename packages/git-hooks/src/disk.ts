import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { floorNote, sizeNote } from "@heygrady/repo-doctor";
import { gitPath } from "./git.ts";

/**
 * What a commit says about the disk: a line when the project was over its size at the last nightly
 * measurement, once a day, and a line whenever the machine is under its free-space floor. Both are
 * facts read in a millisecond; nothing is measured here, nothing blocks, and a CI runner is quiet.
 */
export function diskLines(
  root: string,
  notes = { size: sizeNote, floor: floorNote },
  today = new Date().toISOString().slice(0, 10),
): string[] {
  if (process.env.CI) return [];
  try {
    const lines: string[] = [];
    const floor = notes.floor(root);
    if (floor) lines.push(floor);
    const size = notes.size(root);
    const told = gitPath(root, "vibes-hooks/disk-told");
    if (size && !(existsSync(told) && readFileSync(told, "utf8") === today)) {
      writeFileSync(told, today);
      lines.push(size);
    }
    return lines;
  } catch {
    return []; // never in the way of a commit
  }
}
