"""The errors every store raises, so a reader can tell what went wrong in any repo."""


class StoreError(Exception):
    """Base of every vibes-store error."""


class ManifestError(StoreError, ValueError):
    """A manifest that is missing, malformed, or not this shape."""


class Published(StoreError, FileExistsError):
    """A version is already published there: published versions are never rewritten."""


class Damaged(StoreError):
    """A version's files do not match its manifest."""


class PinMissing(StoreError, LookupError):
    """A pinned version is not in the catalog, or its manifest sha differs."""


class SchemaUnknown(StoreError, ValueError):
    """A schema version this reader does not know."""
