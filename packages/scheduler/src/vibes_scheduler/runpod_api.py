"""RunPod's REST API, version 2 (https://api.runpod.io/v2/openapi.json, read 2026-12-25): the five
calls a booking needs, and nothing else.

The key is read from `RUNPOD_API_KEY` at each call. It is never written, printed, sent to a pod or
followed to another address (a redirect is an error). `api` is module state: tests swap it.
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from .log import die

URL = "https://api.runpod.io/v2"
KEY = "RUNPOD_API_KEY"
TIMEOUT_S = 30


class ApiError(Exception):
    """A call RunPod refused (`status`) or that never reached it (status 0)."""

    def __init__(self, status: int, text: str) -> None:
        super().__init__(f"RunPod says {status}: {text}" if status else f"RunPod: {text}")
        self.status = status


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_: Any, **__: Any) -> None:
        return None


def key() -> str:
    value = os.environ.get(KEY, "").strip()
    if not value:
        die(
            f"no {KEY} in the environment: a RunPod host needs the owner's API key "
            '(docs/runpod.md, "What the owner gives"); it is never kept in a file here'
        )
    return value


def _detail(body: bytes) -> str:
    """What an error body says: RunPod sends `title`, `detail` and sometimes `errors`."""
    try:
        said = json.loads(body)
        words = [said.get("detail") or said.get("title") or "", *(said.get("errors") or [])]
    except (ValueError, AttributeError):
        return body[:200].decode(errors="replace")
    return "; ".join(str(w) for w in words if w)[:400]


class Api:
    def call(
        self, method: str, path: str, body: dict[str, Any] | None = None, once: str | None = None
    ) -> dict[str, Any]:
        head = {"Authorization": f"Bearer {key()}", "Accept": "application/json"}
        if body is not None:
            head["Content-Type"] = "application/json"
        if once:
            head["Idempotency-Key"] = once
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(URL + path, data=data, headers=head, method=method)
        try:
            with urllib.request.build_opener(_NoRedirect).open(req, timeout=TIMEOUT_S) as got:
                text = got.read()
        except urllib.error.HTTPError as e:
            raise ApiError(e.code, _detail(e.read())) from None
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            raise ApiError(0, f"no answer ({getattr(e, 'reason', e)})") from None
        return json.loads(text) if text.strip() else {}

    def card(self, gpu: str, cloud: str) -> dict[str, Any]:
        """One GPU type: `price.<cloud>` in dollars an hour, `availability` (stock) and `<cloud>`,
        which is false where that price is only a placeholder."""
        asked = urllib.parse.urlencode(
            {"include": "AVAILABILITY", "product": "POD", "cloud": cloud.upper()}
        )
        return self.call("GET", f"/catalog/gpus/{urllib.parse.quote(gpu, safe='')}?{asked}")

    def create(self, body: dict[str, Any], once: str) -> dict[str, Any]:
        """Book a pod. ONCE makes a retry after a lost answer return the same pod."""
        return self.call("POST", "/pods", body, once)

    def pod(self, pod_id: str) -> dict[str, Any] | None:
        """The pod, or None when RunPod no longer has it."""
        try:
            return self.call("GET", f"/pods/{urllib.parse.quote(pod_id, safe='')}")
        except ApiError as e:
            if e.status == 404:
                return None
            raise

    def pods(self) -> list[dict[str, Any]]:
        found: list[dict[str, Any]] = []
        cursor = ""
        while True:
            more = {"cursor": cursor} if cursor else {}
            got = self.call("GET", f"/pods?{urllib.parse.urlencode({'limit': 1000, **more})}")
            found += got.get("pods") or []
            page = got.get("pagination") or {}
            cursor = str(page.get("nextCursor") or "")
            if not page.get("hasNextPage") or not cursor:
                return found

    def delete(self, pod_id: str) -> None:
        """End the pod for good. One that is gone already is ended."""
        try:
            self.call("DELETE", f"/pods/{urllib.parse.quote(pod_id, safe='')}")
        except ApiError as e:
            if e.status != 404:
                raise


api = Api()
