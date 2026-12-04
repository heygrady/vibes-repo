import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { buildBoard } from "../../../src/features/board/board.ts";
import { frontMatter, parseTicket } from "../../../src/features/board/tickets.ts";
import { nowBullets, trackOrder } from "../../../src/features/board/tracks.ts";
import { write } from "../../fixtures.ts";
import { tempDir } from "../../temp.ts";

const ticket = (fields: Record<string, string>, body = "Body.\n") =>
  `---\n${Object.entries(fields)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n")}\n---\n\n${body}`;

function fixture(): string {
  const root = tempDir("vibes-flow-board-");
  const put = (path: string, text: string) => write(root, `.devnotes/${path}`, text);
  put("README.md", "| [beta](tracks/beta.md) | b |\n| [alpha](tracks/alpha.md) | a |\n");
  put("tracks/alpha.md", "# Track: alpha\n\n## Now\n\n## Backlog\n");
  put(
    "tracks/beta.md",
    "# Track: beta\n\n## Now\n\n- Cache work ([t](../tickets/open/261104-beta-cache.md)),\n  wrapped.\n\n## Backlog\n\n- Later.\n",
  );
  put(
    "tickets/open/261104-beta-cache.md",
    ticket(
      { title: "A cache | with pipe", track: "beta", issue: '"#3"' },
      "## Log\n\n- 2026-11-04: Owner to decide: R2 or Neon.\n",
    ),
  );
  put("tickets/open/261105-alpha-news.md", ticket({ title: "News", track: "alpha" }));
  put("tickets/parked/261106-beta-idea.md", ticket({ title: "Idea", track: "beta" }));
  put("tickets/closed/261101-alpha-done.md", ticket({ title: "Done", track: "alpha" }));
  return root;
}

describe("the board's inputs", () => {
  it("reads front matter and the last Owner to decide line", () => {
    expect(frontMatter(ticket({ title: "T", issue: '"#7"' }))).toEqual({ title: "T", issue: "#7" });
    expect(frontMatter("# none")).toEqual({});
    const t = parseTicket(
      "x",
      "open",
      ticket({ title: "T" }, "- Owner to decide: a\n- 2026-11-05: Owner to decide: b\n"),
    );
    expect(t.ownerToDecide).toBe("b");
  });

  it("orders tracks as the devnotes README links them, then the rest", () => {
    const root = fixture();
    write(root, ".devnotes/tracks/gamma.md", "# Track: gamma\n");
    expect(trackOrder(join(root, ".devnotes"))).toEqual(["beta", "alpha", "gamma"]);
  });

  it("takes a track's Now bullets with their wrapped lines", () => {
    expect(nowBullets("# T\n\n## Now\n\n- Last section.\n")).toEqual(["- Last section."]);
    expect(nowBullets("# T\n\n## Backlog\n\n- x\n")).toEqual([]);
  });
});

describe("buildBoard", () => {
  it("writes the Now, the owner's decisions, open tickets by track and parked ones", () => {
    const root = fixture();
    const result = buildBoard(root);
    expect(result).toMatchObject({ open: 2, parked: 1 });
    const board = readFileSync(join(root, ".devnotes/board.md"), "utf8");
    expect(board).toBe(result.text);
    expect([...board.matchAll(/^## (.+)$/gm)].map((m) => m[1])).toEqual([
      "Now",
      "beta",
      "alpha",
      "Parked",
    ]);
    expect(board).toContain(
      "## Now\n\n**beta**\n\n- Cache work ([t](tickets/open/261104-beta-cache.md)),\n  wrapped.\n",
    );
    expect(board).not.toContain("**alpha**\n");
    expect(board).toContain(
      "**Waiting on the owner:**\n\n- [261104-beta-cache](tickets/open/261104-beta-cache.md): R2 or Neon.",
    );
    expect(board).toContain("| Ticket | Title | Issue |");
    expect(board).toContain(
      "| [261104-beta-cache](tickets/open/261104-beta-cache.md) | A cache \\| with pipe | #3 |",
    );
    expect(board).toContain(
      "| [261106-beta-idea](tickets/parked/261106-beta-idea.md) | beta | Idea |",
    );
    expect(board).not.toContain("261101-alpha-done");
    expect(buildBoard(root, false).text).toBe(board);
  });

  it("says nothing waits on the owner when no ticket asks", () => {
    const root = tempDir("vibes-flow-board-");
    write(root, ".devnotes/tickets/open/261104-a-x.md", ticket({ title: "X", track: "a" }));
    expect(buildBoard(root, false).text).toContain("**Waiting on the owner:** nothing open.");
  });
});
