# Zero infrastructure in tests

Owner, 2026-12-13, the decision: "Do not write tests that touch a filesystem, a database, a
network, or a subprocess. If you think your test needs real infrastructure (or even a simulated
infrastructure engine like pyfakefs, memfs, or sqlite3(":memory:")), you are almost certainly
wrong. Any test heavy enough to require real infrastructure is too slow to run continuously,
which means nobody will run it, which means there is no point in writing it. Delete it instead."
And: "if you think you need real infrastructure in your test you are almost certainly wrong."

There is one rule and no exception list: a list of exceptions is a checklist of excuses. No
`@pytest.mark.slow`, no `disk_io`, no `:memory:` SQLite or DuckDB, no `BytesIO` serialization
engine, no `pyfakefs` or `memfs`, no `tmp_path`, no RAM disk. You have explicit permission to
delete. Three moves are approved; everything else is deletion.

## 1. Pass values, not addresses

Split a function that does I/O in two. The **decision core** takes plain data (`str`, `bytes`,
`dict`, lists, dataclasses, TS objects) and returns plain data; test it thoroughly. The **I/O
shell** reads, calls the core and writes, in 1-3 unbranched lines; it gets no test. A shell with
an `if`, `for` or `try` is not a shell yet: extract that too.

```python
# before: a file test, a tmp_path, a written input, a read output
def test_normalize(tmp_path):
    (tmp_path / "in.json").write_text('{"A": " x "}')
    normalize(tmp_path / "in.json", tmp_path / "out.json")
    assert json.loads((tmp_path / "out.json").read_text()) == {"a": "x"}


# after: the core takes and returns data; the shell has no test
def normalize_data(raw: dict[str, str]) -> dict[str, str]:
    return {k.lower(): v.strip() for k, v in raw.items() if v}


@pytest.mark.parametrize("raw,want", [({"A": " x "}, {"a": "x"}), ({"A": ""}, {})])
def test_normalize_data(raw, want):
    assert normalize_data(raw) == want


def normalize(src: Path, dst: Path) -> None:  # shell: no branch, no test
    dst.write_text(json.dumps(normalize_data(json.loads(src.read_text()))))
```

```ts
// before: mkdtemp, writeFileSync, normalize(path), readFileSync, expect
// after: the core is pure; the shell is one line with no test
export const normalizeData = (raw: Record<string, string>) => /* pure */;
export const normalize = (src: string, dst: string) =>
  writeFileSync(dst, JSON.stringify(normalizeData(JSON.parse(readFileSync(src, "utf8")))));

test.each([[{ A: " x " }, { a: "x" }]])("normalizeData %j", (raw, want) =>
  expect(normalizeData(raw)).toEqual(want));
```

A function that takes a `Path` only to read it should take the text. A crawler takes the list of
paths and decides, not a tree built on disk. A config file written per flag becomes the config
object. A subprocess's output becomes a string the parser takes.

## 2. Fake at your own boundary, never the driver's

When a workflow reads and writes state mid-run, name what the app needs in domain terms: a tiny
`Protocol` (Python) or `interface` (TypeScript), and in the test a fake wrapping a plain `dict`
or `Map`.

```python
class UserStore(Protocol):
    def get(self, id: str) -> User | None: ...
    def put(self, user: User) -> None: ...


class DictStore:  # the test fake: a dict, nothing else
    def __init__(self, users: dict[str, User]):
        self.users = users

    def get(self, id):
        return self.users.get(id)

    def put(self, user):
        self.users[user.id] = user


def test_rename_keeps_other_users():
    store = DictStore({"1": User("1", "a"), "2": User("2", "b")})
    rename(store, "1", "z")
    assert store.users == {"1": User("1", "z"), "2": User("2", "b")}
```

```ts
interface UserStore { get(id: string): User | undefined; put(u: User): void }
const fake = (m = new Map<string, User>()): UserStore => ({
  get: (id) => m.get(id),
  put: (u) => void m.set(u.id, u),
});
```

Forbidden: mocking `open`, `pathlib`, `fs`, `subprocess.run` or a database driver
(`cursor.execute`); `:memory:` databases; `pyfakefs`, `memfs`. They are the engine again, only
smaller. The real adapter behind your interface is a shell, so it gets no test.

## 3. Delete the test

After extracting the logic, delete what is left. Delete:

- the remaining file, database, network and subprocess tests;
- any test that only asserts a file was written, copied, moved or deleted (that tests the
  standard library or the disk, not our rules);
- duplicates: consolidate into one parametrized in-memory test;
- any test you are tempted to mark `slow` or `skip`. If it is too slow to run on every commit it
  should not exist; real data, a real model or speed is a command (an eval, a validation command,
  a benchmark: [tiers.md](tiers.md), Not a test), not a test.

Atomic rename, fsync, locks, links and permissions are not tested; the disk's guarantees are not
ours. An error path is covered by a fake that raises (`OSError` with ENOSPC) through your own
interface.

## Sources

Feathers, *Working Effectively with Legacy Code* (a test that touches the file system or network
is not a unit test; seams). Bernhardt, "Boundaries" (functional core, imperative shell).
Khorikov, *Unit Testing Principles, Practices, and Patterns* (out-of-process dependencies; do not
test trivial shells). Percival and Gregory, *Architecture Patterns with Python* (Cosmic Python:
ch. 3 abstractions, fakes for the Repository). Martin, *Clean Architecture* (the boundary).
Cockburn, hexagonal architecture (ports and adapters: test behind the port). Google test sizes
(small tests: no file system, no network, no process, no sleep).
