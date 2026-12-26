# Portable jobs

Read this first when you write or move a job. One spec and one script run on every host that is big
enough: the 5090, a Colab L4, a RunPod pod, this Mac. The job says what it **needs**; the hosts file
says what each machine **has**; the scheduler matches them and smooths out the rest.

```sh
vibes-scheduler where JOB.json                    # every host, its tier, fits or not, and why
vibes-scheduler run JOB.json --host colab-l4      # run it on an L4
vibes-scheduler run JOB.json --host 5090          # use the 5090 then
vibes-scheduler run JOB.json --host runpod-3090   # switch it to RunPod: prints the price, books nothing
vibes-scheduler run JOB.json --host mac           # it's ok, run it on the Mac
```

A host that is too small is refused before anything is sent or paid for, and the message names the
hosts that fit.

## What a job declares

| Field | Say |
| --- | --- |
| `host.tier` | the smallest card that will do (the ladder below) |
| `host.gpu_gib` | GPU memory, when it needs more than the tier promises |
| `host.cpus`, `host.mem_gb`, `plan.memory_gib`, `plan.disk_gib` | the request, and the measured peak |
| `max_hours` | the bound on the slowest card you allow, not on the one you tried |
| `drive` | what it reads from Drive and where its results go ([drive-jobs.md](drive-jobs.md)) |
| `environment.recipe` | the shared Python environment, built once per host |
| `host.system` | Debian packages it needs beside Python, such as `["poppler-utils"]`. Never `container` |
| `not_on` | `{host or kind: reason}`, for a limit no number says |

Start from the template: `vibes-scheduler new parts|result NAME --tier l4 --recipe R --reads F --writes F`.
Every field: [spec.md](spec.md).

### One spec per purpose

The model version, the data version and the fold are values (`${VERSION}`, given on the command line or as
a default), not file names. A repo that copied its spec for every version ended with 198 of them, most
for models long replaced, and each kept its old data alive. When a new version is promoted, change the
default. When a job itself is replaced, delete its spec and the scripts only it used in the same pass: git keeps
them, and the data it alone read can then go too.

## Tiers

A host fits when its tier is the same or higher.

| Tier | Promises | Cards |
| --- | --- | --- |
| `cpu` | no GPU | a Colab CPU machine |
| `gpu` | any GPU | this Mac, a T4 |
| `l4` | CUDA, 24 GB, slow | L4 |
| `3090` | CUDA, 24 GB, fast | 3090, 4090 |
| `5090` | CUDA, 32 GB | 5090, A100 40 GB |
| `h100` | CUDA, 80 GB | H100, A100 80 GB, G4 (RTX PRO 6000, 96 GB) |

**`tier` decides.** With a tier, leave `host.gpu` and `host.gpus` out. They may repeat it, a
contradiction is refused, and one use is left: `"tier": "gpu", "gpu": "cuda"` is a CUDA card below an
L4, such as a T4. A spec without a tier works as it always did. Giving a proven spec a `tier` and
changing nothing else in `host` keeps its trust.

A host names its own tier in `hosts.json`. Colab, RunPod and local entries get it from their card.

**Where one line of tiers is too simple.** A rung is a promise about memory and speed together, and
cards do not always line up:

- **An A100 (40 GB) has more memory than a 5090 and is often slower.** It stands on `5090`. A job that
  needs over 32 GB says `gpu_gib`, which then leaves the 5090 out.
- **48 GB cards (A40, L40S)** are about as fast as a 3090. Give the host `tier: 3090` and its `gpu_gib`.
- **A G4 has 96 GB and slower memory than an H100.** `gpu_gib: 90` picks it; a job that needs an H100's
  speed says `not_on` for the G4.
- **The Mac's GPU shares its 24 GB with everything else.** Its entry has no `gpu_gib`; at launch the
  job's GPU memory and its planned RAM are added up against what is free.
- **RAM does not follow the tier.** The 5090 and the L4 have 52 to 56 GB, the big Colab cards 80. That
  is what `plan.memory_gib` is for.

## What a job may assume

On every host: bash, Python 3, its recipe's Python at `$JOB_PYTHON`, and these.

- `$JOB_DIR` (its folder), `$SCRATCH` (goes with the run), `$JOB_OUT_DIR` (results).
- `$DRIVE_IN_<NAME>` for each input, `$ASSET_<NAME>` for each asset.
- `$JOB_DEVICE` (`cuda`, `mps`, `cpu`), `$JOB_GPU_GIB`, `$JOB_CPUS`, `$JOB_MEM_GB`: size batches and
  workers from these, never from the name of a machine.
- `$JOB_MODE`: `smoke`, `burnin` or `full`, for a script that takes its own sample.
- `$JOB_LIB`: `drive_in`, `part_done`, `part_open`, `part_close`. A job killed anywhere goes on elsewhere, because
  the finished parts are on Drive.

It may not assume a container, Slurm, a mounted Drive, another run's files, or a path such as
`/home/me` or `/content`. `vibes-scheduler doctor JOB.json` warns about a host's path, an uploaded
login, and a container that only some hosts run; when that container only installs packages, it prints
the `system` list to put in its place.

