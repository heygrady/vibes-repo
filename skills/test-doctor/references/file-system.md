# Burning down a test that writes files

Owner, 2026-12-13: "Tests shouldn't touch the real disk. And yet, an permanently mounted ram disk
is still a terrible idea. And also, a ram disk is not the right solution. Consider that tests that
write real files to a disk are silly tests that likely should not exist at all." Earlier: "You
don't need to write real files in tests hardly ever. If you do, using a memfs is ideal."

The question is not "how do I fake the file system?" but "how do I make it disappear from this
test?" The short rule is in the SKILL.md policy, No file system in tests; this is the how-to.
Sources: Feathers, *Working Effectively with Legacy Code* (a test that touches the file system is
not a unit test; seams); Bernhardt, "Boundaries" (functional core, imperative shell); Khorikov,
*Unit Testing Principles, Practices, and Patterns* (the file system is an out-of-process
dependency); Percival and Gregory, *Architecture Patterns with Python* (Cosmic Python: ch. 3, sync two
folders by deciding actions as data; the Repository pattern); Martin, *Clean Architecture* and
Cockburn, Hexagonal Architecture (ports and adapters: test behind the boundary, not across it);
Google test sizes (small tests: no file system).

## The ladder, climbed only when blocked

Target mix: pure logic about 85%, a storage seam about 10%, a fake file system about 4% (as
quarantine), real `tmp_path` under 2%. Start at 1; move down one rung only for a named blocker.

1. Pure logic: domain objects, typed dicts, lists, `str`, `bytes`, `PurePosixPath`s in and out.
2. A port: a small `Protocol` or TS interface with an in-memory fake (a dict or list).
3. One adapter contract test per adapter class: the only home of `":memory:"` and `io.BytesIO`.
4. A fake file system: `pyfakefs`, `memfs`. Quarantine.
5. `tmp_path`. Last.

Stub at the domain boundary, never the driver boundary: never mock `cursor.execute`,
`builtins.open` or `fs.readFileSync`.

Never a RAM disk, `hdiutil`, `diskutil`, `/Volumes/...` or `/dev/shm`: the page cache already keeps
short-lived files in RAM, and a mounted RAM disk leaks memory and breaks CI. `vibes-test-ram-temp`
is retired for this reason.

## The five patterns

**1. Read-transform-write sandwich.** Recognise: the test writes an input file, calls
`f(in_path, out_path)`, reads the output, asserts. Split the logic out; test it on data; leave a
shell with no branches.

```python
def normalize_data(raw: dict[str, str]) -> dict[str, str]:  # the tests live here
    return {k.lower(): v.strip() for k, v in raw.items() if v}


def normalize(src: Path, dst: Path) -> None:  # shell: no branch, no test
    dst.write_text(json.dumps(normalize_data(json.loads(src.read_text()))))
```

```ts
export const normalizeData = (raw: Record<string, string>) => /* pure */;
export const normalize = (src: string, dst: string) =>
  writeFileSync(dst, JSON.stringify(normalizeData(JSON.parse(readFileSync(src, "utf8")))));
```

What remains: ten file tests become one parametrized test over ten dicts; the shell has none. A
shell with an `if`, `for` or `try` is not a shell yet: extract that too.

**2. Directory crawler.** Recognise: a tree built in `tmp_path` (`a/b/c.txt`, `a/skip.tmp`) to test
a filter, sort or path mapping. Take paths, not a root; the one `rglob` stays in the shell.

```python
def select_stale(paths: Iterable[PurePath]) -> list[PurePath]:
    return [p for p in paths if p.suffix == ".bak" and not p.name.startswith("keep_")]


# test: select_stale([PurePosixPath("a/x.bak"), PurePosixPath("a/keep_y.bak")])
```

```ts
import { posix } from "node:path"; // path math on strings, no disk
export const selectStale = (paths: string[]) =>
  paths.filter((p) => posix.extname(p) === ".bak" && !posix.basename(p).startsWith("keep_"));
```

**3. The repository boundary.** Owner, 2026-12-13: "Recommending :memory: SQLite or BytesIO
Parquet still encourages agents to wire an infrastructure engine into unit tests, which is just a
faster version of the same coupling problem." Recognise: a test creates tables and inserts rows
(in `tmp_path`, `":memory:"` or a `BytesIO` Parquet) to call a function that mixes SQL with
business math. Business logic takes domain objects; a workflow that must fetch takes a port.

