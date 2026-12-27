import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ECOSYSTEMS } from "./ecosystems/registry.ts";
import { findPackages } from "./packages.ts";
import {
  binEntries,
  checkManifestParity,
  exportSpecifiers,
  type PackageManifest,
} from "./verify-manifest.ts";

export interface VerifyOptions {
  /** Check TypeScript types under `bundler` and `nodenext` (default true when tsc is present). */
  readonly types?: boolean;
  /** Run `--help` smoke check on every declared `bin` (default true). */
  readonly bins?: boolean;
  /** Progress lines as verification runs. */
  readonly say?: (line: string) => void;
}

export interface VerifyResult {
  readonly packages: number;
  readonly specifiers: number;
  readonly bins: number;
  readonly failures: readonly string[];
}

function readJson(file: string): PackageManifest {
  return JSON.parse(readFileSync(file, "utf8")) as PackageManifest;
}

function exec(label: string, command: string, args: string[], cwd: string, failures: string[]) {
  const done = spawnSync(command, args, { cwd, encoding: "utf8", timeout: 30_000 });
  if (done.status === 0) return done.stdout ?? "";
  const why = done.error ? done.error.message : `${done.stdout ?? ""}${done.stderr ?? ""}`.trim();
  failures.push(`${label} failed: ${why}`);
  return undefined;
}

/**
 * Verify every publishable Node workspace as a consumer receives it: manifest parity, `yarn pack`,
 * unpack into an isolated dependency store (only declared dependencies linked), runtime `import`
 * of every export, TypeScript `tsc --noEmit` under `bundler` and `nodenext`, and `--help` smoke
 * check for every declared CLI `bin`. Build first (`yarn build`).
 */
