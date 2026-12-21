import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** The relay templates in the standard skills package, and the workers they are rendered for. */
const TEMPLATES = "agent-workers/templates";

interface Worker {
  readonly description: string;
  /** The declared sandbox file the relay names. */
  readonly settings: string;
  /** How a brief's `effort: medium` is passed on; a worker without it has one effort. */
  readonly effort?: string;
}

export interface RelayOptions {
  /** Workers to add a Claude relay for; the relays a repo already has are always rendered. */
  readonly add?: readonly string[];
  readonly dryRun?: boolean;
}

/**
 * Render each worker relay the repo has (`.claude/agents/<worker>.md`, `.codex/agents/<worker>.toml`)
 * from the skills package at `dir`, so a template change reaches every repo with the skills bump. A
 * relay the template does not know (a repo's own `qwen4`) is left alone. Returns one line per file
 * that changed, or why nothing can be done.
 */
export function renderRelays(root: string, dir: string, o: RelayOptions = {}): string[] | string {
  const templates = join(dir, TEMPLATES);
  const add = o.add ?? [];
  if (!existsSync(join(templates, "relays.json")))
    return add.length > 0 ? "the installed skills package has no relay templates" : [];
  const read = (name: string) => readFileSync(join(templates, name), "utf8");
  const workers = JSON.parse(read("relays.json")) as Record<string, Worker>;
  for (const n of add)
    if (!workers[n]) return `${n} is not a worker (${Object.keys(workers).join(", ")})`;
  const claude = read("relay-agent.claude.md");
  const codex = read("relay-agent.codex.toml");
  const lines: string[] = [];
  const write = (path: string, text: string, wanted: boolean) => {
    const file = join(root, path);
    const was = existsSync(file) ? readFileSync(file, "utf8") : undefined;
    if ((was === undefined && !wanted) || was === text) return;
    if (!o.dryRun) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
    }
    lines.push(`${path} ${was === undefined ? "added" : "rendered from the template"}`);
  };
  for (const [name, w] of Object.entries(workers)) {
    const fields: Record<string, string> = {
      name,
      description: w.description,
      settings: w.settings,
      effort: w.effort ? `   ${w.effort}\n\n` : "",
    };
    const text = claude.replace(/\{\{(\w+)\}\}/g, (all, key: string) => fields[key] ?? all);
    write(`.claude/agents/${name}.md`, text, add.includes(name));
    write(`.codex/agents/${name}.toml`, codex.replaceAll("<worker>", name), false);
  }
  return lines;
}
