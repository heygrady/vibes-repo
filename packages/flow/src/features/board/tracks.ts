import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * The track order: as `.devnotes/README.md` first links `tracks/<name>.md`, then any other track
 * file alphabetically.
 */
export function trackOrder(devnotes: string): string[] {
  const dir = join(devnotes, "tracks");
  const files = existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith(".md"))
        .map((f) => f.slice(0, -3))
        .sort()
    : [];
  const readme = join(devnotes, "README.md");
  const linked = existsSync(readme)
    ? [...readFileSync(readme, "utf8").matchAll(/\]\(tracks\/([^)/]+)\.md\)/g)].map((m) => m[1]!)
    : [];
  return [...new Set([...linked.filter((t) => files.includes(t)), ...files])];
}

/** A track file's `## Now` bullets (continuation lines kept), links rewritten from `tracks/` to the board's folder. */
export function nowBullets(text: string): string[] {
  const section = /^## Now\s*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text)?.[1] ?? "";
  const bullets: string[] = [];
  for (const line of section.split("\n")) {
    if (line.startsWith("- ")) bullets.push(line);
    else if (/^\s+\S/.test(line) && bullets.length > 0) bullets[bullets.length - 1] += `\n${line}`;
  }
  return bullets.map((b) => b.replace(/\]\(\.\.\//g, "]("));
}

/** Each track's Now, in track order. */
export function readNow(devnotes: string, order: readonly string[]): Map<string, string[]> {
  const now = new Map<string, string[]>();
  for (const track of order) {
    const file = join(devnotes, "tracks", `${track}.md`);
    if (existsSync(file)) now.set(track, nowBullets(readFileSync(file, "utf8")));
  }
  return now;
}
