"""Read one Drive file by its id with a service-account key: the read-only route for a VM
(docs/drive.md#the-service-account-reader). Kept apart from `vibes_store.drive` on purpose: it
never writes, it needs Google's client (`google-auth` with `requests`, imported only when used,
installed by the job that reads), and it addresses files by id, not by path.

A service account cannot create files in My Drive (403 storageQuotaExceeded, measured on Colab
2026-12-18), though it can overwrite files the owner made; writes go through a mount or rclone.
Ported from football-scans' `ocr_paddle.drive` (on 2026-12-15 two Colab VMs died minutes after
rclone started reading Drive; this path read a 33 MB file in 12 s and the VM stayed up).
"""

from __future__ import annotations

import hashlib
import importlib
import os
import shutil
from pathlib import Path
from typing import Any

SCOPES = ["https://www.googleapis.com/auth/drive.readonly"]
MEDIA_URL = "https://www.googleapis.com/drive/v3/files/{}?alt=media&supportsAllDrives=true"
KEY_VAR = "GOOGLE_APPLICATION_CREDENTIALS"


class ServiceAccountReader:
    """Download Drive files by id with the key at `key` (default: `$GOOGLE_APPLICATION_CREDENTIALS`,
    a read-only service account the owner shared one folder with)."""

    def __init__(self, key: str | Path | None = None, *, session: Any = None) -> None:
        self.key = str(key or os.environ.get(KEY_VAR) or "")
        self._session = session

    def session(self) -> Any:
        if self._session is None:
            if not self.key or not Path(self.key).exists():
                raise OSError(f"no service-account key file (set {KEY_VAR})")
            # by name: google-auth is the reading job's dependency, not this package's
            transport = importlib.import_module("google.auth.transport.requests")
            service_account = importlib.import_module("google.oauth2.service_account")
            creds = service_account.Credentials.from_service_account_file(self.key, scopes=SCOPES)
            self._session = transport.AuthorizedSession(creds)
        return self._session

    def download(self, file_id: str, out: Path, *, md5: str | None = None) -> None:
        """Stream the file's bytes to `out` (written under a temporary name, then renamed); with
        `md5`, a mismatch raises and leaves nothing at `out`."""
        tmp = out.with_name(f".{out.name}.tmp-{os.getpid()}")
        try:
            url = MEDIA_URL.format(file_id)
            with self.session().get(url, stream=True, timeout=120) as response:
                if response.status_code != 200:
                    raise OSError(f"Drive answered {response.status_code} for {file_id}")
                response.raw.decode_content = True
                with tmp.open("wb") as f:
                    shutil.copyfileobj(response.raw, f, 1 << 20)
            if md5 is not None and md5_of(tmp) != md5:
                raise OSError(f"{file_id}: md5 differs from {md5}")
            os.replace(tmp, out)
        finally:
            tmp.unlink(missing_ok=True)


def md5_of(path: Path) -> str:
    """Drive's own checksum of a file (not for security)."""
    digest = hashlib.md5()  # noqa: S324
    with path.open("rb") as f:
        while chunk := f.read(1 << 20):
            digest.update(chunk)
    return digest.hexdigest()
