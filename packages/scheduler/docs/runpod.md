# RunPod hosts (`"kind": "runpod"`)

A pod is rented for one run and given back after it. While it is up it is an
[ssh host](scheduler.md#plain-ssh-hosts-kind-ssh): the same job, the same script. Code: `pods` (the
rental), `pod_entry` (the entry and the record), `pod_host` (what the pod gets), `runpod_api` (five
calls to RunPod's REST API v2). **Built against a fake; no real pod has been booked with it yet.**

## The entry

```json
"runpod-3090": {
  "kind": "runpod",
  "gpu": "NVIDIA GeForce RTX 3090",
  "cloud": "secure",
  "image": "runpod/pytorch:1.0.2-cu1281-torch280-ubuntu2404",
  "disk_gib": 100,
  "max_usd_per_hour": 0.60,
  "max_rental_hours": 8,
  "rclone_remote": "gdrive"
}
```

| Field | Meaning |
| --- | --- |
| `gpu` | RunPod's own name for the card. A card in `tiers.CARDS` brings its tier and memory; any other needs `tier` and `gpu_gib` |
| `image` | an image with an ssh server and Python 3, such as RunPod's own |
| `disk_gib` | the container disk, erased when the pod ends |
| `max_usd_per_hour`, `max_rental_hours` | the most this host may ever cost. A job's `max_hours` must fit the rental with half an hour to spare |
| `cloud` | `secure` (default: RunPod's datacentres) or `community` (other people's machines, cheaper) |
| `min_cuda` | oldest CUDA the machine may have (default `12.8`) |
| `ram_gib`, `cpus` | the least the machine must have, asked for in the booking |
| `root`, `path`, the [host facts](scheduler.md#host-facts) | as on an ssh host; `root` defaults to `/workspace/gpu-jobs` |

An address, a key or a yes to a price in the entry is refused.

## One run

```sh
vibes-scheduler run JOB.json --host runpod-3090               # prints the price now; books nothing
vibes-scheduler run JOB.json --host runpod-3090 --book 0.50   # yes to at most $0.50 an hour, this once
```

1. Everything the files can refuse is refused first: the fit, the job's rules, trust.
2. The live price is read and printed with the most the rental can cost. Without `--book PRICE`, or over
   either limit, nothing is booked. No setting or file can stand in for the flag.
3. The pod is booked, with its last hour already set at RunPod. The run waits for ssh, installs missing
   tools (rsync, zstd, rclone, uv) and starts the idle guard.
4. A `drive` job needs a Drive login on the pod (below).
5. The job runs, and its receipt proves the results are on Drive. Then the pod is ended, and read back
   until RunPod no longer has it. The hours and the cost are printed.

**It also ends after a failure, a time limit, a refusal or a setup that did not work.** Three things can end
it, so none has to be trusted alone: the run itself; the guard on the pod, once nothing has run there for
30 minutes, in case the Mac sleeps; and RunPod at `max_rental_hours`.

**It stays, and says so with its price**, when a job still runs on it (Ctrl-C, `--no-follow`), with
`--keep-session` (smoke, burn-in and full on one booking), when it cannot be read, or when the job did its
work and the results are not proven to be elsewhere. In that last case `pull` tries again and then ends it;
after 30 minutes the guard ends it, and what was only there is lost.

The next run on the host uses a pod that is still up and books nothing.

```sh
vibes-scheduler pod status --host runpod-3090   # our record beside RunPod's own list
vibes-scheduler pod end --host runpod-3090      # end it now; --force although a job runs
vibes-scheduler stop JOB.json --host runpod-3090 [--release]   # end the job; --release: the pod too
```

A pod with this host's name that is not in our record (a booking whose answer was lost) stops a second
booking, and `pod end` ends it. Pods with other names are never touched.

## What the owner gives

- **An API key** in the environment as `RUNPOD_API_KEY`, with rights to read the catalog and to write
  pods. It is read at each call and never written, printed or sent to a pod.
- **A public ssh key** registered on the RunPod account, whose private half this Mac's ssh uses.
- **Balance** for at least an hour.
- **A yes to the price** for each booking.
- **A Drive login for the pod**, for a `drive` job. The scheduler never copies one. It prints the steps,
  waits 20 minutes, then ends the pod and refuses. The login is a new client in Google's console, placed
  by the google-drive skill's `add-machine.sh`, and **deleted there when the rental is over**. It opens
  the owner's whole Drive, so use the `secure` cloud for a `drive` job.

A run that keeps one pod for smoke, burn-in and full needs one login; each new booking needs a new one.

## Facts it rests on

Read 2026-12-25 at `api.runpod.io/v2/openapi.json` and docs.runpod.io.

- The price is `price.<cloud>` from `GET /v2/catalog/gpus/<id>`. Where that cloud does not rent the card
  the price is a placeholder, so the `<cloud>` flag beside it is checked.
- `stopAt` stops a pod. A stopped pod's container disk is erased and costs nothing; a volume would go on
  costing, so none is booked.
- `DELETE` is final. A create with the same `Idempotency-Key` returns the same pod for 24 hours.
- Trust counts `runpod/cuda` as its own [place](spec.md#the-trust-ladder-smoke-burn-in-full): a job proven on
  a pod named as an `ssh` host does one smoke here.
