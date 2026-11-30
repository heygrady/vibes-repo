import { DOC_NOTE, fileIn, type PlannedFile, pyproject, type TemplateContext } from "./context.ts";

/** `foo-model` -> `Foo`: the output type's stem (the `-model` suffix is dropped). */
export function outputStem(leaf: string): string {
  const stem = leaf.replace(/-model$/, "") || leaf;
  return stem
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join("");
}

function init(ctx: TemplateContext, out: string): string {
  const m = ctx.module;
  return `"""${ctx.leaf}: ${ctx.description} Customers import from here, never from file paths."""

from ${m}.features import registry
from ${m}.features.contract import (
    CONTRACT_VERSION,
    MODEL,
    SERVICE,
    ${out},
    read_layer,
)

__all__ = ["CONTRACT_VERSION", "MODEL", "SERVICE", "${out}", "read_layer", "registry"]
`;
}

function contract(ctx: TemplateContext, out: string): string {
  return `"""The contract: what customers may rely on (docs/contract.md is the spec).

\`SERVICE\` is the service contract version customers read; a layer written for another one is
refused (\`ContractMismatch\`), never read. \`CONTRACT_VERSION\` moves with the output type.
"""

from dataclasses import dataclass
from pathlib import Path

from rig_core import layers

MODEL = "${ctx.leaf}"
SERVICE = "1"
CONTRACT_VERSION = "1"

ContractMismatch = layers.ContractMismatch
NoLayer = layers.NoLayer


@dataclass(frozen=True)
class ${out}:
    """One item's answer. Replace the fields with the model's real output."""

    item_id: str
    label: str
    score: float


@dataclass(frozen=True)
class Reads:
    """What the model reads: the upstream layers and versions it is written against."""

    layers: dict[str, str]  # layer name -> the version the model was built on
    max_chars: int | None = None  # a length limit on the input, when there is one


def read_layer(root: Path, release: str | None = None) -> layers.Layer:
    """The current version's layer at RELEASE, found through the registry (never a path).

    Raises \`ContractMismatch\` when the layer was written for another \`SERVICE\`, \`NoLayer\` when
    the registry has none that answers. Nothing falls back to another version or release.
    """
    return layers.current(root, MODEL, SERVICE, release)
`;
}

function registry(ctx: TemplateContext): string {
  return `"""The registry: every version, which one is current, and the backend contract for its assets
(docs/registry.md is the spec).

The version list, promotion and rollback are rig-core's registry (\`registry.json\` under the
storage root); this module is the customer-facing face of it. Assets (datasets, trained
weights, layers) live in tiers; \`AssetBackend\` is the contract a tier implements, \`Retention\`
what a tier keeps. Nothing here knows Hugging Face, a drive or a folder.
"""

from dataclasses import dataclass
from pathlib import Path
from typing import Protocol, runtime_checkable

from rig_core import layers, registry

from ${ctx.module}.features.contract import MODEL

KINDS = ("dataset", "weights", "layer")
TIERS = ("local", "archive", "remote")
# The weights guard (rig_core.weights): no weights version is registered unless the archive tier
# holds its files with sha256s. Local is a working copy; remote is a publication of the archive.
REGISTERED_ON = "archive"


def _path(root: Path) -> Path:
    return layers.registry_path(root, MODEL)


def current(root: Path) -> dict | None:
    """The registered current version's entry, or None before the first promotion."""
    return registry.current(_path(root))


def promote(root: Path, version: str, footing: str, reason: str) -> dict:
    """Make VERSION current (rig-core: footing is \`same\` or \`changed\`); the reason is kept."""
    return registry.promote(_path(root), version, footing, reason)


def rollback(root: Path, reason: str) -> dict:
    """Make the version before the current one current again, and record why.

    Raises \`ValueError\` when there was no earlier version (nothing was ever promoted over).
    """
    history = registry.load(_path(root))["history"]
    previous = history[-1]["from"] if history else None
    if previous is None:
        raise ValueError(f"{MODEL}: nothing to roll back to")
    return registry.promote(_path(root), previous, "same", f"rollback: {reason}")


@dataclass(frozen=True)
class AssetRef:
    """One versioned asset: a dataset, a trained weights folder or an annotation layer."""

    model: str
    kind: str
    version: str


@dataclass(frozen=True)
class Retention:
    """What a tier keeps: the newest \`keep_last\` versions of a kind (None keeps all), always
    plus the versions in \`protected\` (the current one and every one it was promoted over)."""

    tier: str
    keep_last: int | None = None


@runtime_checkable
class AssetBackend(Protocol):
    """A tier of storage (local, archive, remote) that holds versioned assets.

    An asset is a folder of files with a manifest of sha256 by relative path. \`put\` and \`get\`
    verify it; a hash that does not match is an error, never a repair.
    """

    tier: str

    def exists(self, ref: AssetRef) -> bool: ...

    def versions(self, model: str, kind: str) -> list[str]:
        """Versions held, oldest first."""
        ...

    def put(self, ref: AssetRef, folder: Path) -> dict[str, str]:
        """Store the folder; return the manifest as stored."""
        ...

    def get(self, ref: AssetRef, folder: Path) -> dict[str, str]:
        """Fetch into the folder; return the manifest, verified."""
        ...

    def delete(self, ref: AssetRef) -> None: ...


def plan_prune(held: list[str], retention: Retention, protected: set[str]) -> list[str]:
    """The versions a tier may drop: older than the newest \`keep_last\`, and not protected."""
    if retention.keep_last is None:
        return []
    kept = set(held[len(held) - retention.keep_last :]) if retention.keep_last else set()
    return [v for v in held if v not in kept and v not in protected]


def protected(root: Path) -> set[str]:
    """The current version and every version it was promoted over: never pruned."""
    reg = registry.load(_path(root))
    return {v for v in [reg["current"], *(h["from"] for h in reg["history"])] if v}
`;
}

