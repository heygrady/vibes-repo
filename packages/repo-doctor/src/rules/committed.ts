import { execFileSync } from "node:child_process";
import { closeSync, lstatSync, openSync, readSync } from "node:fs";
import { join } from "node:path";
import { vibesConfigOrUndefined } from "@heygrady/vibes-config";
import type { Finding, RepoRule } from "../finding.ts";

const SPEC = "toolchain skill, references/storage.md";
const MiB = 1024 * 1024;

/** Always exempt from the size limit: lockfiles and Yarn's own release. */
export const DEFAULT_EXEMPT: readonly string[] = [
  "**/yarn.lock",
  "**/uv.lock",
  "**/package-lock.json",
  "**/pnpm-lock.yaml",
  "**/bun.lock",
  "**/bun.lockb",
  "**/Cargo.lock",
  "**/poetry.lock",
  ".yarn/releases",
];

/** The top level of `.devnotes/` (work-loop skill, `references/devnotes.md`). */
export const DEVNOTES_LAYOUT: readonly string[] = [
  "README.md",
  "board.md",
  "roadmap",
  "tracks",
  "tickets",
  "projects",
  "primers",
  "reports",
  "notes",
  "history",
  "vision",
  "log",
  ".gitkeep",
];

/** Images and PDFs by name; any other binary by its bytes. */
const IMAGE_OR_PDF = /\.(png|jpe?g|gif|webp|bmp|tiff?|heic|avif|ico|svg|psd|pdf)$/i;

/** `*` within a folder, `**` across folders, `?` one character; everything else literal. */
function globToRegExp(glob: string): RegExp {
  let out = "";
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i] ?? "";
    if (ch === "*" && glob[i + 1] === "*") {
      const slash = glob[i + 2] === "/";
      out += slash ? "(?:.*/)?" : ".*";
      i += slash ? 2 : 1;
    } else if (ch === "*") out += "[^/]*";
    else if (ch === "?") out += "[^/]";
    else out += ch.replaceAll(/[.+^${}()|[\]\\]/g, String.raw`\$&`);
  }
  return new RegExp(`^${out}$`);
}

/** A path matches a glob when the glob matches it or a folder above it. */
export function exempt(path: string, globs: readonly string[]): boolean {
  const parts = path.split("/");
  return globs.some((g) => {
    const re = globToRegExp(g.replace(/^\.\//, "").replace(/\/+$/, ""));
    return parts.some((_, i) => re.test(parts.slice(0, i + 1).join("/")));
  });
}

/** The tracked files (`git ls-files`), so nothing ignored or untracked counts; none outside git. */
function tracked(root: string): string[] {
  try {
    return execFileSync("git", ["ls-files", "-z"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 256 * MiB,
    })
      .split("\0")
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** The file's size on disk, or undefined for a link, a submodule or a file deleted in the tree. */
function size(root: string, path: string): number | undefined {
  try {
    const stat = lstatSync(join(root, path));
    return stat.isFile() ? stat.size : undefined;
  } catch {
    return undefined;
  }
}

/** Git's own test: a NUL byte in the first 8000 bytes. */
function isBinary(root: string, path: string): boolean {
  const fd = openSync(join(root, path), "r");
  try {
    const buf = Buffer.alloc(8000);
    return buf.subarray(0, readSync(fd, buf, 0, buf.length, 0)).includes(0);
  } finally {
    closeSync(fd);
  }
}

function finding(rule: RepoRule, severity: Finding["severity"], key: string, message: string) {
  return { rule, severity, path: ".", key, message, fixable: false } satisfies Finding;
}

/**
 * What may be committed (`storage.md`), over tracked files only. `commit-size` (error): a file
 * over the limit (`vibes.json` `committed.maxMB`, default 1) that no exemption covers (the
 * defaults plus `committed.exempt`). `devnotes-content` (error): an image, PDF or other binary
 * under `.devnotes/`. `devnotes-layout` (warning): a top-level `.devnotes/` entry outside the
 * layout.
 */
export function checkCommitted(root: string): Finding[] {
  const files = tracked(root);
  if (files.length === 0) return [];
  const config = vibesConfigOrUndefined(root)?.committed;
  const maxMB = config?.maxMB ?? 1;
  const globs = [...DEFAULT_EXEMPT, ...(config?.exempt ?? [])];
  const out: Finding[] = [];
  const unknown = new Set<string>();
  for (const path of files) {
    const bytes = size(root, path);
    if (bytes === undefined) continue;
    if (bytes > maxMB * MiB && !exempt(path, globs))
      out.push(
        finding(
          "commit-size",
          "error",
          path,
          `${path} is ${(bytes / MiB).toFixed(1)} MB, over the ${maxMB} MB limit: move it to .local/ or .archive/ and \`git rm --cached\` it, or add a glob to vibes.json committed.exempt with the reason (${SPEC}).`,
        ),
      );
    if (!path.startsWith(".devnotes/")) continue;
    const top = path.split("/")[1] ?? "";
    if (!DEVNOTES_LAYOUT.includes(top)) unknown.add(top);
    if (IMAGE_OR_PDF.test(path) || isBinary(root, path))
      out.push(
        finding(
          "devnotes-content",
          "error",
          path,
          `${path}: .devnotes/ is prose and small text receipts; an image goes to docs/images/, a PDF, binary or dataset to .local/data/ or .archive/ (${SPEC}).`,
        ),
      );
  }
  for (const top of unknown)
    out.push(
      finding(
        "devnotes-layout",
        "warning",
        `.devnotes/${top}`,
        `.devnotes/${top} is not in the devnotes layout (work-loop skill, references/devnotes.md): move it where it belongs (scratch to .local/scratch/, notes to notes/, tool inputs to the tool), a repo job.`,
      ),
    );
  return out;
}
