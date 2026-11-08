import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const TEMPLATE = ".github/pull_request_template.md";

export interface BodyParts {
  /** What the branch is for: the BRANCH OPEN line's text. */
  readonly summary: string;
  /** Commit subjects on the branch. */
  readonly changes: readonly string[];
  /** What was checked, one line each. */
  readonly validation: readonly string[];
  /** Versions released and links pinned. */
  readonly artifacts: string;
}

/** Replace the body of the `## <heading>` section, keeping the heading. */
function fill(text: string, heading: string, body: string): string {
  const re = new RegExp(`(^## ${heading}[^\\n]*\\n)([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, "m");
  return text.replace(re, (_all, head: string) => `${head}\n${body}\n\n`);
}

/**
 * The PR description from the repo's template, filled from what the ceremony knows: the branch's
 * purpose, its commits, what it validated and what it pinned or released. Sections it has nothing
 * for keep the template's own text. Without a template the sections are written plainly.
 */
export function prBody(root: string, parts: BodyParts): string {
  const path = join(root, TEMPLATE);
  const template = existsSync(path)
    ? readFileSync(path, "utf8")
    : "## Summary\n\n## Changes\n\n## Validation\n\n## Artifacts and cross-repo links\n";
  const bullets = (lines: readonly string[]) => lines.map((l) => `- ${l}`).join("\n");
  let body = template.replace(/^<!--[\s\S]*?-->\s*/, "");
  body = fill(body, "Summary", parts.summary);
  body = fill(body, "Changes", bullets(parts.changes) || "- (no commits)");
  body = fill(body, "Validation", bullets(parts.validation));
  body = fill(body, "Artifacts and cross-repo links", parts.artifacts);
  return `${body.trim()}\n`;
}
