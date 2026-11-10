#!/usr/bin/env node
// The bin, and only the bin: nothing imports this file, so the build keeps the guard in
// dist/cli.js (pkg-doctor's bin-entry rule). The CLI itself is src/main.ts.
import { main } from "./main.ts";

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
