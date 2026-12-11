import { Buffer } from "node:buffer";
import { isAbsolute, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** The forbidden prefixes, the baseline, and what the running test touched (Python's `Guard`). */
export class Guard {
  readonly prefixes: readonly string[];
  readonly baseline: ReadonlySet<string>;
  test: string | undefined;
  hits: string[] = [];
  recording = false;
  readonly baselinedSeen = new Set<string>();
  readonly baselinedTouched = new Set<string>();
  private readonly cache = new Map<string, boolean>();

  constructor(prefixes: readonly string[], baseline: ReadonlySet<string> = new Set()) {
    this.prefixes = prefixes;
    this.baseline = baseline;
  }

  /** Whether a path argument names a place under a root; a file descriptor or handle names none. */
  isLive(path: unknown): boolean {
    const text = pathText(path);
    if (text === undefined) return false;
    const relative = !isAbsolute(text);
    // The match is on the normalized text, never realpath (which would itself touch the drive).
    // A relative path depends on the cwd, so only absolute ones are cached.
    const cached = relative ? undefined : this.cache.get(text);
    if (cached !== undefined) return cached;
    const absolute = normalize(relative ? resolve(process.cwd(), text) : text);
    const hit = this.prefixes.some((p) => absolute === p || absolute.startsWith(p + sep));
    if (!relative && this.cache.size < 50_000) this.cache.set(text, hit);
    return hit;
  }

  /** Called by every guarded function before it runs: throws, and remembers, on a live path. */
  check(path: unknown, how: string): void {
    if (this.test === undefined || !this.isLive(path)) return;
    if (this.recording) {
      this.baselinedTouched.add(this.test);
      return;
    }
    const message =
      `${this.test} called ${how}(${JSON.stringify(pathText(path))}): a fast test must not read ` +
      `live data (under ${this.prefixes.join(", ")}). Fake the reader at our side of the boundary ` +
      `or use a small fixture; a test that truly needs real data is in the slow tier and tagged ` +
      `live_data.`;
    this.hits.push(message); // reported at teardown too, in case the code swallows the error
    throw new LiveDataError(message);
  }

  /** Start guarding (or, for a baselined test, recording) one test. */
  begin(test: string): void {
    this.test = test;
    this.hits = [];
    this.recording = this.baseline.has(test);
    if (this.recording) this.baselinedSeen.add(test);
  }

  /** Stop; returns the hits of the test that just ended. */
  end(): string[] {
    const hits = this.hits;
    this.test = undefined;
    this.recording = false;
    this.hits = [];
    return hits;
  }

  /** Baselined tests that ran and touched nothing: they come out of the baseline file. */
  fixed(): string[] {
    return [...this.baselinedSeen].filter((t) => !this.baselinedTouched.has(t)).sort();
  }
}

export class LiveDataError extends Error {
  override name = "LiveDataError";
}

function pathText(path: unknown): string | undefined {
  if (typeof path === "string") return path;
  if (path instanceof URL) return path.protocol === "file:" ? fileURLToPath(path) : undefined;
  if (Buffer.isBuffer(path)) return path.toString();
  return undefined;
}