### Data another job left

`/workspace/<folder>` outside `/workspace/job` stays on one machine between jobs. A job that only reads
such a folder works where another job happened to leave it, and stops at a missing input everywhere else.

`region-lean-train` reads `STORE`, `PACKAGES` and `EXTRA_VECTORS` from `/workspace/r6-base`, which an old
chain of jobs left on the 5090. `where` then shows `?` in place of `yes` on every host, with "needs
/workspace/r6-base, which only another job's leftovers provide", and `doctor` warns with the fix: read it
from an asset (`"assets": {"model-inputs": "r7-v1"}`, then `$ASSET_MODEL_INPUTS`) or a `drive` read. `run`
does not refuse, so the job still works on the 5090 meanwhile.

The reads come from `env` and `requires`; the job's shell scripts only show what it makes itself. So a path
that only a script or Python code reads is not seen.

## What each kind of host gives

| Kind | Machine | `host.system` | Drive | Disk after the job | Costs | One at a time |
| --- | --- | --- | --- | --- | --- | --- |
| `slurm` | the 5090 | an image, built once | its own rclone login | stays, under a budget | nothing | queued |
| `colab` | L4, A100, G4, H100 | installed | Colab's mount, approved once per session | gone | Compute Units | one session per account |
| `runpod` | any RunPod card | installed | the owner's login, per rental | gone | dollars, a yes each time | yes |
| `ssh` | any Linux machine you name | installed if the login is root on Debian | its own rclone login | stays | yours to end | yes |
| `local` | this Mac | checked; you run `brew` | its own rclone login | `.local/jobs` | nothing | yes, and only when named |

A Colab GPU VM may keep NVML where the linker does not look (`/usr/lib64-nvidia`). The scheduler
adds that folder before setup and before the run, cached environment or not; a job does nothing.

Details: [scheduler.md](scheduler.md); renting a pod: [runpod.md](runpod.md).

## Move a job to another host

1. `where JOB.json`. A `no` names what is missing: fix the need, or pick another host.
2. `run JOB.json --host H --mode smoke`. Trust moves with the job; a new kind of host asks for one smoke,
   never a second burn-in.
3. `run JOB.json --host H`. A parts job takes a new `RUN` to file a new part; with the same `RUN` it
   skips what is already on Drive.

**The numbers agree, not to the last digit.** Cards round half precision differently. tecmo's
`card-join-scores` ran from one spec on a 5090, a Colab L4 and this Mac (2026-12-25): of 300 units at most one
changed its winner, and no probability moved more than 0.02. Compare hosts by winner and by a tolerance, never
by checksum, and keep one product's parts on one kind of card when a cut-off sits on the score itself.

**An old job** usually needs `tier`, `drive` in place of data uploads and pulls, and a recipe with `system`
in place of the container. football-scans' `region-lean-train` already had the recipe, so its `host` goes

```json
{"gpus": 1, "cpus": 20, "mem_gb": 24, "container": {"build": "tools/rented-gpu/containers/embed.Containerfile"}}
{"tier": "l4", "cpus": 20, "mem_gb": 24, "system": ["poppler-utils", "ca-certificates"]}
```

from the 5090 alone to the 5090 and every Colab card, once [`r6-base`](#data-another-job-left) comes from
an asset too.
The change of `container` is a new trust key: a smoke and a burn-in, once.

## Other places to run

Judged 2026-12-25 from the linked pages, without an account or a run; none is built. The Vast and Lambda
prices are from third-party lists.

| Service | Same spec and script? | Drive | Price per hour | To support it |
| --- | --- | --- | --- | --- |
| [Hugging Face Jobs](https://huggingface.co/docs/huggingface_hub/guides/jobs) | likely: any image, ssh into the job, a time limit of its own. Whether rsync works over its ssh is not checked | the owner's login per job, as on a pod | L4 $0.80, A100 80 GB $2.50, RTX PRO 6000 $2.75 | small: a kind like `runpod` |
| [Vast.ai](https://docs.vast.ai/cli/commands) | yes: a machine with ssh | same, on a stranger's machine | a market: 3090 about $0.20 | small, but no trusted cloud by default |
| [Lambda](https://docs.lambda.com/public-cloud/cloud-api/) | yes: a machine it launches by API | same | A100 40 GB about $2, H100 about $4 | small; no small cards |
| [Modal](https://modal.com/pricing) | no: work is wrapped in its Python functions, 24 h at most | a stored secret | L4 $0.74, H100 $4.29 | large: a second way to write jobs |
| [Kaggle](https://www.kaggle.com/docs/efficient-gpu-usage.md) | no ssh in its docs: a pushed notebook or script | awkward | free, about 30 h a week | large, for mostly T4-class cards |

**Recommendation: stop at the hosts above, and make Hugging Face Jobs the next one if we need it.** It
has a real L4, ends itself at its own time limit, and we already have the account. Vast and Lambda give
nothing that RunPod does not. Modal and Kaggle would need jobs written twice.
