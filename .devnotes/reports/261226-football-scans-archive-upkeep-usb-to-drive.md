---
repo: football-scans
skills: [archive-upkeep, disk-upkeep, google-drive]
agent: Opus 5.6, working agent
date: 2026-12-26
---

Moving football-scans and tecmo off a USB archive onto Google Drive, with `.archive` turned into a
4 GiB cache of it, and getting both project folders down towards 10 GiB on the Mac.

## Friction

- **"Everything planned is on Drive" was true and still wrong, twice.** The plan came from searching
  code for full paths. It missed layers that registries name, then corpus releases whose folder name is
  joined when the program runs (`f"corpus-release-{date}-{version}"`). Other sessions found both gaps.
  What worked: list every USB folder absent from Drive, then look for its **last name part**, any
  12-character id in it, and its version, in all tracked code and JSON; read each hit by hand.
- **A partial copy looked whole.** One corpus release on USB was a partial pull. Its `asset.json` said
  PARTIAL, its name did not. The full one was on the 5090.
- **A product without its inputs is refused.** Readers check the hashes of what a product was built
  from, so filing or fetching one product brings an error about another.
- **Name and size are not proof.** Several folders matched on both and differed by md5.
- **Switching `.archive` to a cache broke checks that meant "is the drive mounted?"**: they looked for
  any folder there, found an empty cache, and some tools then skipped work without an error.
- **Folders with links in them cannot be filed**, and links between folders keep each other from being
  deleted. They need a person to look; three finished tecmo folders are still waiting for that.
- **`.local/` paths have no cache entry**, so `evict` never frees them. Filing one is half a cleanup.

## Suggested polish

- `archive-upkeep`: a "moving an archive" reference with the name sweep above as a required step, run
  before the word "complete": compare the whole listing with the plan, and publish what stays behind.
- `archive-upkeep`: before filing a release, read its `asset.json` for PARTIAL and take its inputs too.
- `code-organization` or `vibes-store`: an error for missing data names the exact `fetch` command for
  the exact folder. A reader that says "fetch the project folder" costs gigabytes.
- `disk-upkeep`: fetch what daily readers open before the first eviction, or the first morning is a
  string of errors.
- `local-upkeep`: a generic folder name (`pages`, `out`) counts as named by code. That is safe, but slow:
  96 small folders took 45 minutes in one night until they were filed together (repo-doctor, 12-26).
