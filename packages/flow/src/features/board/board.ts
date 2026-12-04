import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { renderBoard } from "./render.ts";
import { readBoardTickets } from "./tickets.ts";
import { readNow, trackOrder } from "./tracks.ts";

export interface BoardResult {
  readonly file: string;
  readonly text: string;
  readonly open: number;
  readonly parked: number;
}

/** Build `.devnotes/board.md` from the tickets and the tracks' Now; write it unless `write` is false. */
export function buildBoard(root: string, write = true): BoardResult {
  const devnotes = join(root, ".devnotes");
  const tickets = readBoardTickets(devnotes);
  const order = trackOrder(devnotes);
  const text = renderBoard(tickets, order, readNow(devnotes, order));
  const file = join(devnotes, "board.md");
  if (write) writeFileSync(file, text);
  const open = tickets.filter((t) => t.state === "open").length;
  return { file, text, open, parked: tickets.length - open };
}
