import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { main } from "../../src/main.ts";
import { tempDir } from "../temp.ts";

const SECRET = "ghp_SUPER_secret_value_123";

let dir: string;
let log: string;
const saved = { cwd: process.cwd(), path: process.env.PATH, keys: process.env.FAKE_KEYCHAIN };

/** A stub `security` (answers from FAKE_KEYCHAIN="NAME=value,...") and a stub `gh` (logs argv and
 * stdin to a file; lists the repo's secrets from FAKE_REPO_HAS). */
function setup(): void {
  dir = tempDir("secrets-bin-");
  log = join(dir, "gh.log");
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const script = (name: string, body: string): void => {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  script(
    "security",
    `echo "security $*" >> "${dir}/sec.log"
want=""; w=0
while [ $# -gt 0 ]; do case "$1" in -a) want="$2"; shift;; -w) w=1;; esac; shift; done
for pair in $(echo "$FAKE_KEYCHAIN" | tr ',' ' '); do
  if [ "\${pair%%=*}" = "$want" ]; then [ $w = 1 ] && echo "\${pair#*=}"; exit 0; fi
done
exit 44`,
  );
  script(
    "gh",
    `if [ "$1" = secret ] && [ "$2" = set ]; then echo "gh $*" >> "${log}"; echo "stdin=$(cat)" >> "${log}"; exit 0; fi
if [ "$1" = secret ] && [ "$2" = list ]; then printf 'HAS_IT\\t2026\\n'; exit 0; fi
exit 1`,
  );
  mkdirSync(join(dir, "repo/.github/workflows"), { recursive: true });
  writeFileSync(
    join(dir, "repo/.github/workflows/ci.yml"),
    "env:\n  A: ${{ secrets.GITHUB_TOKEN }}\n  B: ${{ secrets.NPM_TOKEN }}\n  C: ${{ secrets.HAS_IT }}\n",
  );
  process.env.PATH = `${bin}:${saved.path}`;
  process.chdir(join(dir, "repo"));
}

async function run(...argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void out.push(a.join(" ")));
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void err.push(a.join(" ")));
  const code = await main(argv);
  return { code, out: out.join("\n"), err: err.join("\n") };
}

beforeEach(setup);
afterEach(() => {
  vi.restoreAllMocks();
  process.chdir(saved.cwd);
  process.env.PATH = saved.path;
  delete process.env.FAKE_KEYCHAIN;
});

const sec = (): string => readFileSync(join(dir, "sec.log"), "utf8");

describe("repo-doctor gh secrets", () => {
  it("dry run lists each name, prints the add command for a missing one, and never reads a value", async () => {
    process.env.FAKE_KEYCHAIN = `HAS_IT=${SECRET}`;
    const done = await run("gh", "secrets", "o/r");
    expect(done.code).toBe(1);
    expect(done.out).toContain("HAS_IT: in the Keychain; repo has it: yes");
    expect(done.out).toContain("NPM_TOKEN: not in the Keychain; repo has it: no");
    expect(done.out).toContain("security add-generic-password -U -s vibes-ci -a NPM_TOKEN -w");
    expect(done.out).not.toContain("GITHUB_TOKEN");
    expect(
      sec()
        .split("\n")
        .filter((l) => l.endsWith(" -w")),
    ).toEqual([]);
  });

  it("dry run exits 0 when every name is in the Keychain", async () => {
    process.env.FAKE_KEYCHAIN = `HAS_IT=${SECRET},NPM_TOKEN=x`;
    expect((await run("gh", "secrets", "o/r")).code).toBe(0);
  });

  it("--apply pipes the value to gh on stdin, refuses a missing name, and exits 1", async () => {
    process.env.FAKE_KEYCHAIN = `HAS_IT=${SECRET}`;
    const done = await run("gh", "secrets", "o/r", "--apply");
    expect(done.code).toBe(1);
    expect(done.out).toContain("HAS_IT: set");
    expect(done.out).toContain("NPM_TOKEN: not in the Keychain (refused)");
    const ghLog = readFileSync(log, "utf8");
    expect(ghLog).toContain("gh secret set HAS_IT -R o/r\n");
    expect(ghLog).toContain(`stdin=${SECRET}`);
    expect(ghLog).not.toContain("NPM_TOKEN");
  });

  it("never shows the value in stdout, stderr or gh's argv", async () => {
    process.env.FAKE_KEYCHAIN = `HAS_IT=${SECRET},NPM_TOKEN=${SECRET}`;
    const done = await run("gh", "secrets", "o/r", "--apply");
    expect(done.code).toBe(0);
    expect(done.out + done.err).not.toContain(SECRET);
    const argvLines = readFileSync(log, "utf8")
      .split("\n")
      .filter((l) => l.startsWith("gh "));
    expect(argvLines).toHaveLength(2);
    for (const l of argvLines) expect(l).not.toContain(SECRET);
  });

  it("names every host repo the git sources pin, since the clone token must reach each one", async () => {
    process.env.FAKE_KEYCHAIN = `HAS_IT=${SECRET},NPM_TOKEN=x`;
    mkdirSync(join(dir, "repo/packages/app"), { recursive: true });
    writeFileSync(
      join(dir, "repo/pyproject.toml"),
      '[project]\nname = "r"\n\n[tool.uv.workspace]\nmembers = ["packages/app"]\n\n[tool.uv.sources]\nrig-core = { git = "https://github.com/heygrady/vibes-model", tag = "rig-core@0.2.0", subdirectory = "packages/rig-core" }\n',
    );
    writeFileSync(
      join(dir, "repo/packages/app/pyproject.toml"),
      '[project]\nname = "app"\n\n[tool.uv.sources]\nembeddings = { git = "https://github.com/heygrady/football-scans.git", tag = "embeddings@1.0.0" }\n',
    );
    const done = await run("gh", "secrets", "o/r");
    expect(done.out).toContain("heygrady/football-scans, heygrady/vibes-model");
    expect(done.out).toContain("Contents: read");
  });

  it("leaves a secret set from a file (RELEASE_APP_KEY) out of the Keychain check", async () => {
    process.env.FAKE_KEYCHAIN = `HAS_IT=${SECRET},NPM_TOKEN=x`;
    writeFileSync(
      join(dir, "repo/.github/workflows/release.yml"),
      "env:\n  K: ${{ secrets.RELEASE_APP_KEY }}\n",
    );
    const dry = await run("gh", "secrets", "o/r");
    expect(dry.code).toBe(0);
    expect(dry.out).toContain(
      "RELEASE_APP_KEY: set from a file, not the Keychain; repo has it: no",
    );
    expect(dry.out).not.toContain("RELEASE_APP_KEY: not in the Keychain");
    const applied = await run("gh", "secrets", "o/r", "--apply");
    expect(applied.code).toBe(0);
    expect(readFileSync(log, "utf8")).not.toContain("RELEASE_APP_KEY");
  });

  it("still refuses extra words and keeps --apply for secrets", async () => {
    expect((await run("gh", "bogus")).code).toBe(2);
    expect((await run("gh", "--apply")).code).toBe(2);
  });
});
