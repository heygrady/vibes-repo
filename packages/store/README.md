# store

The vibes data store policy in code, for every vibes repo's store package (`vibes-store` skill).

## What's here

- `vibes_store.manifest`: the dataset manifest: `Manifest`, `Code`, `Input`, `FileEntry`;
  `write` (once, temp then rename), `read` (strict), `is_current`, `verify`, `describe`, `now`.

How it works: [docs/manifest.md](docs/manifest.md).
