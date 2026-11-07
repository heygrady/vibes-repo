# Explicit no-op (`src/no-op.ts`; Python: `packages/vibes-config-py`)

Owner, 2026-11-07: "we need to make no-op explicit so that we don't get accidents in different
environments." The rule is the cli-feature skill's; this is the helper.

## The declaration

An environment-sensitive command declares an `EnvPlan`: per class (`worker`) or instance
(`worker:5090`, which wins over its class), one of

- `run`: do it here;
- `queue:<class>` or `queue:<class>:<name>`: hand it to another class (the command does the
  hand-off; queueing to its own class is refused);
- `read`: use published outputs only;
- `no-op: <reason>`: nothing, and say why (the reason is required).

`decide(command, plan, options)` returns the decision; a class with no entry, an undeclared
environment, or an action outside the four is a `refuse` with a message. `guard` adds the line
on stderr and the exit code: 0 for a no-op, 1 for a refusal, none when the command goes on.

- **`disabled: "<reason>"`** on an environment in `vibes.json` (owner, 2026-11-07: RunPod is
  off while the 5090 is available) refuses `run`, `read` and `queue` there, and a `queue` to it,
  with that reason; a `no-op` there still stands.
- **`lease: true`** on a worker (the 5090 is leased and may go away) lets the job go on with a
  notice: `decision.notice`, and a `note:` line from `guard`.

## Detection (`detectEnv`), conservative

1. `--env <class[:name]>` (the command passes it in), then `VIBES_ENV`.
2. A runtime signal, most specific first: `SLURM_JOB_ID` worker, `RUNPOD_POD_ID` cloud,
   `GITHUB_ACTIONS` or `CI` ci, `VERCEL`, `CF_PAGES` or `FIREBASE_CONFIG` app. `CI=false` and
   `CI=0` are not set.
3. A declared `host` or `hosts` matching this machine's hostname (short names compared).
4. Otherwise `local`, but only when `vibes.json`'s local lists no `hosts`: listing them makes an
   unknown machine a refusal.

With a `vibes.json`, a class resolves to its one declared instance (`worker` is `worker:5090`);
two instances must be named, and a class the repo does not declare is refused. Nothing ever
detects `agent`: it is a place work is queued to. Without a `vibes.json` the name stands as
given and there is no support check.

The tests (`tests/no-op.test.ts`, and the Python `tests/test_no_op.py`) hold: the order above,
instance resolution, the refusals (undeclared, ambiguous, unknown host, missing entry, bad
action, queue to itself, disabled), the lease notice, and guard's lines and exit codes.
