import { describe, expect, it } from "vite-plus/test";
import { ENV_CLASSES } from "../src/classes.ts";
import { SCHEMA, validate } from "../src/schema.ts";

const MINIMAL = {
  kind: "library",
  visibility: "private",
  publish: { strategy: "tags" },
  environments: { local: {}, ci: { runners: ["hooks"] } },
};

describe("validate", () => {
  it("accepts a minimal config", () => {
    expect(validate(MINIMAL)).toEqual([]);
  });

  it("names each missing required section", () => {
    expect(validate({}).map((e) => e.path)).toEqual([
      "kind",
      "visibility",
      "publish",
      "environments",
    ]);
  });

  it("refuses unknown keys, so nothing from a natural home slips in", () => {
    expect(validate({ ...MINIMAL, scripts: {} })).toEqual([
      { path: "scripts", message: "is not a known key" },
    ]);
  });

  it("checks each environment against its class's facts", () => {
    const errors = validate({
      ...MINIMAL,
      environments: {
        "worker:5090": { host: "gpu", gpuMemoryGiB: -1 },
        cloud: { provider: "runpod", needsGo: false },
        "lab:1": {},
      },
    });
    expect(errors).toEqual([
      { path: "environments.worker:5090.gpuMemoryGiB", message: "must be at least 0" },
      { path: "environments.cloud.needsGo", message: "must be true" },
      { path: "environments.lab:1", message: "is not a known key" },
    ]);
  });

  it("takes the age gate's opt-out only with a reason", () => {
    expect(validate({ ...MINIMAL, ageGate: { disabled: "a lab box" } })).toEqual([]);
    expect(validate({ ...MINIMAL, ageGate: {} })).toEqual([
      { path: "ageGate.disabled", message: "is required" },
    ]);
    expect(validate({ ...MINIMAL, ageGate: { disabled: "" } })[0]?.path).toBe("ageGate.disabled");
  });

  it("takes brands as a list of package names", () => {
    expect(validate({ ...MINIMAL, brands: ["@heygrady/vibes-model-brand"] })).toEqual([]);
    expect(validate({ ...MINIMAL, brands: [""] })[0]?.path).toBe("brands.0");
    expect(validate({ ...MINIMAL, brands: "x" })[0]?.path).toBe("brands");
  });

  it("walks arrays and enums", () => {
    const errors = validate({ ...MINIMAL, publish: { strategy: "tags", destinations: ["ftp"] } });
    expect(errors[0]?.path).toBe("publish.destinations.0");
  });
});

describe("the class names", () => {
  it("are the schema's environment keys, in one place", () => {
    const keys = Object.keys(SCHEMA.properties?.environments?.patternProperties ?? {}).map(
      (p) => /^\^(\w+)/.exec(p)?.[1],
    );
    expect(keys).toEqual([...ENV_CLASSES]);
  });
});
