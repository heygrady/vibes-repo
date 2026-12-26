/**
 * Saving an expired folder to Google Drive (or the NAS) before it is deleted. `saveFolder` holds the order that
 * makes a delete safe: pack, compare the archive with the folder file by file, upload, compare the
 * upload, then list the folder again so a change made meanwhile keeps it. It throws on any doubt,
 * and the caller deletes only when it returns. The commands go through `SaveCommands`, so the
 * tests never run `tar` or `rclone`.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

export interface SaveCommands {
  /** Pack `folder` (its own name at the top) into `archive`. */
  readonly pack: (folder: string, archive: string) => void;
  /** Every entry of a folder with type, size, link target and sha256, one per line. */
  readonly listFolder: (folder: string) => string;
  /** The same list, read back out of the packed archive. */
  readonly listArchive: (archive: string) => string;
  /** Copy the files in `dir` to `remote`, never replacing a different file already there. */
  readonly upload: (dir: string, remote: string) => void;
  /** Throw unless every file in `dir` is on `remote` with the same checksum. */
  readonly verify: (dir: string, remote: string) => void;
}

const MTREE = [
  "--format=mtree",
  "--options=mtree:!all,mtree:type,mtree:size,mtree:link,mtree:sha256",
];

function run(command: string, args: readonly string[]): string {
  return execFileSync(command, args, {
    encoding: "utf8",
    maxBuffer: 2 ** 30,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, COPYFILE_DISABLE: "1" },
  });
}

/** `rclone check` passes, with a remark, files whose checksum the remote cannot give: refuse those. */
function checkThere(dir: string, remote: string): void {
  const out = spawnSync("rclone", ["check", dir, remote, "--one-way"], { encoding: "utf8" });
  if (out.error) throw out.error;
  if (out.status !== 0) throw new Error(`rclone check: ${out.stderr.trim()}`);
  if (/could not be checked|no common hash/iu.test(out.stderr))
    throw new Error(`${remote} gives no checksums, so the copy is not proven`);
}

/** The real commands: bsdtar (macOS's `tar`), whose mtree output carries the checksums, and rclone. */
export const saveCommands: SaveCommands = {
  pack: (folder, archive) =>
    void run("tar", ["--zstd", "-cf", archive, "-C", dirname(folder), basename(folder)]),
  listFolder: (folder) =>
    run("tar", ["-cf", "-", ...MTREE, "-C", dirname(folder), basename(folder)]),
  listArchive: (archive) => run("tar", ["-cf", "-", ...MTREE, `@${archive}`]),
  upload: (dir, remote) =>
    void run("rclone", ["copy", dir, remote, "--immutable", "--drive-chunk-size", "64M"]),
  verify: checkThere,
};

const sorted = (list: string): string => list.trim().split("\n").toSorted().join("\n");

/**
 * Save `folder` as `<remote>/<name>.tar.zst` with `<name>.mtree`, its file list, beside it.
 * Returns the archive's remote path; throws when anything does not match.
 */
export function saveFolder(folder: string, remote: string, commands: SaveCommands): string {
  const name = basename(folder);
  const staging = mkdtempSync(join(tmpdir(), "repo-doctor-save-"));
  try {
    const out = join(staging, "out");
    mkdirSync(out);
    const archive = join(out, `${name}.tar.zst`);
    const before = sorted(commands.listFolder(folder));
    commands.pack(folder, archive);
    if (sorted(commands.listArchive(archive)) !== before)
      throw new Error("the archive does not match the folder");
    writeFileSync(join(out, `${name}.mtree`), `${before}\n`);
    commands.upload(out, remote);
    commands.verify(out, remote);
    if (sorted(commands.listFolder(folder)) !== before)
      throw new Error("the folder changed while it was being saved");
    return `${remote}/${name}.tar.zst`;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
