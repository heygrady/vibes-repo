import { describe, expect, it } from "vite-plus/test";
import type { VibesConfig } from "../src/config.ts";
import { decide, detectEnv, type EnvPlan, guard } from "../src/no-op.ts";

const CONFIG = {
  kind: "workbench",
  visibility: "private",
  publish: { strategy: "tags" },
  environments: {
    local: {},
    "worker:5090": { host: "gpu-box.tail1234.ts.net" },
    cloud: { provider: "runpod" },
    ci: {},
  },
} as VibesConfig;

const PLAN: EnvPlan = {
  local: "run",
  worker: "run",
  cloud: "queue:worker:5090",
  ci: "no-op: needs the GPU; the fast tests cover the parsing",
};

const quiet = { vars: {}, hostname: "macbook", config: CONFIG };

describe("detectEnv", () => {
  it("takes --env over everything, and resolves a class to its one instance", () => {
    const found = detectEnv({ ...quiet, env: "worker", vars: { CI: "true" } });
    expect(found).toEqual({ env: expect.objectContaining({ key: "worker:5090" }), how: "--env" });
  });

  it("reads VIBES_ENV next, then the runtime signals", () => {
    expect(detectEnv({ ...quiet, vars: { VIBES_ENV: "ci" } })).toMatchObject({
      env: { key: "ci" },
    });
    expect(detectEnv({ ...quiet, vars: { SLURM_JOB_ID: "7" } })).toMatchObject({
      env: { key: "worker:5090" },
    });
    expect(detectEnv({ ...quiet, vars: { CI: "1" } })).toMatchObject({ how: "$CI" });
    expect(detectEnv({ ...quiet, vars: { CI: "false" } })).toMatchObject({ env: { key: "local" } });
  });

  it("knows a declared host without any signal", () => {
    const found = detectEnv({ ...quiet, hostname: "GPU-BOX" });
    expect(found).toMatchObject({ env: { key: "worker:5090" }, how: "host GPU-BOX" });
  });

  it("refuses a class the repo does not declare, or two instances it cannot pick between", () => {
    expect(detectEnv({ ...quiet, env: "app" })).toHaveProperty("refuse");
    const two = {
      ...CONFIG,
      environments: { ...CONFIG.environments, "worker:lab": { host: "lab" } },
    } as VibesConfig;
    expect(detectEnv({ ...quiet, config: two, env: "worker" })).toMatchObject({
      refuse: expect.stringMatching(/ambiguous/),
    });
  });

  it("is local with no signal, unless local lists hosts and this is not one", () => {
    expect(detectEnv({ vars: {}, hostname: "anything" })).toMatchObject({ env: { key: "local" } });
    const strict = {
      ...CONFIG,
      environments: { ...CONFIG.environments, local: { hosts: ["macbook"] } },
    } as VibesConfig;
    expect(detectEnv({ ...quiet, config: strict })).toMatchObject({ env: { key: "local" } });
    expect(detectEnv({ ...quiet, config: strict, hostname: "stranger" })).toHaveProperty("refuse");
  });
});

describe("decide", () => {
  it("runs, queues and no-ops as declared, by instance or by class", () => {
    expect(decide("train", PLAN, quiet).kind).toBe("run");
    expect(decide("train", PLAN, { ...quiet, env: "cloud" })).toMatchObject({
      kind: "queue",
      to: { class: "worker", name: "5090" },
    });
    expect(decide("train", PLAN, { ...quiet, env: "ci" })).toMatchObject({
      kind: "no-op",
      reason: "needs the GPU; the fast tests cover the parsing",
    });
  });

  it("refuses a class with no entry: never a silent skip or run", () => {
    const found = decide("train", { local: "run" }, { ...quiet, env: "ci" });
    expect(found).toMatchObject({
      kind: "refuse",
      message: expect.stringMatching(/declares nothing for ci/),
    });
  });

  it("refuses an action that is not one of the four, and a queue to itself", () => {
    expect(decide("x", { local: "skip" as never }, quiet).kind).toBe("refuse");
    expect(decide("x", { local: "no-op:" as never }, quiet).kind).toBe("refuse");
    expect(decide("x", { local: "queue:local" }, quiet).kind).toBe("refuse");
    expect(decide("x", { local: "queue:moon" }, quiet).kind).toBe("refuse");
  });
});

describe("disabled and lease", () => {
  const OFF = {
    ...CONFIG,
    environments: {
      ...CONFIG.environments,
      "worker:5090": { host: "gpu-box", lease: true },
      cloud: { provider: "runpod", disabled: "the worker covers it" },
    },
  } as VibesConfig;
  const at = { ...quiet, config: OFF };

  it("refuses running in or queueing to a disabled environment, with its reason", () => {
    expect(decide("train", { ...PLAN, cloud: "run" }, { ...at, env: "cloud" })).toMatchObject({
      kind: "refuse",
      message: "train: cloud is disabled in vibes.json: the worker covers it",
    });
    expect(decide("train", { local: "queue:cloud" }, at)).toMatchObject({
      kind: "refuse",
      message: expect.stringMatching(/queue:cloud: cloud is disabled .*worker covers it/),
    });
    expect(decide("train", { cloud: "no-op: off" }, { ...at, env: "cloud" }).kind).toBe("no-op");
  });

  it("goes on with a notice for a worker on lease", () => {
    const lines: string[] = [];
    const { decision, exitCode } = guard("train", { local: "queue:worker" }, at, (l) =>
      lines.push(l),
    );
    expect(exitCode).toBeUndefined();
    expect(decision).toMatchObject({ kind: "queue", notice: expect.stringMatching(/on lease/) });
    expect(lines).toEqual([
      "train: note: worker:5090 is on lease and may go away (vibes.json lease)",
    ]);
  });
});

describe("guard", () => {
  it("says why on stderr and gives the exit code: 0 no-op, 1 refusal, none to go on", () => {
    const lines: string[] = [];
    const log = (l: string) => lines.push(l);
    expect(guard("train", PLAN, { ...quiet, env: "ci" }, log).exitCode).toBe(0);
    expect(guard("train", {}, quiet, log).exitCode).toBe(1);
    expect(guard("train", PLAN, quiet, log).exitCode).toBeUndefined();
    expect(lines).toEqual([
      "train: no-op in ci (--env): needs the GPU; the fast tests cover the parsing",
      expect.stringMatching(/^train: declares nothing for local .*Refusing/),
    ]);
  });
});
