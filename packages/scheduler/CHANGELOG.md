# vibes-scheduler

## 0.37.4 (2026-12-31)

### Fixes

- fix(scheduler): remove nvidia-smi from remote host probe and status (cae27a2)

## 0.37.3 (2026-12-26)

### Fixes

- fix(scheduler): planned disk leaves the trust key; a smoke under other settings runs again (3929fc1)
- fix(scheduler): the disk check on this machine takes off what is here, and jobs share uv's own cache (28e18fb)

### Notes

- Dependency bumps: store 0.17.0

## 0.37.2 (2026-12-26)

### Notes

- Dependency bumps: store 0.16.1

## 0.37.1 (2026-12-26)

### Fixes

- fix(scheduler): doctor takes a folder of job files (8c7b9d3)

## 0.37.0 (2026-12-26)

### Features

- feat(scheduler): a job starts on the inputs its first step reads, and the rest arrive while it works (7aabe26)

### Notes

- Dependency bumps: store 0.16.0

## 0.36.4 (2026-12-26)

### Notes

- Dependency bumps: store 0.15.1

## 0.36.3 (2026-12-26)

### Fixes

- fix(scheduler): host folders deleted in one command do not hold each other (5005791)

### Notes

- Dependency bumps: store 0.15.0

## 0.36.2 (2026-12-25)

### Notes

- Dependency bumps: store 0.14.0

## 0.36.1 (2026-12-25)

### Fixes

- fix(scheduler): one rm per folder, after its read-only folders are made writable (3dd734b)
- fix(scheduler): a delete empties read-only folders, and counts what it could not remove (88e5a75)

## 0.36.0 (2026-12-25)

### Features

- feat(scheduler): drive jobs pack small files, and results come home in one stream (f773fe5)

### Fixes

- fix(scheduler): a host with no zstd program packs with python's own (bafc80d)

## 0.35.1 (2026-12-25)

### Fixes

- fix(scheduler): drive's clean-up deletes only in the places runs write to (bcd1084)

## 0.35.0 (2026-12-25)

### Features

- feat(scheduler): storage --gdrive --fix clears expired scratch, and colab finds its gpu driver (957d4b5)
- feat(scheduler): places shows what the drive cache has not filed yet (22bfa01)

### Fixes

- fix(scheduler): places reads the cache through its public module (7cc24b5)

### Performance

- perf(scheduler): the host clean-up after a job runs at most once an hour (a16848e)

### Notes

- Dependency bumps: store 0.13.0

## 0.34.0 (2026-12-25)

### Features

- feat(scheduler): one job for every host: tiers, system packages, a runpod host and where (01b4180)
- feat(scheduler): storage budgets, run retention and holds on hosts, and a drive check (7b9e42d)

### Fixes

- fix(scheduler): a pod is not booked for a job that reads another job's leftovers (5479a78)

### Notes

- Dependency bumps: store 0.12.0

## 0.33.0 (2026-12-25)

### Features

- feat(scheduler): a Drive job's trial never files its model weights (332d6d9)
- feat(scheduler): a job whose results would pass through the Mac says so, and requireDrive refuses it (56c4ecf)
- feat(scheduler): a trial's weights stay off the Mac, and a Drive job can bring small results home (b4992a3)

## 0.32.1 (2026-12-22)

### Fixes

- fix(scheduler): the storage plan prunes a shard cache by segment, never whole (00b6bf5)

### Notes

- Dependency bumps: store 0.11.0

## 0.32.0 (2026-12-22)

### Features

- feat(scheduler): trust shows each run's speed profile and points long jobs to the dust-off (5e244a7)

## 0.31.3 (2026-12-21)

### Fixes

- fix(scheduler): a rerun without slurm proves the key it was submitted under (c94e823)
- fix(scheduler): one colab session at a time, and no cpu machine for a gpu host (69672ca)

## 0.31.2 (2026-12-21)

### Fixes

- fix(scheduler): a pull leaves a GPU driver's compile cache on the host (8e8d29e)

## 0.31.1 (2026-12-21)

### Fixes

- fix(scheduler): spell out home paths in a local host's entry (073fa1d)

## 0.31.0 (2026-12-21)

### Features

- feat(scheduler): a job's inputs are sized against the host's disk budget before a byte moves (d6f4bf5)

## 0.30.0 (2026-12-21)

### Features

- feat(scheduler): clean also empties the drive cache of unused inputs (3fd4c58)

## 0.29.0 (2026-12-21)

### Features

- feat(scheduler): this Mac as a local host, a smoke per host kind, and new jobs from a template (2f35b94)

## 0.28.0 (2026-12-21)

### Features

