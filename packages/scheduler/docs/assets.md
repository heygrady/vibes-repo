# Assets: replicas by version

The record is the version on Drive, or the archive copy until it is published there; a **replica** on the host is a read-only, manifest-verified copy
of one version under the registry's `home`: `<home>/<name>/<version>/` with `MANIFEST.sha256` and
`VERIFIED`. A job names the replicas it reads (`"assets": {"corpus": "<version>"}`) and gets
`$ASSET_CORPUS`; the launcher refuses it when a replica is missing or unverified and mounts the
asset home read-only in containers.

```sh
vibes-scheduler assets manifest NAME [--version V]    # once per version, from the archive copy
vibes-scheduler assets push NAME --version V [--host H] [--from-version OLD]
vibes-scheduler assets publish NAME --version V [--host H]   # a host's verified replica to Drive
vibes-scheduler assets fetch NAME --version V [--host H]     # Drive to a verified replica
vibes-scheduler assets status [--host H]
```

## The asset record (the repo's registry, `assets.json`)

```jsonc
{
  "home": "<absolute path on the host>",     // replicas live at <home>/<name>/<version>/
  "manifests": ".archive/assets",            // repo-relative; <manifests>/<name>/<version>/MANIFEST.sha256
  "exclude": [".DS_Store", "._*"],           // file-name globs never hashed or sent
  "assets": {
    "corpus": {
      "source": ".archive/corpus",           // repo-relative; "${VERSION}" and "${FAMILY}" allowed
      "owner": "…", "kind": "…", "readers": "…", "note": "…",   // free text, the repo's
      "seed": "<host path>",                 // first push adopts this hand-made copy by hard links
      "include": ["folder-glob"],            // only these top-level folders
      "sqlite": "store.sqlite",              // pushable by changed pages with --from-version
      "layout": "family", "familyStrip": "-r\\d+$"   // source/<version minus the regex>/<version>
    }
  }
}
```

A **version** is a name the owner repo already uses or, for an asset with none, the first 12 hex
of its manifest's sha256. A manifest is `sha256  size  path` per line, sorted; it is built once per
version (slow on a USB archive), never per job, and a manifest that exists with other content is an
error: the source changed under a version. An asset whose `source` holds `${VERSION}` (a snapshot
folder per version) keeps its manifest beside the snapshot.

## A home on Drive

`<driveRoot>/assets/<name>/<version>/` holds the files and, written last, `MANIFEST.sha256`. A
version without its manifest does not count, and one that exists is never overwritten with other
content.

- `run` fetches a replica the host lacks, and only refuses the job when Drive has none either.
- `fetch` checks every file by sha256 before the replica is marked `VERIFIED`. Two jobs that need
  the same one share a download.
- `publish` sends the host's own replica, so nothing goes back through the Mac. It refuses more
  than 5,000 files: pack those first, Drive takes about two new files a second.
- The host needs `rclone_remote` in its `hosts.json` entry, or Colab's mount.

`push` is for a version that exists only on this machine. Then `publish` it from the host.

## Push and verify

`push` rsyncs into `<version>.partial/` (seeded from `seed` once), puts the manifest beside it,
then runs a Slurm CPU job on the host (`verify_script`): every manifest line must match and no
other file may exist; only then is the folder renamed to `<version>/`, made read-only and marked
`VERIFIED`. A failed verify keeps the partial for a rerun; a verified replica is never pushed
again. `--from-version` copies the old replica's `sqlite` file on the host and sends only the
changed pages with `sqlite3_rsync` (the host entry names its path as `sqlite3_rsync`); it is not
the routine path (football-scans measured it slower than a whole push from a USB origin).

What a replica's retention is, what is kept on the host and what counts as a cache stays with the
repo's storage policy; the scheduler writes an `asset.json` lease for pulled outputs when the repo
declares a `pullRecord`.
