/** The CLI of a `py-store`: the routes and the three commands (placeholders: `py-store-src.ts`). */

const CLI = String.raw`"""The @leaf@ command line: the routes, one module per command (cli-feature skill)."""

from cyclopts import App

import @module@

app = App(name="@leaf@", help=@module@.__doc__)
app.command("@module@.commands.status:status", name="status", help="What the store holds.")
app.command(
    "@module@.commands.verify:verify",
    name="verify",
    help="Check every published version against its manifest (read only).",
)
app.command(
    "@module@.commands.publish:publish",
    name="publish",
    help="Publish a dataset as the next version in the store.",
)


def main() -> None:
    """The @leaf@ script: exit codes 0 ok, 1 failure, 2 usage."""
    app()


if __name__ == "__main__":
    main()
`;

const SUPPORT = String.raw`"""What the commands share: the store they open and the one-line messages on stderr."""

import sys
from pathlib import Path

from @module@.store import Store, open_store


class Failure(Exception):  # noqa: N818 - a command's expected failure: one line, exit 1
    """Something the command cannot do, said in one line."""


def say(message: str) -> None:
    print(f"@leaf@: {message}", file=sys.stderr, flush=True)


def open_existing(root: Path | None) -> Store:
    """The store at root, which must exist: read-only commands never create one."""
    try:
        return open_store(root, create=False)
    except FileNotFoundError as error:
        raise Failure(str(error)) from error
`;

const STATUS = String.raw`"""@leaf@ status: what the store holds per dataset, from the catalog."""

import json
from pathlib import Path
from typing import Annotated

from cyclopts import Parameter

from @module@.commands.support import Failure, open_existing, say


def status(
    *,
    root: Path | None = None,
    as_json: Annotated[bool, Parameter(name="--json")] = False,
) -> int:
    """Report the published versions, files, bytes and rows per dataset. Exits 0 (it is a report;
    a missing store reports nothing held). Reads only.

    Parameters
    ----------
    root
        The store's folder (default: .local/data/@leaf@ under the current folder).
    as_json
        Print the report as one JSON document.
    """
    try:
        store = open_existing(root)
    except Failure as error:
        say(f"{error}: nothing held")
        holdings = []
    else:
        holdings = store.status()
        store.close()
    if as_json:
        print(json.dumps({"datasets": [vars(h) for h in holdings]}))
        return 0
    for h in holdings:
        print(f"{h.dataset:12} {h.versions:>3} versions {h.files:>3} files {h.bytes:>9,} bytes")
    return 0
`;

const VERIFY = String.raw`"""@leaf@ verify: each published version against its manifest and the catalog sha (read only)."""

import json
from pathlib import Path
from typing import Annotated

from cyclopts import Parameter

from @module@.commands.support import Failure, open_existing, say


def verify(
    *,
    root: Path | None = None,
    as_json: Annotated[bool, Parameter(name="--json")] = False,
) -> int:
    """Check each published version: its files exist and match the manifest, and the manifest
    matches the catalog's sha256. Exits 1 if any is damaged or there is no store. Never modifies
    anything.

    Parameters
    ----------
    root
        The store's folder (default: .local/data/@leaf@ under the current folder).
    as_json
        Print the report as one JSON document.
    """
    try:
        store = open_existing(root)
    except Failure as error:
        say(str(error))
        return 1
    report = store.verify()
    store.close()
    if as_json:
        print(json.dumps({"checked": report.checked, "damaged": report.damaged}))
    else:
        print(f"{report.checked} versions checked")
        print("\n".join(report.damaged) or "ok: nothing missing or altered")
    return 1 if report.damaged else 0
`;

const PUBLISH = String.raw`"""@leaf@ publish: a dataset as the next version in the store. Explicit; a read never does it."""

import json
from pathlib import Path
from typing import Annotated

import pyarrow.parquet as pq
from cyclopts import Parameter
from vibes_store import StoreError

from @module@.commands.support import say
from @module@.datasets import READINGS
from @module@.store import open_store
from @module@.toy import PRODUCTS, sample


def publish(
    dataset: str = READINGS,
    *,
    source: Path | None = None,
    root: Path | None = None,
    as_json: Annotated[bool, Parameter(name="--json")] = False,
) -> int:
    """Write the next version of a dataset through the store: checked against its product,
    written whole, then registered. Exits 1 when the write is refused. There is no remote
    tier: the version lands in the local store (docs/run.md).

    Parameters
    ----------
    dataset
        Which dataset to publish.
    source
        A Parquet file with the dataset's rows (default: the toy sample).
    root
        The store's folder (default: .local/data/@leaf@ under the current folder).
    as_json
        Print the published version as one JSON document.
    """
    product = PRODUCTS.get(dataset)
    if product is None:
        say(f"no source declares dataset {dataset!r} (known: {', '.join(PRODUCTS)})")
        return 1
    try:
        table = sample() if source is None else pq.read_table(source)
    except (OSError, ValueError) as error:
        say(f"cannot read {source}: {error}")
        return 1
    store = open_store(root)
    try:
        entry = store.write(product, table)
    except StoreError as error:
        say(f"refused: {error}")
        return 1
    finally:
        store.close()
    mf = entry.manifest
    rows = sum(f.rows or 0 for f in mf.files)
    if as_json:
        found = {"dataset": mf.dataset, "version": mf.version, "location": entry.location}
        print(json.dumps({**found, "files": len(mf.files), "rows": rows}))
    else:
        print(f"published {mf.dataset} {mf.version}: {len(mf.files)} files, {rows} rows")
    return 0
`;

export const CLI_FILES: Record<string, string> = {
  "cli.py": CLI,
  "commands/support.py": SUPPORT,
  "commands/status.py": STATUS,
  "commands/verify.py": VERIFY,
  "commands/publish.py": PUBLISH,
};