- feat(scheduler): match a job's needs to its host before running, and where lists the hosts that fit (dfa814d)

## 0.27.1 (2026-12-21)

### Fixes

- fix(scheduler): asset moves fit a gap before a waiting big job (531fd3e)

## 0.27.0 (2026-12-21)

### Features

- feat(scheduler): container jobs and registered assets straight from Drive (1d206d2)

## 0.26.0 (2026-12-21)

### Features

- feat(scheduler): a drive section, so a job reads its inputs from Drive and files its own results (847404a)
- feat(scheduler): plain-ssh host kind with detached process control (58e34d0)

### Fixes

- fix(scheduler): stop signals a detached run's whole session, not just its process group (9334bf5)

## 0.25.2 (2026-12-19)

### Fixes

- fix(scheduler): leave hand lists under a variable root unchecked in the doctor (3b5678b)
- fix(scheduler): a templated upload root reads the checkout in the doctor (d71bbbc)

## 0.25.1 (2026-12-18)

### Fixes

- fix(scheduler): container env tags drop the host's os and python (f93872b)

## 0.25.0 (2026-12-18)

### Features

- feat(scheduler): queue jobs: queue run|status loop, product-counted left, mirror (268be6f)

## 0.24.0 (2026-12-18)

### Features

- feat(scheduler): environment.packages works without a recipe via SETUP_KEY (9de3989)
- feat(scheduler): private packages onto hosts as locked wheels built on the Mac (4a88fa2)

### Notes

- Dependency bumps: store 0.10.1

## 0.23.2 (2026-12-18)

### Notes

- Dependency bumps: store 0.10.0

## 0.23.1 (2026-12-18)

### Notes

- Dependency bumps: store 0.9.0

## 0.23.0 (2026-12-18)

### Features

- feat(scheduler): a recipe beside a container builds inside the image, keyed by it (6cb1efa)

### Notes

- Dependency bumps: store 0.8.0

## 0.22.0 (2026-12-18)

### Features

- feat(scheduler): storage doctor for host and Drive folders, run after every job (354cdec)
- feat(scheduler): host rm safe delete with link guard, replica proof and host cleanup log (0ef8a9b)

### Fixes

- fix(scheduler): a pulled run proves the key it was submitted under; failed exits never print green (3abf34d)

## 0.21.0 (2026-12-18)

### Features

- feat(scheduler): a recipe beside a container: the container host uses the image, Colab the recipe (3c6ef01)

## 0.20.0 (2026-12-18)

### Features

- feat(scheduler): job environments by recipe key, shared host store, Drive tier and eviction (c48def6)

### Fixes

- fix(scheduler): the env Drive tier installs zstd on a root VM (Colab has none) (0025c87)

## 0.19.0 (2026-12-18)

### Features

- feat(scheduler): clean --older-than applies the age rule, guards linked runs, runs per job (69e1314)

## 0.18.1 (2026-12-18)

### Fixes

- fix(scheduler): container jobs remove their podman container and dead ones Slurm left (fe9c8b1)

## 0.18.0 (2026-12-17)

### Features

- feat(scheduler): reds block full runs, yellows warn; resource-shaping trust key; design advice (84a3b52)

## 0.17.0 (2026-12-17)

### Features

- feat(scheduler): trust rejudge re-runs the job doctor over a recorded run (04e519e)

## 0.16.1 (2026-12-17)

### Fixes

- fix(scheduler): a folder pull never deletes local files the pulled copy lacks (7701592)

## 0.16.0 (2026-12-16)

### Features

- feat(scheduler): wire tailscale-volume asset resolution and gdrive stage/pull CLI (1116470)

## 0.15.0 (2026-12-16)

### Features

- feat(scheduler): add tailscale-volume and google-drive transport primitives (5ada88b)
- feat(scheduler): add doctor disk-hygiene warnings and split status module (ed2569e)
- feat(scheduler): add host disk hygiene (env defaults, floor, assets prune, idle uv clean) (94fff2d)

## 0.14.0 (2026-12-14)

### Features

- feat(scheduler): server jobs climb the trust ladder (serve: health check, probe, clean stop) (cc10056)

## 0.13.2 (2026-12-14)

### Fixes

- fix(scheduler): trust key ignores descriptive spec fields; old keys carry over (7ce5e49)

## 0.13.1 (2026-12-14)

### Fixes

- fix(scheduler): keep Colab session alive on smoke/burnin/failure and support VIBES_COLAB_SESSION (04468b0)

## 0.13.0 (2026-12-14)

### Features

- feat(scheduler): reuse Colab sessions per host and add --keep-session (7d21d9e)

## 0.12.3 (2026-12-14)

