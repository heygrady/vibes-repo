/** The asset record: what one folder under `.local/` or `.archive/` is and how long it stays. */

export const DESIGNATIONS = ["keep", "archive", "cache", "scratch", "checkout", "sync"] as const;
export type Designation = (typeof DESIGNATIONS)[number];

/** `family` is for table rows only: the folder holds assets, each needing its own record or row. */
export type RowDesignation = Designation | "family";

export interface Lease {
  readonly who?: string;
  readonly why?: string;
  /** An expiry date, `YYYY-MM-DD`. */
  readonly until?: string;
  /** A ticket id: the lease ends when `.devnotes/tickets/closed/<id>*` exists. */
  readonly closes?: string;
}

/** One asset, from an `asset.json` in its folder or a row of the tracked table. */
export interface Asset {
  /** Repo-relative path, no trailing slash. */
  readonly path: string;
  readonly source: "file" | "table";
  readonly designation: RowDesignation;
  /** `github:<repo>`, `hf:<repo>@<rev>`, `archive:<path>`, `gdrive:<path>`, `external:<who>` or `this`. */
  readonly record?: string;
  /** The date a copy at `record` was verified (counts or hashes matched). */
  readonly verified?: string;
  readonly owner?: string;
  readonly rebuild?: string;
  readonly budget?: string;
  readonly lease?: Lease;
  /** `false`: stays on this machine alone, out of Time Machine (a signed-in browser profile). */
  readonly backup?: boolean;
  /** Override for scratch under a family row. */
  readonly maxLeaseDays?: number;
}

export const DEFAULT_SCRATCH_LEASE_DAYS = 7;

const RECORD = /^(github:.+|hf:.+@.+|archive:.+|gdrive:.+|external:.+|this)$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const isDate = (s: string): boolean => {
  if (!DATE.test(s)) return false;
  const date = new Date(s);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === s;
};
export const isRecord = (s: string): boolean => RECORD.test(s);

/** Today as `YYYY-MM-DD`, local time. */
export function isoToday(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

/** Parse an `asset.json`; the error is a message for a `storage-bad-record` finding. */
export function parseAsset(path: string, text: string): Asset | string {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return "asset.json is not valid JSON";
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return "asset.json is not an object";
  const o = raw as Record<string, unknown>;
  const designation = str(o.designation);
  if (!designation || !(DESIGNATIONS as readonly string[]).includes(designation))
    return `designation must be one of ${DESIGNATIONS.join(", ")}`;
  const record = str(o.record);
  if (record && !isRecord(record))
    return `record "${record}" is not github:, hf:<repo>@<rev>, archive:, gdrive:<path>, external: or this`;
  const verified = str(o.verified);
  if (verified && !isDate(verified)) return "verified must be a YYYY-MM-DD date";
  let lease: Lease | undefined;
  if (o.lease !== undefined) {
    const l = o.lease as Record<string, unknown> | null;
    if (typeof l !== "object" || l === null) return "lease must be an object";
    lease = { who: str(l.who), why: str(l.why), until: str(l.until), closes: str(l.closes) };
    if (lease.until && !isDate(lease.until)) return "lease.until must be a YYYY-MM-DD date";
  }
  if (o.backup !== undefined && typeof o.backup !== "boolean")
    return "backup must be true or false (false: out of Time Machine)";
  return {
    path,
    source: "file",
    designation: designation as Designation,
    record,
    verified,
    owner: str(o.owner),
    rebuild: str(o.rebuild),
    budget: str(o.budget),
    lease,
    ...(o.backup === false ? { backup: false } : {}),
  };
}

const UNITS: Record<string, number> = {
  mb: 1e6,
  gb: 1e9,
  tb: 1e12,
  mib: 2 ** 20,
  gib: 2 ** 30,
  tib: 2 ** 40,
};

/** `"10 GiB"` to bytes, or undefined when the text is not a size. */
export function parseSize(text: string): number | undefined {
  const m = /^(\d+(?:\.\d+)?)\s*(mb|gb|tb|mib|gib|tib)$/i.exec(text.trim());
  return m ? Number(m[1]) * UNITS[m[2]!.toLowerCase()]! : undefined;
}

/** In `.local/`: what expiry saved to Drive, when and where, one line each. */
export const SAVED_LIST = "saved-to-drive.tsv";

/** `.vibes-cache` is the fetch cache's own state. */
export const IGNORED = new Set([
  ".DS_Store",
  "asset.json",
  "AGENTS.md",
  "CLAUDE.md",
  ".vibes-cache",
  SAVED_LIST,
]);