```python
# before: schema, inserts and SQL just to test the arithmetic
def test_overdue():
    con = sqlite3.connect(":memory:")
    con.executescript(DDL)
    con.execute("INSERT ...")
    assert overdue_total(con, as_of) == 30


# after: pure function over domain objects; a fake repository for the fetching workflow
def overdue_total(invoices: list[Invoice], as_of: date) -> int: ...


class InvoiceRepo(Protocol):
    def open_invoices(self) -> list[Invoice]: ...


class FakeInvoiceRepo:  # a list behind the same Protocol
    def __init__(self, invoices):
        self._invoices = invoices

    def open_invoices(self):
        return list(self._invoices)
```

```ts
interface InvoiceRepo { openInvoices(): Invoice[] }
const fake = (invoices: Invoice[]): InvoiceRepo => ({ openInvoices: () => invoices });
```

`":memory:"` SQLite/DuckDB, `better-sqlite3`, and `io.BytesIO` Parquet/Arrow belong only in the
adapter's one contract test (`SqliteInvoiceRepo`: the SQL, the row mapping, the schema from the
production DDL). Filtering, pricing, state transitions and formatting never go through one.

**4. Config and fixture files.** Recognise: a `.env`, `.yaml` or `.toml` written per test to flip
one flag. Build the typed config in the test (`AppConfig(retries=3)`). One parser test passes a
string to `tomllib.loads` or `yaml.safe_load`. Never write a temp file to diff two strings.

**5. Subprocess wrapper.** Recognise: real `git`, `tar` or a binary run in a temp repo to check
command building, exit codes or output parsing. Make the builder and parser pure
(`parse_status(stdout: str)`), test them on fixture strings, inject the runner (a seam) for error
paths, and keep at most one or two smoke tests on the real binary, in the slow tier.

## Delete, then consolidate

A test that only shows `write_text` writes, `shutil.copy` copies, `json.dump` makes JSON, or that
an unbranched shell calls its core, tests the standard library: delete it. A test that passes a
`Path` only so the code can `.read_text()` it is a path-obsessed function: change the function.
Expect 30-40% fewer tests after a package is burned down. Disk guarantees (atomic rename, fsync,
links) are not ours to test; error paths (ENOSPC, EACCES, a failed rename) raise synthetic errors
through the seam.

## When `tmp_path` is legitimate

Only where the code crosses into the kernel or C and cannot be handed data:

- a child process that reads or writes files (`git`, `ffmpeg`, a compiler);
- a C or Rust library that opens a path itself where an adapter contract test on `:memory:` or a buffer cannot serve (SQLite
  WAL on a file path, `numpy.memmap`, Pillow decoding a path, a pyarrow dataset directory);
- kernel semantics the repo owns: advisory locks, symlinks and hard links, permissions,
  watcher events, atomic rename across directories.

One or two such tests per boundary, tiny fixtures, the package's one cleaning helper
([test-temp-folders](../../test-temp-folders/SKILL.md)), marked `disk_io` (the disk guard caps it with `disk_io_max`); `slow` is no way around it.

## Fake file systems are quarantine

Use `pyfakefs` (the `fs` fixture, scoped to the test) or `memfs` only for legacy code whose I/O is
tangled with state and cannot be untangled in this change. Mark it where it is used:

```python
def test_archive_config(fs):  # TODO(test-burndown): extract pure logic, drop pyfakefs
```

It never intercepts C libraries (a path given to `sqlite3` or `pyarrow` hits the real disk). A
fake file system is a step in a burndown, not where a test ends.

## Procedure for one file-writing test

1. Name what is on disk and why: input fixture, output, a database, a tree, a config, a child.
2. Match one of the five patterns; refactor the code, not only the test.
3. Move every branch and edge case to the pure core; delete the tests of the stdlib and of the
   unbranched shell; collapse near-duplicates into one parametrized test.
4. If something real remains, find the lowest rung that serves it (see the ladder), and say in
   the test's docstring or comment which blocker put it there.
5. Remove the test's entry from the disk guard's baseline (vibes-repo
   `261213-tests-rarely-write-files`); a stale entry is reported.
