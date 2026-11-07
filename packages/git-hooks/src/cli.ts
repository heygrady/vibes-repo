#!/usr/bin/env node
import { loadConfig } from "./config.ts";
import { git } from "./git.ts";
import { postCommit, preCommit } from "./hooks.ts";
import { install } from "./install.ts";

const [command] = process.argv.slice(2);
const root = git(process.cwd(), ["rev-parse", "--show-toplevel"]);
const say = (lines: readonly string[]): void => {
  for (const line of lines) console.error(`vibes-hooks: ${line}`);
};

if (command === "pre-commit") {
  const { lines, exitCode } = await preCommit(root, loadConfig(root));
  say(lines);
  process.exitCode = exitCode;
} else if (command === "post-commit") {
  say((await postCommit(root)).lines);
} else if (command === "install") {
  say(install(root));
} else {
  console.error("usage: vibes-hooks install | pre-commit | post-commit");
  process.exitCode = 2;
}
