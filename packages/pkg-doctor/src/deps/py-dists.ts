import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";

/** PEP 503 normal form: `Foo_Bar.baz` -> `foo-bar-baz`. */
export function normalize(name: string): string {
  return name.toLowerCase().replaceAll(/[-_.]+/g, "-");
}

/**
 * Import names that differ from their distribution's, for when the environment cannot say
 * (no `.venv` yet). The installed metadata wins over this table.
 */
const KNOWN: Readonly<Record<string, readonly string[]>> = {
  PIL: ["pillow"],
  yaml: ["pyyaml"],
  cv2: ["opencv-python", "opencv-python-headless", "opencv-contrib-python"],
  sklearn: ["scikit-learn"],
  skimage: ["scikit-image"],
  bs4: ["beautifulsoup4"],
  dateutil: ["python-dateutil"],
  dotenv: ["python-dotenv"],
  fitz: ["pymupdf"],
  google: ["protobuf"],
  jwt: ["pyjwt"],
  magic: ["python-magic"],
  multipart: ["python-multipart"],
  serial: ["pyserial"],
  zmq: ["pyzmq"],
  attr: ["attrs"],
  pkg_resources: ["setuptools"],
  _pytest: ["pytest"],
};

function siteDirs(root: string): string[] {
  const lib = join(root, ".venv", "lib");
  if (!existsSync(lib)) return [];
  return readdirSync(lib)
    .filter((d) => d.startsWith("python"))
    .map((d) => join(lib, d, "site-packages"))
    .filter((d) => existsSync(d));
}

/** The top-level modules a `.pth` path line adds (an editable install's source folder). */
function pthModules(site: string, file: string): string[] {
  const out: string[] = [];
  for (const line of readFileSync(join(site, file), "utf8").split("\n")) {
    const path = line.trim();
    if (!path || path.startsWith("#") || path.startsWith("import ")) continue;
    const dir = isAbsolute(path) ? path : resolve(site, path);
    if (!existsSync(dir) || !statSync(dir).isDirectory()) continue;
    for (const e of readdirSync(dir, { withFileTypes: true }))
      if (e.isDirectory() && existsSync(join(dir, e.name, "__init__.py"))) out.push(e.name);
      else if (e.isFile() && e.name.endsWith(".py")) out.push(e.name.slice(0, -3));
  }
  return out;
}

/** The top-level modules one installed distribution provides, from its RECORD. */
function recordModules(site: string, distInfo: string): string[] {
  const record = join(site, distInfo, "RECORD");
  const top = join(site, distInfo, "top_level.txt");
  if (existsSync(top))
    return readFileSync(top, "utf8")
      .split("\n")
      .map((l) => l.trim().split("/")[0] ?? "")
      .filter(Boolean);
  if (!existsSync(record)) return [];
  const out = new Set<string>();
  for (const line of readFileSync(record, "utf8").split("\n")) {
    const path = line.split(",")[0] ?? "";
    const first = path.split("/")[0] ?? "";
    if (!first || first.startsWith("..") || first.includes(".dist-info") || first.includes(".data"))
      continue;
    if (first === "__pycache__" || first === "bin") continue;
    if (path.includes("/")) out.add(first);
    else if (first.endsWith(".pth")) for (const m of pthModules(site, first)) out.add(m);
    else if (/\.(?:py|so|pyd)$/.test(first)) out.add(first.split(".")[0] ?? "");
  }
  return [...out];
}

/** Top-level import name -> the distributions (normalized) that provide it, from the root `.venv`. */
export function installedModules(root: string): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  const add = (module: string, dist: string): void => {
    const set = map.get(module) ?? new Set<string>();
    set.add(normalize(dist));
    map.set(module, set);
  };
  for (const site of siteDirs(root))
    for (const entry of readdirSync(site)) {
      if (!entry.endsWith(".dist-info")) continue;
      const metadata = join(site, entry, "METADATA");
      const name = existsSync(metadata)
        ? /^Name:\s*(.+)$/m.exec(readFileSync(metadata, "utf8"))?.[1]?.trim()
        : undefined;
      if (!name) continue;
      for (const module of recordModules(site, entry)) add(module, name);
    }
  return map;
}

/** The distributions an import name may come from: what is installed, else the known table, else its own name. */
export function distributionsOf(module: string, installed: Map<string, Set<string>>): Set<string> {
  return installed.get(module) ?? new Set(KNOWN[module] ?? [normalize(module)]);
}