function features(ctx: TemplateContext): string {
  return `"""The model's parts; see docs/${ctx.leaf}.md."""\n`;
}

function testContract(ctx: TemplateContext, out: string): string {
  return `import dataclasses
import json
from pathlib import Path

import pytest
from rig_core import registry as rig_registry

from ${ctx.module} import ${out}, read_layer
from ${ctx.module}.features import contract
from ${ctx.module}.features.contract import MODEL, SERVICE


def _layer(root: Path, service: str) -> None:
    """A registered version with one recorded layer, written for SERVICE."""
    reg = root / "models" / MODEL / "registry.json"
    rig_registry.add(reg, {"version": "v1", "kind": "rule", "dataset": "d1"})
    rig_registry.promote(reg, "v1", "same", "first")
    layer = root / "layers" / MODEL / "r1"
    layer.mkdir(parents=True)
    (layer / "manifest.json").write_text(json.dumps({"service": service}))
    rig_registry.record_layer(reg, "v1", "r1", layer)


def test_contract_version_is_set():
    assert contract.CONTRACT_VERSION == "1"


def test_output_is_frozen():
    assert dataclasses.is_dataclass(${out})
    assert ${out}.__dataclass_params__.frozen is True


def test_read_layer_reads_a_layer_for_the_service(tmp_path):
    _layer(tmp_path, SERVICE)
    assert read_layer(tmp_path).release == "r1"


def test_read_layer_refuses_another_service_version(tmp_path):
    _layer(tmp_path, "other")
    with pytest.raises(contract.ContractMismatch):
        read_layer(tmp_path)


def test_read_layer_with_no_layer_raises(tmp_path):
    with pytest.raises(contract.NoLayer):
        read_layer(tmp_path)
`;
}

function testRegistry(ctx: TemplateContext): string {
  return `from pathlib import Path

import pytest
from rig_core import registry as rig_registry

from ${ctx.module}.features import registry
from ${ctx.module}.features.contract import MODEL
from ${ctx.module}.features.registry import AssetBackend, AssetRef, Retention


def _add(root: Path, *versions: str) -> Path:
    path = root / "models" / MODEL / "registry.json"
    for v in versions:
        rig_registry.add(path, {"version": v, "kind": "rule", "dataset": "d1"})
    return path


def test_current_is_none_for_an_empty_registry(tmp_path):
    assert registry.current(tmp_path) is None


def test_current_is_the_promoted_version(tmp_path):
    _add(tmp_path, "v1")
    registry.promote(tmp_path, "v1", "same", "first")
    entry = registry.current(tmp_path)
    assert entry is not None
    assert entry["version"] == "v1"


def test_rollback_promotes_the_version_it_replaced_and_says_why(tmp_path):
    _add(tmp_path, "v1", "v2")
    registry.promote(tmp_path, "v1", "same", "first")
    registry.promote(tmp_path, "v2", "same", "better")
    registry.rollback(tmp_path, "v2 drifts")
    entry = registry.current(tmp_path)
    assert entry is not None
    assert entry["version"] == "v1"
    history = rig_registry.load(tmp_path / "models" / MODEL / "registry.json")["history"]
    assert history[-1]["reason"] == "rollback: v2 drifts"


def test_rollback_with_nothing_promoted_over_raises(tmp_path):
    _add(tmp_path, "v1")
    registry.promote(tmp_path, "v1", "same", "first")
    with pytest.raises(ValueError, match="nothing to roll back"):
        registry.rollback(tmp_path, "oops")


def test_protected_is_current_and_everything_it_replaced(tmp_path):
    _add(tmp_path, "v1", "v2", "v3")
    registry.promote(tmp_path, "v1", "same", "a")
    registry.promote(tmp_path, "v2", "same", "b")
    assert registry.protected(tmp_path) == {"v1", "v2"}


def test_prune_keeps_the_newest_and_the_protected():
    held = ["v1", "v2", "v3", "v4"]
    assert registry.plan_prune(held, Retention("local", keep_last=1), {"v2"}) == ["v1", "v3"]
    assert registry.plan_prune(held, Retention("remote"), set()) == []
    assert registry.plan_prune(held, Retention("local", keep_last=0), {"v4"}) == ["v1", "v2", "v3"]


def test_a_backend_is_whatever_has_the_contract_methods():
    class Nowhere:
        tier = "local"

        def exists(self, ref: AssetRef) -> bool:
            return False

        def versions(self, model: str, kind: str) -> list[str]:
            return []

        def put(self, ref: AssetRef, folder: Path) -> dict[str, str]:
            return {}

        def get(self, ref: AssetRef, folder: Path) -> dict[str, str]:
            return {}

        def delete(self, ref: AssetRef) -> None:
            return None

    assert isinstance(Nowhere(), AssetBackend)
    assert not isinstance(object(), AssetBackend)
`;
}

