/**
 * Native topological Node registry publishing for `vibes-publish`.
 * Uses `yarn workspaces foreach -Apt --no-private npm publish --tolerate-republish` by default
 * (with `--provenance` when enabled for npmjs.com OIDC Trusted Publishing), or delegates to a
 * root `release:destinations` script when the repo defines one as a custom hook.
 */

export interface PublishInvocation {
  readonly args: readonly string[];
  readonly label: string;
}

/** Build the `yarn ...` args and log label for the registry publish step. */
export function publishInvocation(options: {
  readonly customScript: boolean;
  readonly provenance: boolean;
}): PublishInvocation {
  if (options.customScript) {
    return { args: ["release:destinations"], label: "release:destinations" };
  }
  const args = [
    "workspaces",
    "foreach",
    "-Apt",
    "--no-private",
    "npm",
    "publish",
    "--tolerate-republish",
    ...(options.provenance ? ["--provenance"] : []),
  ];
  return {
    args,
    label: options.provenance
      ? "topological npm publish (--provenance)"
      : "topological npm publish",
  };
}
