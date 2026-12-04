import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";

/** The ticket folders the board shows; closed tickets are history. */
export const BOARD_STATES = ["open", "parked"] as const;
export type BoardState = (typeof BOARD_STATES)[number];

export interface BoardTicket {
  readonly id: string;
  readonly state: BoardState;
  readonly title: string;
  readonly track: string;
  /** Optional front matter some repos add: who is on it, a GitHub issue, a vision folder. */
  readonly owner: string;
  readonly issue: string;
  readonly source: string;
  /** The last `Owner to decide: ...` log line (board-upkeep), without the prefix. */
  readonly ownerToDecide?: string;
}

/** The `key: value` lines between the leading `---` fences; values unquoted. */
export function frontMatter(text: string): Record<string, string> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const out: Record<string, string> = {};
  if (!match) return out;
  for (const line of match[1]!.split(/\r?\n/)) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (kv) out[kv[1]!] = kv[2]!.trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

export function parseTicket(id: string, state: BoardState, text: string): BoardTicket {
  const fm = frontMatter(text);
  const decide = [...text.matchAll(/^-\s+(?:\d{4}-\d{2}-\d{2}:\s+)?Owner to decide:\s*(.+)$/gm)].at(
    -1,
  );
  return {
    id,
    state,
    title: fm.title ?? id,
    track: fm.track ?? "",
    owner: fm.owner ?? "",
    issue: fm.issue ?? "",
    source: fm.source ?? "",
    ...(decide ? { ownerToDecide: decide[1]!.trim() } : {}),
  };
}

/** Every open and parked ticket under `<devnotes>/tickets/`, sorted by id. */
export function readBoardTickets(devnotes: string): BoardTicket[] {
  const out: BoardTicket[] = [];
  for (const state of BOARD_STATES) {
    let names: string[];
    try {
      names = readdirSync(join(devnotes, "tickets", state));
    } catch {
      continue;
    }
    for (const name of names.filter((n) => n.endsWith(".md")).sort())
      out.push(
        parseTicket(
          basename(name, ".md"),
          state,
          readFileSync(join(devnotes, "tickets", state, name), "utf8"),
        ),
      );
  }
  return out;
}
