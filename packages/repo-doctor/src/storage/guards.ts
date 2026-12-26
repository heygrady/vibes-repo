/** What keeps a folder from being expired, besides its lease: what is in it and who names it. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { extname, join } from "node:path";
import { parseAsset } from "./asset.ts";
import { holdsRecords } from "./check.ts";

const WEIGHT_EXTENSIONS = new Set([
  ".safetensors",
  ".pt",
  ".ckpt",
  ".bin",
  ".gguf",
  ".onnx",
  ".npz",
  ".parquet",
  ".joblib",
  ".pkl",
]);

/** Whether a model's weights are in the folder. */
export function containsWeights(dir: string): boolean {
  const walk = (cur: string): boolean => {
    for (const entry of readdirSync(cur, { withFileTypes: true })) {
      const full = join(cur, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (walk(full)) return true;
      } else if (WEIGHT_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
        return true;
      }
    }
    return false;
  };
  return walk(dir);
}

/** Why a folder's own ended lease does not decide for what is inside it, if it does not. */
export function heldInside(dir: string, today: string): string | undefined {
  if (holdsRecords(dir)) return "a container: the folders in it expire by their own leases";
  const walk = (cur: string): string | undefined => {
    for (const entry of readdirSync(cur, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const full = join(cur, entry.name);
      const file = join(full, "asset.json");
      if (existsSync(file)) {
        const asset = parseAsset(full, readFileSync(file, "utf8"));
        const until = typeof asset === "string" ? undefined : asset.lease?.until;
        const ended = typeof asset !== "string" && asset.designation === "scratch";
        if (!ended || !until || until >= today)
          return `holds ${entry.name}, whose lease has not ended`;
      }
      const inside = walk(full);
      if (inside) return inside;
    }
    return undefined;
  };
  return walk(dir);
}

/** The record in or under a folder that says to keep it, if any: a budget does not overrule it. */
export function keptBy(dir: string): string | undefined {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isFile() && entry.name === "asset.json") {
      const asset = parseAsset(dir, readFileSync(full, "utf8"));
      if (typeof asset === "string") return "its asset.json cannot be read";
      if (asset.designation !== "scratch" && asset.designation !== "cache")
        return `its record says ${asset.designation}`;
    } else if (entry.isDirectory()) {
      const inside = keptBy(full);
      if (inside) return inside.startsWith("holds ") ? inside : `holds ${entry.name}: ${inside}`;
    }
  }
  return undefined;
}

/** Tests and prose name folders without reading them. */
const NOT_READERS = [
  "**/*.lock.json",
  ".devnotes/**",
  "docs/**",
  "**/docs/**",
  "storage/**",
  "**/tests/**",
  "**/test/**",
  "**/test_*.py",
  "**/conftest.py",
  "**/*_test.py",
  "**/*.test.ts",
].map((glob) => `:(exclude,glob)${glob}`);

/** The first tracked code or job file that names the folder: something may still read it here. A
 * plain word (`root`, `joined`) is in many files, so there the file must name its parent too. */
export function trackedReader(repo: string, path: string): string | undefined {
  const [name = path, parent = "", ...above] = path.split("/").reverse();
  const both = /^[a-z]+$/u.test(name) && above.length >= 2; // `.local/work` is no name to ask for
  const names = both ? ["--all-match", "-e", name, "-e", parent] : ["-e", name];
  try {
    const out = execFileSync(
      "git",
      ["grep", "-lFw", ...names, "--", "*.py", "*.ts", "*.sh", "*.json", ...NOT_READERS],
      { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
    return out.split("\n")[0] || undefined;
  } catch (error) {
    if ((error as { status?: number }).status === 1) return undefined; // git grep: no match
    throw error;
  }
}
