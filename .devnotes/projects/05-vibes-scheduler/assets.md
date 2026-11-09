# Asset sync policy

Every input a job reads and every output it makes is an **asset**: a named thing with one home,
a version, a manifest and a sync rule per target. The existing rules hold and this builds on
them:
- the archive is the record; internal-disk copies are caches;
- Hugging Face holds model weights and label datasets only, private, one model repo and one
  dataset repo per model, a tag per version (`model-package` skill);
- embeddings and other vector or layer products never go to HF;
- verify a copy before deleting its source; an unmounted drive is a blocker, never a reason to
  write elsewhere (toolchain skill, `references/storage.md`).

## The asset record

One row per asset in the owner repo's `vibes.json` `assets` (proposed):

```jsonc
"assets": {
  "corpus": {
    "owner": "tecmo-super-bowl",           // who may change it
    "home": ".archive/corpus",             // the record
    "kind": "large",                       // large | dataset | generated | cache
    "manifest": "MANIFEST.sha256",         // per file: sha256, size; its digest is the version
    "replicas": { "worker:5090": "~/gpu-jobs/assets/tecmo-super-bowl/corpus/<version>" },
    "origin": "archive.org",               // optional public source (cloud targets fetch from it)
    "docs": "..."
  }
}
```

A **version** is a date or semver the owner repo already uses (`v6.1`,
`core-block-vectors-2026-11-07`) or, for an asset that has none, the first 12 hex of its
manifest's sha256. A replica is a directory named by version, so two versions can sit side by
side during a move, and a job asks for one by name.

A **manifest** is `MANIFEST.sha256` at the asset root (`sha256  size  path` per line), the form
the embeddings products already use. Building one over the archive is slow (USB); it is built
once per version, on write, never per job.

## Large assets (the PDF corpus, keyed pages)

- **Home:** the archive. The corpus is tecmo's (`.archive/corpus` is a symlink into
  `tecmo-super-bowl/cache/pro-football-preview`, read-only to us); the assembled keyed issues
  are ours (`.archive/pages`).
- **Version:** the manifest digest. The corpus changes rarely (new acquisitions); each change is
  a new version.
- **Sync:** one-way rsync from the Mac to each replica, `--checksum` off (sizes and mtimes) for
  speed, then a verify against the manifest on the target; the replica's directory is renamed to
  its version only after the verify passes. Today's replica (2026-11-07, by hand, 180 sources and
  71 keyed issues, counts match the archive today) becomes version 1 once its manifest is
  checked.
- **Cloud:** fetch from the public origin (archive.org) with the manifest's sha256, as the Paddle
  pod jobs did, or mount a network volume holding the replica.
- **CI:** never. A committed fixture (one small source) stands in.

## Required datasets

Label datasets, training Parquet builds, embeddings products used as inputs, and block-store
snapshots.

| Asset | Home | Version | Remote | Sync to the 5090 |
| --- | --- | --- | --- | --- |
| Label ledgers and datasets (`.archive/labels/<model>`, `.archive/datasets/<model>`) | archive | dataset version (label-dataset skill) | HF private dataset repo, a tag per version | pull from HF at the tag (fast, no Mac in the path) |
| Model weights (`.archive/models/<model>/<version>`, `registry.json`) | archive | model version | HF private model repo, a tag per version | pull from HF into `shared/hf` |
| Embeddings products (`.archive/embeddings/<product>-<date>`) | archive | the dated folder name | none, ever | rsync from the archive by version |
| Block-store snapshot (new) | archive (`store-snapshots/blocks-<version>.sqlite` with its manifest) | date plus store schema version | none | rsync by version; jobs open it read-only |

**The block store is the big one** ([inventory.md](inventory.md) item 1). Proposed: a
**snapshot** is a read-only copy made with `VACUUM INTO` (consistent while the store is live,
compacted), written straight to the archive, with a manifest and the store's schema and layer
versions in a sidecar. Jobs that read the store read a snapshot by version; the Mac keeps the
live, writable store. That gives the 5090 the store without moving its writer, and gives the
archive a current backup (today's is from 2026-11-06). Who writes the store long-term is owner
decision 2.

## Generated assets

### Outputs coming back

- A job's outputs have a `home` on the archive, by version (`ocr/<run>`,
  `embeddings/<product>-<date>`, `models/<model>/<version>`).
- They are **pulled straight to the archive**, part by part as `DONE` appears, verified against
  the job's manifest. They do **not** stage on the Mac's internal disk (today: `download_to:
  .local/work/...`, then a copy to the archive, then a free: the 2026-11-07 embeddings run hit
  the 15 GiB floor this way). A small output (under about 1 GB) may stage in `.local/work` for
  the next local step.
- The target's copy is deleted after the verify, on a retention rule: proposed 7 days for
  `runs/` on the host, then `clean`. Today the host's football-scans `runs/` holds 34 GB.
- An output that a later job on the same target needs (embeddings feeding page-skip on the 5090)
  is also kept there as a replica of its new version, so it does not round-trip through the Mac.

### Caches

- **Target-local and rebuildable**: never synced, never the record. Keyed by input hash (the
  crop cache already is: `shared/crop-cache/v<CROP_VER>/`), so a stale entry cannot be read.
- **Each cache has a size cap and a prune command**, and a line in the target's README. On the
  5090 today: crop cache 217 GB, uv cache 30 GB, five venvs about 40 GB, HF 7.4 GB.
- **Local caches** follow the toolchain storage rules (`.local/cache/<source>/`, deleted by
  rebuild cost) and the disk floor.
- A hot SQLite cache (tecmo's Qwen3 store) is a cache only if it can be rebuilt in reasonable
  time; one that costs hours is a dataset and gets a snapshot rule like the block store.

## Who syncs, and when

- The **owner repo's** agent runs the sync (`assets push <name> --to worker:5090`, proposed),
  as a scheduled job: it reads the slow archive, so it gets a busy line like any heavy job.
- A job never syncs its own inputs mid-run. It refuses, naming the asset and the command, and
  the agent runs the sync first.
- Replicas of another repo's asset are read-only to us. The corpus replica on the host is
  tecmo's asset; football-scans may push it only under a shared host root the owner agrees to
  (owner decision 3).
