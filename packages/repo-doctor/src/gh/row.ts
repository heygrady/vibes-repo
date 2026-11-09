/** One line of the doctor's table: ok, or what is off and the change proposed. */
export interface Row {
  readonly check: string;
  readonly status: "ok" | "warn";
  readonly detail: string;
  /** The command that would put it right; the doctor never runs it. */
  readonly fix?: string;
}

export const ok = (check: string, detail: string): Row => ({ check, status: "ok", detail });

export const warn = (check: string, detail: string, fix?: string): Row => ({
  check,
  status: "warn",
  detail,
  ...(fix ? { fix } : {}),
});

export interface Report {
  readonly repo: string;
  readonly mode: "github" | "backup";
  readonly rows: readonly Row[];
}

export const offCount = (report: Report): number =>
  report.rows.filter((r) => r.status === "warn").length;

/** The table for a person: one line per row, the fix indented under a warning. */
export function renderReport(report: Report): string {
  const width = Math.max(...report.rows.map((r) => r.check.length));
  const lines = report.rows.flatMap((r) => [
    `${r.status === "ok" ? "ok  " : "warn"} ${r.check.padEnd(width)}  ${r.detail}`,
    ...(r.fix ? [`${" ".repeat(width + 7)}fix: ${r.fix}`] : []),
  ]);
  const off = offCount(report);
  const summary = off === 0 ? "gh doctor: ok" : `gh doctor: ${off} to look at`;
  return `${report.repo} (${report.mode} mode)\n\n${lines.join("\n")}\n\n${summary}`;
}
