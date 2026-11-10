import { describe, expect, it } from "vite-plus/test";
import { ciChecks, jobNames, onPullRequest } from "../../src/gh/workflows.ts";

const CI = `name: CI
on:
  pull_request:
  push:
    branches: [main]
jobs:
  check-test:
    runs-on: ubuntu-latest
    steps:
      - name: Install
        run: yarn
  lint:
    name: "Lint"
    runs-on: ubuntu-latest
  matrix:
    strategy:
      matrix: { node: [22, 24] }
    runs-on: ubuntu-latest
`;
const PUBLISH = "on:\n  push:\n    tags: ['*@*']\njobs:\n  publish:\n    runs-on: ubuntu-latest\n";

describe("the CI checks a workflow reports on a PR", () => {
  it("reads the pull_request trigger in each of its spellings, not pull_request_target", () => {
    expect(onPullRequest(CI)).toBe(true);
    expect(onPullRequest("on: pull_request\njobs: {}\n")).toBe(true);
    expect(onPullRequest("on: [push, pull_request]\n")).toBe(true);
    expect(onPullRequest("on:\n  - push\n  - pull_request\n")).toBe(true);
    expect(onPullRequest("on: pull_request_target\n")).toBe(false);
    expect(onPullRequest(PUBLISH)).toBe(false);
  });

  it("names each job by its name or id, skipping matrix jobs and step names", () => {
    expect(jobNames(CI)).toEqual(["check-test", "Lint"]);
  });

  it("collects the jobs of the workflows that run on PRs only", () => {
    const flows = new Map([
      [".github/workflows/ci.yml", CI],
      [".github/workflows/publish.yml", PUBLISH],
    ]);
    expect(ciChecks(flows)).toEqual(["Lint", "check-test"]);
  });
});
