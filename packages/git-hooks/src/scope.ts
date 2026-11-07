/** The conventional-commit scope for a path: the workspace folder, `devnotes`, or `repo`. */
export function scopeOf(path: string): string {
  const [top, name] = path.split("/");
  if ((top === "apps" || top === "packages" || top === "tools") && name) return name;
  if (top === ".devnotes") return "devnotes";
  if (top === "skills" && name) return name;
  return "repo";
}

export function groupByScope(files: readonly string[]): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const file of files) {
    const scope = scopeOf(file);
    groups.set(scope, [...(groups.get(scope) ?? []), file]);
  }
  return groups;
}
