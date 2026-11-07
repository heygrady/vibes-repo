/** Hook output: one `vibes-hooks:` line each, on stderr, which git shows beside the commit. */
export function say(lines: readonly string[]): void {
  for (const line of lines) console.error(`vibes-hooks: ${line}`);
}