export function verifyPackages(root: string, options: VerifyOptions = {}): VerifyResult {
  const checkTypes = options.types ?? true;
  const checkBins = options.bins ?? true;
  const failures: string[] = [];

  const allPackages = findPackages(root);
  const manifests = new Map<string, PackageManifest>();
  for (const pkg of allPackages) {
    if (pkg.kind !== "node" || pkg.content) continue;
    const manifest = readJson(join(root, pkg.manifest));
    if (manifest.private === true) continue;
    failures.push(...checkManifestParity(pkg.folder, manifest));
    manifests.set(pkg.name, manifest);
  }

  for (const eco of ECOSYSTEMS) {
    if (!eco.verify) continue;
    const ecoPkgs = allPackages.filter((p) => p.kind === eco.kind);
    if (ecoPkgs.length > 0) failures.push(...eco.verify(root, ecoPkgs, options.say));
  }

  if (manifests.size === 0) {
    if (failures.length === 0) options.say?.("verify (node): no-op: no publishable node packages");
    return { packages: 0, specifiers: 0, bins: 0, failures };
  }

  const folder = realpathSync(mkdtempSync(join(tmpdir(), "vibes-publish-verify-")));
  const runtimeSpecifiers: string[] = [];
  const typeSpecifiers: string[] = [];
  let binCount = 0;

  try {
    const packed = join(folder, "%s.tgz");
    const packOut = exec(
      "pack",
      "yarn",
      ["workspaces", "foreach", "-A", "--no-private", "pack", "--out", packed],
      root,
      failures,
    );
    if (packOut === undefined) {
      return { packages: manifests.size, specifiers: 0, bins: 0, failures };
    }

    const home = (name: string) => join(folder, "store", name, "node_modules");
    const link = (modules: string, name: string, optional = false) => {
      const target = manifests.has(name)
        ? join(home(name), name)
        : join(root, "node_modules", name);
      if (!manifests.has(name) && !existsSync(target)) {
        if (!optional) failures.push(`missing dependency in root node_modules: ${name}`);
        return;
      }
      const dest = join(modules, name);
      if (existsSync(dest)) return;
      mkdirSync(dirname(dest), { recursive: true });
      symlinkSync(manifests.has(name) ? target : realpathSync(target), dest);
    };

    const app = join(folder, "app");
    const binsToCheck: Array<{ pkg: string; cmd: string; file: string }> = [];

    for (const name of manifests.keys()) {
      const archive = join(folder, `${name.replace("/", "-")}.tgz`);
      if (!existsSync(archive)) {
        failures.push(`pack archive missing for ${name}`);
        continue;
      }
      const target = join(home(name), name);
      mkdirSync(target, { recursive: true });
      if (
        exec(
          `unpack ${name}`,
          "tar",
          ["-xzf", archive, "-C", target, "--strip-components=1"],
          folder,
          failures,
        ) === undefined
      ) {
        continue;
      }

      const unpacked = readJson(join(target, "package.json"));
      for (const dep of Object.keys(unpacked.dependencies ?? {})) link(home(name), dep);
      for (const dep of Object.keys(unpacked.peerDependencies ?? {})) link(home(name), dep, true);
      for (const dep of Object.keys(unpacked.optionalDependencies ?? {}))
        link(home(name), dep, true);

      link(join(app, "node_modules"), name);
      const skipRuntime = unpacked.vibes?.verify?.skipRuntime ?? [];
      runtimeSpecifiers.push(...exportSpecifiers(name, unpacked.exports, skipRuntime));
      typeSpecifiers.push(...exportSpecifiers(name, unpacked.exports));
      for (const [cmd, rel] of binEntries(name, unpacked.bin)) {
        binsToCheck.push({ pkg: name, cmd, file: join(target, rel) });
      }
    }

    if (runtimeSpecifiers.length > 0 || typeSpecifiers.length > 0) {
      mkdirSync(app, { recursive: true });
      writeFileSync(join(app, "package.json"), '{ "type": "module" }\n');
      if (runtimeSpecifiers.length > 0) {
        writeFileSync(
          join(app, "index.ts"),
          runtimeSpecifiers.map((s) => `import '${s}';\n`).join(""),
        );
        exec("runtime import", process.execPath, ["index.ts"], app, failures);
      }

      const tsc = join(root, "node_modules/typescript/bin/tsc");
      if (checkTypes && typeSpecifiers.length > 0 && existsSync(tsc)) {
        writeFileSync(
          join(app, "types.ts"),
          typeSpecifiers.map((s) => `import '${s}';\n`).join(""),
        );
        link(join(app, "node_modules"), "@types/node", true);
        for (const resolution of ["bundler", "nodenext"] as const) {
          const mod = resolution === "bundler" ? "esnext" : "nodenext";
          exec(
            `types (${resolution})`,
            process.execPath,
            [
              tsc,
              "--ignoreConfig",
              "--noEmit",
              "--strict",
              "--target",
              "es2024",
              "--types",
              "node",
              "--module",
              mod,
              "--moduleResolution",
              resolution,
              "types.ts",
            ],
            app,
            failures,
          );
        }
      }
    }

    if (checkBins) {
      for (const { pkg, cmd, file } of binsToCheck) {
        binCount++;
        if (!existsSync(file)) {
          failures.push(`bin ${cmd} (${pkg}): file missing in packed tarball (${file})`);
          continue;
        }
        const out = exec(
          `bin ${cmd} --help (${pkg})`,
          process.execPath,
          [file, "--help"],
          app,
          failures,
        );
        if (out !== undefined && out.trim().length === 0) {
          failures.push(
            `bin ${cmd} (${pkg}): --help produced empty output (broken bin entrypoint?)`,
          );
        }
      }
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }

  if (failures.length === 0) {
    options.say?.(
      `verify: run (checked ${manifests.size} package(s), ${typeSpecifiers.length} export(s), ${binCount} bin(s))`,
    );
  }
  return { packages: manifests.size, specifiers: typeSpecifiers.length, bins: binCount, failures };
}
