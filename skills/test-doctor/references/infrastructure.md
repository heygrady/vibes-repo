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
delete. Four moves are approved; everything else is deletion. Nothing real ever runs in a test.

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

Forbidden: anything that actually performs the operation: `:memory:` databases, `pyfakefs`,
`memfs`, a mocked `open` or driver that hands data back to read. They are the engine again, only
smaller. The real adapter behind your interface is a shell, so it gets no test. (Asserting what
we passed to a call is move 3, not this.)

## 3. Assert our contract with a resource, never the resource

Owner, 2026-12-13: "if we did want these test it would be because they codify our standard
contract we make with that resource. Meaning, we would mock the FS because we _know_ what the
standard library does. The test is that _we_ are using it according to our policy. And if our
policy is not at all interesting then we don't need a test. But, if there's nuance or we want to
ensure this function continues to operate as expected then we're testing that something was
called with expected arguments. We would never let it complete the full operation, ever."

When our policy for a resource has nuance (the argv for git or ffmpeg, atomic write-then-rename
order, the lock taken before a write, the flags), swap the call at our seam for a recording fake
or mock and assert the calls and their order. The real call never runs. Prefer our own seam (an
injected runner, writer or store) to patching the standard library; patch only when the code has
no seam yet and the assertion is about our arguments. Plain use (read a file, write a file) has
no policy, so no test. Nothing here asserts that the disk did something.

```python
# before: a real file, a real rename, read back
def test_save_atomic(tmp_path):
    save_atomic(tmp_path / "out.json", b"{}")
    assert (tmp_path / "out.json").read_bytes() == b"{}"


# after: inject the writer, assert our order and names; nothing runs
def save_atomic(dst: str, data: bytes, fs: Fs) -> None:
    tmp = f"{dst}.tmp"
    fs.write(tmp, data)
    fs.replace(tmp, dst)  # our policy: write the temp name first, then replace


def test_save_atomic_writes_temp_then_replaces():
    fs = Mock()
    save_atomic("out.json", b"{}", fs)
    assert fs.mock_calls == [
        call.write("out.json.tmp", b"{}"),
        call.replace("out.json.tmp", "out.json"),
    ]
```

```ts
// a git wrapper: assert the argv we build, the injected runner never spawns
test("commit passes our flags", async () => {
  const run = vi.fn(async (_argv: string[]) => "");
  await gitCommit(run, "msg");
  expect(run).toHaveBeenCalledWith(["git", "commit", "--no-verify", "-m", "msg"]);
});
```

## 4. Delete the test

After extracting the logic, delete what is left. Delete:

- the remaining file, database, network and subprocess tests;
- any test that only asserts a file was written, copied, moved or deleted (that tests the
  standard library or the disk, not our rules);
- duplicates: consolidate into one parametrized in-memory test;
- any test you are tempted to mark `slow` or `skip`. If it is too slow to run on every commit it
  should not exist; real data, a real model or speed is a command (an eval, a validation command,
  a benchmark: [tiers.md](tiers.md), Not a test), not a test.

The disk's guarantees (atomic rename, fsync, locks, links, permissions) are not tested; only our
arguments to them are, under move 3, and only when our policy is interesting. An error path is covered by a fake that raises (`OSError` with ENOSPC) through your own
interface.

## Sources

Feathers, *Working Effectively with Legacy Code* (a test that touches the file system or network
is not a unit test; seams). Bernhardt, "Boundaries" (functional core, imperative shell).
Khorikov, *Unit Testing Principles, Practices, and Patterns* (out-of-process dependencies; do not
test trivial shells). Percival and Gregory, *Architecture Patterns with Python* (Cosmic Python:
ch. 3 abstractions, fakes for the Repository). Martin, *Clean Architecture* (the boundary).
Cockburn, hexagonal architecture (ports and adapters: test behind the port). Google test sizes
(small tests: no file system, no network, no process, no sleep).
