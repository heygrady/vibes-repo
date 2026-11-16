"""Console lines every launcher command prints: a timestamped say, and a die that exits 1."""

from __future__ import annotations

import sys
import time
from typing import NoReturn


def say(msg: str) -> None:
    print(time.strftime("%H:%M:%S"), msg, flush=True)


def die(msg: str) -> NoReturn:
    print("error: " + msg, file=sys.stderr)
    sys.exit(1)
