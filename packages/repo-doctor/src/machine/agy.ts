/**
 * agy's old conversations, through its own `agy conversations clean`. agy 1.6.1 leaves the
 * transcript copies it kept in `brain/<id>/.system_generated` (antigravity-cli issue 1984), so
 * those go too, once agy has dropped the conversation; files an agent made there stay.
 */
import { join } from "node:path";
import { cutoffOf, KEEP_DAYS, type Machine } from "./system.ts";

const OLDER = ["conversations", "clean", "--older-than", `${KEEP_DAYS}d`];
const ID = /\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/;

export interface PruneResult {
  /** One line per thing worth saying, ready to print. */
  readonly lines: string[];
  readonly failed: boolean;
}

export const agyHome = (m: Machine): string => join(m.home, ".gemini", "antigravity-cli");

/** The conversations agy itself would clean, subagents included, and its summary line. */
export function oldConversations(m: Machine): { ids: string[]; said: string } | undefined {
  const got = m.run("agy", [...OLDER, "--dry-run"]);
  if (got.status !== 0) return undefined;
  const lines = got.out.split("\n");
  return {
    ids: lines.flatMap((line) => ID.exec(line)?.[0] ?? []),
    said: lines[0]?.replace(/:$/, "") ?? "",
  };
}

export function pruneAgy(m: Machine, apply: boolean): PruneResult {
  const old = oldConversations(m);
  if (!old) return { lines: ["agy: skipped, not installed or not answering"], failed: false };
  if (old.ids.length === 0) return { lines: ["agy: nothing older than 7 days"], failed: false };
  if (!apply) return { lines: [`agy: would clean. ${old.said}`], failed: false };
  const got = m.run("agy", [...OLDER, "-y"]);
  if (got.status !== 0)
    return { lines: [`agy: clean failed: ${(got.err || got.out).trim()}`], failed: true };
  const gone = old.ids.filter((id) => !m.exists(join(agyHome(m), "conversations", `${id}.db`)));
  const { bytes, kept } = tidyBrain(m, gone);
  const lines = [
    `agy: deleted ${gone.length} of ${old.ids.length} conversations, and ` +
      `${(bytes / 2 ** 20).toFixed(0)} MiB of transcript copies agy left`,
  ];
  if (kept > 0) lines.push(`agy: ${kept} brain folder(s) kept, they hold files an agent made`);
  return { lines, failed: false };
}

function tidyBrain(m: Machine, ids: readonly string[]): { bytes: number; kept: number } {
  let [bytes, kept] = [0, 0];
  for (const id of ids) {
    const brain = join(agyHome(m), "brain", id);
    const copies = join(brain, ".system_generated");
    if (!m.exists(brain)) continue;
    if (m.exists(copies)) {
      bytes += m.tree(copies, cutoffOf(m)).bytes;
      m.remove(copies);
    }
    if (m.tree(brain, cutoffOf(m)).files === 0) m.remove(brain);
    else kept += 1;
  }
  return { bytes, kept };
}