function testInterface(ctx: TemplateContext, out: string): string {
  return `import ${ctx.module}


def test_the_stable_interface_is_exactly_this():
    """A change to the promise shows up in this diff (docs/${ctx.leaf}.md)."""
    assert set(${ctx.module}.__all__) == {
        "CONTRACT_VERSION",
        "MODEL",
        "SERVICE",
        "${out}",
        "read_layer",
        "registry",
    }
    assert all(hasattr(${ctx.module}, name) for name in ${ctx.module}.__all__)
`;
}

function readmeText(ctx: TemplateContext, out: string): string {
  const m = ctx.module;
  return `# ${ctx.leaf}

${ctx.description}

## What's here

The stable interface, from \`${m}\` (customers import the contract, never paths):

- \`${m}.${out}\`: one item's answer (replace its fields with the model's real output)
- \`${m}.read_layer(root, release=None)\`: the current version's annotation layer, through the registry
- \`${m}.registry.current(root)\`: the registered current version, or None before the first promotion
- \`${m}.MODEL\`, \`${m}.SERVICE\`, \`${m}.CONTRACT_VERSION\`: the name and the contract versions

Parts: [docs/${ctx.leaf}.md](docs/${ctx.leaf}.md) (which exist, which are absent and why).
Contract: [docs/contract.md](docs/contract.md). Registry and asset storage: [docs/registry.md](docs/registry.md).
`;
}

function overview(ctx: TemplateContext, out: string): string {
  return `# ${ctx.leaf}

${ctx.description}

${DOC_NOTE}
## Parts

The ten parts of the \`model-package\` skill. A part is a feature: a flat module in
\`src/${ctx.module}/features/\` while it is one module, a folder once it has sub-features.
An absent part is a decision; write why.

| Part      | State   | Why                                                                |
| --------- | ------- | ------------------------------------------------------------------ |
| contract  | present | \`features/contract.py\`                                             |
| registry  | present | \`features/registry.py\`; even v1 is a version                       |
| policy    | absent  | no label question has an answer to look up yet                     |
| labels    | absent  | no label event written yet                                         |
| miner     | absent  | no labeller run yet                                                |
| dataset   | absent  | no build from labels yet                                           |
| trainer   | absent  | no training run yet                                                |
| eval      | absent  | no version needs scoring yet                                       |
| annotator | absent  | no run of a version over the corpus yet                            |
| service   | absent  | no customer named yet                                              |

Add a part when its row's condition is true, as \`features/<part>.py\` with a real test; do not
create a placeholder for one that does not exist.

## Features

| Feature  | Folder                  | Exported or internal | Owns                                 |
| -------- | ----------------------- | -------------------- | ------------------------------------ |
| contract | \`features/contract.py\` | exported (as \`${ctx.module}\`) | the output type \`${out}\`, versions, the layer reader |
| registry | \`features/registry.py\` | exported (as \`${ctx.module}.registry\`) | current, promote, rollback, the asset backend contract |

## Customers

None yet.

## Where data lives

Code in the package. Data lives outside it, under the storage root, in the tiers
[registry.md](registry.md) describes: \`labels/${ctx.leaf}/\`, \`datasets/${ctx.leaf}/<version>/\`,
\`models/${ctx.leaf}/<version>/\` (with \`registry.json\` beside), \`layers/${ctx.leaf}/<release>/\`.
`;
}

