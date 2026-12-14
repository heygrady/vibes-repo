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

Refined the same day, the principle is London-school interaction testing with **only mock types
you own** (Freeman and Pryce, _Growing Object-Oriented Software, Guided by Tests_, ch. 8;
Fowler, "Mocks Aren't Stubs"). Wrap the resource in a thin adapter of ours whose interface
speaks the domain (`publish(name, payload)`, `archive(name)`, `run_git(args)`), never os flags.
Orchestration tests inject `Mock(spec=Port)` (TS: a typed spy implementing the interface) and
assert the call sequence, the arguments and how the result or error is handled. The real adapter
(`Path.write_bytes`, `shutil.move`) is a few lines with no business logic and has no unit test.

Never patch `builtins.open`, `os`, `shutil`, `pathlib.Path`, `subprocess` or Node's
`fs`/`child_process` directly, with or without a seam:

1. You test implementation, not intent: `shutil.move` becoming `os.replace` breaks the test
   though the contract (move the file) did not change.
2. Stdlib contracts are wide and leaky (`open`'s flags, encoding, context manager).
3. Patching `builtins.open` or `pathlib.Path` is globally brittle: it intercepts pytest and
   imports.

Code without a seam gets one (extract the port) before it gets a test. Plain use (read a file,
write a file) has no policy, so no test. Nothing here asserts that the disk did something.

```python
# before: a real file, a real move, read back
def test_release_build(tmp_path):
    release_build(tmp_path, "v1")
    assert (tmp_path / "published" / "v1.bin").exists()


# after: our port speaks the domain; the test injects a Mock of it
class ArtifactStorage(Protocol):
    def publish(self, name: str, payload: bytes) -> None: ...
    def archive(self, name: str) -> None: ...


def release_build(storage: ArtifactStorage, name: str, payload: bytes) -> str:
    storage.publish(name, payload)
    storage.archive(name)  # our policy: publish first, archive after
    return name


def test_release_build_publishes_then_archives():
    storage = Mock(spec=ArtifactStorage)
    assert release_build(storage, "v1", b"x") == "v1"
    assert storage.mock_calls == [call.publish("v1", b"x"), call.archive("v1")]


# the real adapter: a few lines, no business logic, no test
class DiskStorage:
    def publish(self, name, payload):
        (self.root / name).write_bytes(payload)

    def archive(self, name):
        shutil.move(self.root / name, self.archive_root / name)
```

```ts
// a Git port in domain terms (not an argv runner shaped like child_process)
interface Git {
  commit(message: string): Promise<string>;
  push(branch: string): Promise<void>;
}

test("ship commits then pushes the branch", async () => {
  const calls: string[] = [];
  const git: Git = {
    commit: async (m) => (calls.push(`commit ${m}`), "abc123"),
    push: async (b) => void calls.push(`push ${b}`),
  };
  await ship(git, "msg", "docs/x");
  expect(calls).toEqual(["commit msg", "push docs/x"]);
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
Freeman and Pryce, *Growing Object-Oriented Software, Guided by Tests*, ch. 8 (only mock types you own); Fowler, "Mocks Aren't Stubs". Cockburn, hexagonal architecture (ports and adapters: test behind the port). Google test sizes
(small tests: no file system, no network, no process, no sleep).
