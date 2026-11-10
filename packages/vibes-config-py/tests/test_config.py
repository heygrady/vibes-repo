"""Reading vibes.json and keeping the class names in step with the schema (docs/no-op.md)."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest
from vibes_config import (
    CLASSES,
    declared_brands,
    declared_environments,
    find_vibes_config,
    read_vibes_config,
)

SCHEMA = Path(__file__).resolve().parents[2] / "vibes-config" / "vibes.schema.json"


def test_classes_match_the_schema() -> None:
    patterns = json.loads(SCHEMA.read_text())["properties"]["environments"]["patternProperties"]
    keys = [m.group(1) for p in patterns if (m := re.match(r"^\^(\w+)", p))]
    assert tuple(keys) == CLASSES


def test_reads_and_finds_upward(tmp_path: Path) -> None:
    (tmp_path / "vibes.json").write_text(json.dumps({"environments": {"worker:5090": {}}}))
    nested = tmp_path / "tools" / "x"
    nested.mkdir(parents=True)
    config = find_vibes_config(nested)
    assert config is not None
    assert [d.env.name for d in declared_environments(config)] == ["5090"]
    assert read_vibes_config(tmp_path / "tools") is None


def test_bad_json_raises(tmp_path: Path) -> None:
    (tmp_path / "vibes.json").write_text("{")
    with pytest.raises(ValueError, match="not JSON"):
        read_vibes_config(tmp_path)


def test_brands_match_the_schema_and_read() -> None:
    brands = json.loads(SCHEMA.read_text())["$defs"]["brands"]
    assert brands["type"] == "array"
    assert brands["items"]["type"] == "string"
    assert declared_brands({"brands": ["@heygrady/vibes-model-brand", ""]}) == [
        "@heygrady/vibes-model-brand"
    ]
    assert declared_brands({"environments": {}}) == []
