# Homes: where each product lives, declared once

`vibes_store.homes` reads one file per repo, `storage/homes.json`, that says for each product
where its **record** is, where its **mirrors** are, and which copy each **machine** reads. Code
asks `home(name)` for the folder; it never builds a product path from a hard-coded root, and
there is no fallback: a product with no reading on this machine raises, naming the file.

Policy about a folder (designation, budget, lease, verified copies) stays in its `asset.json`
(`disk-upkeep`); homes.json is only the map.

## The file

```json
{
  "volumes": {
    "archive": { "mac": ".archive" },
    "gdrive": { "rclone": "gdrive:", "colab": "/content/drive/MyDrive/projects/<repo>" }
  },
  "products": {
    "media-guides-ocr": {
      "record": "gdrive:media-guides-ocr",
      "mirrors": ["archive:media-guides-ocr"],
      "read": { "mac": "archive:media-guides-ocr", "colab": "gdrive:media-guides-ocr" }
    }
  }
}
```

- **volumes**: a storage volume (ADR 0005) and its folder on each machine that has it: a path
  relative to the repo, a `~` path, or an absolute path for a fixed mount (Colab). A machine that
  does not have the volume is left out. `rclone` (optional) names its remote, for tools on a
  machine that reaches it without a mount (mirror keeping).
- **products**: `record` and `mirrors` are `<volume>:<path>` refs; `read` maps a machine to the
  ref it reads, which must be the record or a mirror. A machine missing from `read` has no reading.
- `$comment` keys are allowed at the top, on a volume and on a product.

## `cache`

An optional top-level key declares the repo's fetch cache, the budgeted folder that `.archive`
readers read from: [cache.md](cache.md).

## Machines

`detect_machine()`: `VIBES_MACHINE` when set; else `colab` when `/content` exists and a `COLAB_*`
variable is set; else `mac` on darwin; else it raises (set `VIBES_MACHINE`, as a GPU host's job
environment does).

## API

- `home(name, *, repo=None, machine=None) -> Path`: the folder to read on this machine. Raises
  `HomesError` for an unknown product, a product with no reading on the machine, or a volume not
  on it.
- `record(name) -> Ref`, `mirrors(name) -> tuple[Ref, ...]` (`Ref(volume, path)`, `str()` is
  `volume:path`).
- `check(repo=None) -> list[str]`: what is wrong (unknown volumes, a reading on a volume the
  machine does not have, a reading that is neither the record nor a mirror, a record listed as a
  mirror, a malformed file); empty when sound. `python -m vibes_store.homes check [repo]` exits 1
  on any problem; `python -m vibes_store.homes home <name> [repo]` prints the folder.
- `Homes.load(repo)` for repeated lookups; `repo=None` finds the nearest folder at or above the
  working folder holding `storage/homes.json`. Packages pass their repo root explicitly.

Environment variables a package kept from before (`MEDIA_GUIDES_ARCHIVE`) are test overrides
only, read before `home()`; they are not a second declared source.

## Not yet

Keeping the mirrors (copy record to mirror, check parity) belongs to the storage doctor; homes.json
is the list it will keep. The scheduler's storage doctor does not read it yet.