### Fixes

- fix(scheduler): retry Colab allocation errors until provision_timeout_s (92af525)

## 0.12.2 (2026-12-14)

### Fixes

- fix(scheduler): multiplex Colab SSH over ControlMaster to eliminate 429s (a2a537b)

## 0.12.1 (2026-12-14)

### Fixes

- fix(scheduler): detach Colab driver with setsid and cap uploads to 1 stream (b394460)

## 0.12.0 (2026-12-14)

### Features

- feat(scheduler): add first-class Google Colab backend over colab-cli (b3085f6)

## 0.11.2 (2026-12-13)

### Fixes

- fix(scheduler): a script edit of a proven spec inherits its trust (fcee552)

## 0.11.1 (2026-12-11)

### Fixes

- fix(scheduler): an exempt job's finish says outside the ladder, not untrusted (3a541df)

## 0.11.0 (2026-12-11)

### Features

- feat(scheduler): a spec may declare ladder: false with a reason (utility jobs) (f0fd61c)

## 0.10.0 (2026-12-11)

### Features

- feat(scheduler): trust ladder: run --mode smoke|burnin|full, job-trust.json, --skip-ladder (15628f9)

## 0.9.0 (2026-12-11)

### Features

- feat(scheduler): sample every run with host-core, judge it with job-doctor, plan_command step (b8b5563)

## 0.8.2 (2026-12-11)

### Fixes

- fix(scheduler): each page pull uses its own host list and digest file (4688765)

## 0.8.1 (2026-12-10)

### Fixes

- fix(scheduler): drop the vram ceiling and card log; the crashes were hags, not headroom (8b0b34b)

## 0.8.0 (2026-12-10)

### Features

- feat(scheduler): gpu jobs cannot crash the wsl host: no requeue, open files, card log, vram ceiling (92157f2)

## 0.7.2 (2026-12-10)

### Fixes

- fix(scheduler): health idle never goes negative across a second boundary (07cfdb1)

## 0.7.1 (2026-12-05)

### Fixes

- fix(scheduler): pull skips folder and page sync when a job has no outputs_dir (3147c93)
- fix(scheduler): retention proves nested outputs, strict records, outputs elsewhere (c2b66e9)

## 0.7.0 (2026-12-05)

### Features

- feat(scheduler): prove pulls on the host and clean old runs in bulk (58391a5)

## 0.6.1 (2026-12-05)

### Fixes

- fix(scheduler): drop the python upper cap, requires-python >=3.13 (caf08c6)

## 0.6.0 (2026-12-05)

### Features

- feat(scheduler): resume self-checkpointing jobs and flag ghost RUNNING jobs (fe2674b)

## 0.5.0 (2026-12-05)

### Features

- feat(scheduler): workspace uploads: the uv closure a job needs, and a doctor for hand lists (1fa1ca5)

## 0.4.3 (2026-12-05)

### Fixes

- fix(scheduler): a fresh submit clears the pull record; say page folders never pulled (c096931)

## 0.4.2 (2026-12-04)

### Fixes

- fix(scheduler): pull top-level files in name order (3a4e653)

## 0.4.1 (2026-11-30)

### Fixes

- fix(scheduler): rebuild a job's setup when its uploaded dependencies change (922b370)

## 0.4.0 (2026-11-30)

### Features

- feat(scheduler): resource fields resolve placeholders to numbers (f1ce6be)

## 0.3.0 (2026-11-30)

### Features

- feat(scheduler): refuse a memory request without headroom over the planned peak (9b16e2e)

## 0.2.0 (2026-11-30)

### Features

- feat(scheduler): health line while a job runs (f25c2c2)

## 0.1.5 (2026-11-29)

### Fixes

- fix(scheduler): stop tying checkpoint short to a tight max_hours (3faf006)

## 0.1.4 (2026-11-21)

### Fixes

- fix(scheduler): confirm a job left the queue before failing it (fb1150a)

## 0.1.3 (2026-11-21)

### Fixes

- fix(scheduler): refresh the pull ledger on resumed jobs (2ac0f99)

## 0.1.2 (2026-11-18)

### Fixes

- fix(scheduler): refuse an unset required ${VAR} anywhere in a resolved job (86e1099)

## 0.1.1 (2026-11-16)

### Fixes

- fix(scheduler): environment build waits in the queue, layer-package layout alias (eb581e2)
- fix(scheduler): pull declared outputs, clean by sha, propagate exit codes, cap threads, check inputs (0fb536c)

## 0.1.0 (2026-11-16)

### Features

- feat(scheduler): add vibes-scheduler, the job launcher shared by football-scans and tecmo (c63be12)
