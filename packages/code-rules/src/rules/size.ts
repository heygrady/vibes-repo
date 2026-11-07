import { lineCount, type SourceFile } from "../sources.ts";
import type { Violation } from "../violation.ts";

/** The convention: past this, look for responsibilities to split out (a warning). */
export const SOFT_MAX_LINES = 300;
/** Past this the check fails, unless the file has an exemption. */
export const HARD_MAX_LINES = 500;

/** The key of a file-size finding about the file's length (the baseline records its lines). */
export const SIZE_KEY = "lines";

export interface SizeExemption {
  /** The file's own limit in place of the hard one. */
  readonly max: number;
  readonly reason: string;
}

export function checkSize(
  files: readonly SourceFile[],
  exemptions: Readonly<Record<string, SizeExemption>>,
): Violation[] {
  const violations: Violation[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    seen.add(file.path);
    const lines = lineCount(file.text);
    const exemption = exemptions[file.path];
    const limit = exemption?.max ?? HARD_MAX_LINES;
    if (lines > limit) {
      violations.push({
        rule: "file-size",
        severity: "error",
        path: file.path,
        message:
          `${lines} lines, over ${exemption ? "its exemption's" : "the"} ${limit}-line limit. ` +
          `Split it by responsibility, or record why not in code-rules.json.`,
        key: SIZE_KEY,
      });
    } else if (lines > SOFT_MAX_LINES && !exemption) {
      violations.push({
        rule: "file-size",
        severity: "warning",
        path: file.path,
        message: `${lines} lines; past ${SOFT_MAX_LINES}, look for responsibilities to split out.`,
        key: SIZE_KEY,
      });
    }
  }
  for (const path of Object.keys(exemptions)) {
    if (!seen.has(path)) {
      violations.push({
        rule: "file-size",
        severity: "warning",
        path,
        message: "exempted file no longer exists; drop it from code-rules.json.",
        key: "stale-exemption",
      });
    }
  }
  return violations;
}
