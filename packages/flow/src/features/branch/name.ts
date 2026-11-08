/** The conventional commit types a branch may be named for. */
export const BRANCH_TYPES: readonly string[] = [
  "feat",
  "fix",
  "chore",
  "docs",
  "refactor",
  "test",
  "perf",
  "build",
  "ci",
  "style",
  "revert",
];

/** Why `<type>/<slug>` is not a valid branch name, or undefined when it is. */
export function branchNameProblem(name: string): string | undefined {
  const [type, slug, ...rest] = name.split("/");
  if (!type || slug === undefined || rest.length > 0)
    return `"${name}" is not <type>/<slug> (for example feat/my-feature)`;
  if (!BRANCH_TYPES.includes(type))
    return `"${type}" is not a conventional type; use one of ${BRANCH_TYPES.join(", ")}`;
  if (!/^[a-z0-9]+([-.][a-z0-9]+)*$/.test(slug))
    return `refused: the slug "${slug}" breaks the rule "slug: lowercase letters and digits in words joined by single hyphens or dots" (for example chore/pkg-doctor-0.6); nothing was changed`;
  return undefined;
}
