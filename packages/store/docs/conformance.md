# The conformance suite

`vibes_store.testing` holds what every store must do, as functions a store's own tests call with
its backend:

- `testing.catalog(make, sample=None)`: registers once, refuses a different manifest for a published version,
  keeps the manifest whole, lists versions in order, retires without forgetting, backs a pin.
  A store whose catalog is keyed by its own domain passes `sample(n)`, its n-th valid manifest.
- `testing.versions(root)`: written whole or not at all, never rewritten, damage is loud, copies
  are verified.

The library's own tests run both against `SQLiteCatalog` and `write_version`.
