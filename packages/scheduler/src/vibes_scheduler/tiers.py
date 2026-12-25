"""The ladder of machines: a job names the smallest that will do, a host names what it is
(docs/portable-jobs.md).

A host stands on the highest rung whose accelerator, memory **and** speed it has, so a rung is a
promise: every host of tier `5090` has CUDA and at least 32 GB. What a rung cannot say (more
memory than the rung, less speed than the card's memory suggests) stays with `host.gpu_gib` and
`not_on`.
"""

from __future__ import annotations

from typing import Any

LADDER = ("cpu", "gpu", "l4", "3090", "5090", "h100")
MEANING = {
    "cpu": "no GPU",
    "gpu": "any GPU, this Mac's too",
    "l4": "CUDA, 24 GB, slow",
    "3090": "CUDA, 24 GB, fast",
    "5090": "CUDA, 32 GB",
    "h100": "CUDA, 80 GB",
}
# The GPU memory a rung promises.
FLOOR_GIB = {"l4": 24, "3090": 24, "5090": 32, "h100": 80}

# Cards an entry names by their Colab or RunPod name: (tier, GiB). Any other card needs a `tier` in
# its entry. An A100's 40 GB and a G4's 96 GB earn their rung by memory, not by speed.
CARDS: dict[str, tuple[str, int]] = {
    "T4": ("gpu", 16),
    "L4": ("l4", 24),
    "A100": ("5090", 40),
    "G4": ("h100", 96),
    "H100": ("h100", 80),
    "NVIDIA L4": ("l4", 24),
    "NVIDIA GeForce RTX 3090": ("3090", 24),
    "NVIDIA GeForce RTX 3090 Ti": ("3090", 24),
    "NVIDIA GeForce RTX 4090": ("3090", 24),
    "NVIDIA GeForce RTX 5090": ("5090", 32),
    "NVIDIA A100-SXM4-40GB": ("5090", 40),
    "NVIDIA H100 PCIe": ("h100", 80),
    "NVIDIA H100 80GB HBM3": ("h100", 80),
    "NVIDIA RTX PRO 6000 Blackwell Server Edition": ("h100", 96),
}


def unset(v: Any) -> bool:
    """A `${KEY}` nobody gave a value yet (`where` and `doctor` read specs without `--set`)."""
    return isinstance(v, str) and "${" in v


def parse(value: Any) -> str:
    """The rung VALUE names. `3090` and `5090` may arrive as numbers: `values.numbers` turns a
    `host` field that looks like one into one."""
    name = str(value).strip().lower()
    if name not in LADDER:
        raise ValueError(f"is one of {', '.join(LADDER)}, got {value!r}")
    return name


def below(have: str, need: str) -> bool:
    return LADDER.index(have) < LADDER.index(need)


def of_job(job: dict[str, Any]) -> str | None:
    """The job's `host.tier`; None when it names none, or a `${KEY}` with no value yet."""
    value = (job.get("host") or {}).get("tier")
    return None if value is None or unset(value) else parse(value)


def gpu_need(tier: str, said: Any = None) -> str:
    """What a tier asks of the accelerator (`none`, `any`, `cuda`). `host.gpu` may only narrow
    `gpu` to `cuda`; `problem` refuses every other disagreement, so neither wins in silence."""
    if tier == "cpu":
        return "none"
    if tier == "gpu":
        return "cuda" if said == "cuda" else "any"
    return "cuda"


def problem(want: dict[str, Any]) -> str | None:
    """Why the job's `host.tier` is malformed or says something else than `host.gpu`/`gpus`."""
    value = want.get("tier")
    if value is None or unset(value):
        return None
    try:
        tier = parse(value)
    except ValueError as e:
        return f"host.tier {e}"
    said, gpus = want.get("gpu"), want.get("gpus")
    if said is not None and not unset(said) and said != gpu_need(tier, said):
        return f"host.tier is {tier} ({MEANING[tier]}) but host.gpu is {said}: drop host.gpu"
    if isinstance(gpus, int) and bool(gpus) == (tier == "cpu"):
        return f"host.tier is {tier} ({MEANING[tier]}) but host.gpus is {gpus}: drop host.gpus"
    return None


def with_gpus(want: dict[str, Any]) -> dict[str, Any]:
    """The request with `gpus` filled in from the tier (a job with a tier need not say both)."""
    if "gpus" in want or want.get("tier") is None:
        return want
    return {**want, "gpus": 0 if str(want["tier"]).strip().lower() == "cpu" else 1}


def host_problem(tier: str, accelerator: str | None, gpu_gib: float | None) -> str | None:
    """Why a host entry cannot stand on the rung it names, or None."""
    need = gpu_need(tier)
    if accelerator is not None and need != "none":
        if accelerator == "none" or (need == "cuda" and accelerator != "cuda"):
            return f"`tier` {tier} is {MEANING[tier]}, and its accelerator is {accelerator}"
    floor = FLOOR_GIB.get(tier)
    if floor and gpu_gib is not None and gpu_gib < floor:
        return f"`tier` {tier} promises {floor} GB, and its `gpu_gib` is {gpu_gib:g}"
    return None
