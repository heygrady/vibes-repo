/** One walk of a folder for the guards before a delete: its size, last use, links and game ROMs. */
import { lstatSync, readdirSync } from "node:fs";
import { extname, join } from "node:path";

/** Game ROMs never go to Drive (vibes-store `ROMS`), so a folder with one cannot be saved there. */
const ROMS = new Set(
  ".nes .unf .unif .fds .sfc .smc .gb .gbc .gba .nds .n64 .z64 .v64 .gen .smd .sms .gg .pce .a26 .a78 .rom".split(
    " ",
  ),
);

/** Written by tools about the folder, so they say nothing about its use. */
const ABOUT = new Set([".DS_Store", "asset.json"]);

export interface Look {
  /** Bytes on disk; a file hard-linked twice inside counts twice. */
  readonly bytes: number;
  /** When a file in it was last read or written, in ms; 0 for an empty folder. */
  readonly used: number;
  readonly links: number;
  readonly roms: number;
}

/** Look at a folder or a file, following no link. What goes away meanwhile is passed over. */
export function lookAt(abs: string): Look {
  let [bytes, used, links, roms] = [0, 0, 0, 0];
  const visit = (path: string, name: string): void => {
    let st;
    try {
      st = lstatSync(path);
      if (st.isDirectory()) {
        for (const child of readdirSync(path)) visit(join(path, child), child);
        return;
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    if (st.isSymbolicLink()) {
      links += 1;
      return;
    }
    bytes += st.blocks * 512;
    if (ROMS.has(extname(name).toLowerCase())) roms += 1;
    if (!ABOUT.has(name)) used = Math.max(used, st.mtimeMs, st.atimeMs);
  };
  visit(abs, abs);
  return { bytes, used, links, roms };
}
