/**
 * The age gate (toolchain skill, `references/sharing.md`): a fresh version of a third-party
 * package waits this many days before Yarn or npm installs it, against supply-chain attacks that
 * publish a poisoned version and count on it being installed before anyone notices. A default in
 * every repo's `.yarnrc.yml` and on every machine; `vibes.json` `ageGate.disabled` opts a repo out.
 * Ours is what we route: every scope sent to its own registry is exempt (`scopes.ts`).
 */
export const AGE_GATE = {
  days: 7,
  /** The first Yarn that knows `npmMinimalAgeGate` and `npmPreapprovedPackages`; older ones refuse them. */
  yarnFloor: [4, 10] as const,
  /** The first npm that knows `min-release-age`; older ones warn and ignore it. */
  npmFloor: "11.10",
} as const;

/** The glob that exempts a scope's packages: `heygrady` -> `@heygrady/*`. */
export const globOf = (scope: string): string => `@${scope.replace(/^@/, "")}/*`;