function contractDoc(ctx: TemplateContext, out: string): string {
  return `# Contract

Customers import the contract from \`${ctx.module}\`, never a file path.

- \`MODEL\` is \`"${ctx.leaf}"\`; \`SERVICE\` is the service contract version customers read;
  \`CONTRACT_VERSION\` is set and moves with the output type.
- \`${out}\` is a frozen dataclass (\`item_id\`, \`label\`, \`score\`: replace with the real output).
  \`Reads\` declares what the model reads: upstream layers and versions, input length limits.
- \`read_layer(root, release=None)\` returns the current version's layer at the release, found
  through the registry. A layer written for another \`SERVICE\` raises \`ContractMismatch\`; no
  current version or no recorded layer raises \`NoLayer\`. Nothing falls back.

Checked by \`tests/features/test_contract.py\` (the version is set, the output is frozen, a
matching layer is read, a mismatched one and a missing one raise) and \`tests/test_interface.py\`
(\`__all__\` is exactly the stable interface).
`;
}

function registryDoc(ctx: TemplateContext): string {
  return `# Registry

Every version, which one is current, and where its assets live.

## Versions, promotion, rollback

- \`registry.current(root)\` returns the current version's entry, or None before the first
  promotion. Customers ask for it; a hard-coded weights folder is a bug.
- \`registry.promote(root, version, footing, reason)\` makes a version current and keeps why.
- \`registry.rollback(root, reason)\` makes the version before the current one current again,
  recorded as a promotion with the reason \`rollback: ...\`. With nothing promoted over, it raises.
- The version list is rig-core's \`registry.json\` at \`<root>/models/${ctx.leaf}/registry.json\`.

## Assets and tiers

Versioned assets are datasets, trained weights and annotation layers (\`KINDS\`). They live in
three tiers (\`TIERS\`): **local** (the working disk), **archive** (the slow drive) and **remote**
(expected: a private Hugging Face repo). The package is storage-agnostic: it states the contract,
rig-core implements the backends.

- **The archive tier is the record.** The weights guard (rig-core \`weights.py\`, football-scans
  \`261108-models-weights-guard\`) refuses to register a \`weights\` version unless its files are
  on the archive with sha256s and its determinism settings (an integer seed) are recorded
  (\`REGISTERED_ON\`). Local is a working copy and may be pruned; remote is a publication of
  what the archive holds, never the only copy.
- **Datasets are deterministic.** The same ledger snapshot, policy and frozen holdout give the
  same rows and the same manifest, so \`put\` of a rebuilt dataset returns an identical
  manifest; a version already held is refused, not overwritten.
- \`AssetBackend\` (a Protocol): \`tier\`, \`exists(ref)\`, \`versions(model, kind)\` (oldest
  first), \`put(ref, folder)\`, \`get(ref, folder)\`, \`delete(ref)\`. An asset is a folder of files
  and a manifest of sha256 by relative path; \`put\` and \`get\` return the manifest and verify
  it, and a mismatch is an error.
- \`Retention(tier, keep_last)\`: what a tier keeps. \`plan_prune(held, retention, protected)\`
  returns what it may drop; \`protected(root)\` is the current version and every version it was
  promoted over, which no tier ever drops.

Checked by \`tests/features/test_registry.py\`.
`;
}

const RIG_CORE_GIT = "https://github.com/heygrady/vibes-model.git";

/** A Python model package: a stable main interface, \`features/\` for the model's parts. */
export function pyModelPackage(ctx: TemplateContext): PlannedFile[] {
  const m = ctx.module;
  const out = `${outputStem(ctx.leaf)}Output`;
  const deps = ["rig-core"];
  const tag = ctx.rigCoreTag;
  if (!tag) throw new Error("py-model-package needs rigCoreTag (the rig-core release tag to pin)");
  const sources = `\n[tool.uv.sources]\nrig-core = { git = "${RIG_CORE_GIT}", tag = "${tag}", subdirectory = "packages/rig-core" }\n`;
  const toml = pyproject(ctx, deps).replace(/\n(\[build-system\])/, `${sources}\n$1`);
  return [
    fileIn(ctx, "pyproject.toml", toml),
    fileIn(ctx, `src/${m}/__init__.py`, init(ctx, out)),
    fileIn(ctx, `src/${m}/features/__init__.py`, features(ctx)),
    fileIn(ctx, `src/${m}/features/contract.py`, contract(ctx, out)),
    fileIn(ctx, `src/${m}/features/registry.py`, registry(ctx)),
    fileIn(ctx, "tests/test_interface.py", testInterface(ctx, out)),
    fileIn(ctx, "tests/features/test_contract.py", testContract(ctx, out)),
    fileIn(ctx, "tests/features/test_registry.py", testRegistry(ctx)),
    fileIn(ctx, "README.md", readmeText(ctx, out)),
    fileIn(ctx, `docs/${ctx.leaf}.md`, overview(ctx, out)),
    fileIn(ctx, "docs/contract.md", contractDoc(ctx, out)),
    fileIn(ctx, "docs/registry.md", registryDoc(ctx)),
  ];
}
