# The machine's registry config (`src/registry/`, `repo-doctor registry`)

One policy for both package clients on a person's machine, so typing `npm` instead of `yarn`, or
a vendor tool built on npm, gets the same registry, token and age gate (owner, 2026-11-09). The
policy is one constant (`policy.ts`, `REGISTRY`): our scope `@heygrady` on GitHub Packages, its
token by the name `GITHUB_PACKAGES_TOKEN` (the `vibes-local` keychain item the login profile
exports; gh-repo skill, `references/local-secrets.md`), and the 7-day age gate (`AGE_GATE`, the
same one the repo rule uses: [check.md](check.md)). Exempt from the gate is every scope each file
routes to its own registry, read from the file after the route is set (`npmScopes` entries with
an `npmRegistryServer`; `.npmrc` `@scope:registry=` lines), so a collaborator's scope is exempt
the same way and nothing is hard-coded.

| Setting | `~/.yarnrc.yml` | `~/.npmrc` |
| --- | --- | --- |
| route | `npmScopes.heygrady.npmRegistryServer: "https://npm.pkg.github.com"` | `@heygrady:registry=https://npm.pkg.github.com` |
| token | `npmRegistries."https://npm.pkg.github.com/".npmAuthToken: "${GITHUB_PACKAGES_TOKEN:-}"` | `//npm.pkg.github.com/:_authToken=${GITHUB_PACKAGES_TOKEN}` |
| age gate | `npmMinimalAgeGate: "7d"` (Yarn 4.10+; minutes or a duration) | `min-release-age=7` (days; npm 11.10+) |
| exemption, per routed scope | `npmPreapprovedPackages: ["@heygrady/*", ...]` | `min-release-age-exclude[]=@heygrady/*`, one line each |

- **Dry run is the default.** These are the person's own machine files, so it lists each setting
  it would set and writes nothing; `--apply` writes. Exit 0 either way.
- **Idempotent and minimal.** Only the settings above are touched; every other line, comment and
  registry entry stays. A second `--apply` changes nothing. A new file is written `600`; an
  existing one keeps its mode.
- **A literal token is never overwritten or printed.** It is kept, with a line saying to move it
  to the keychain first; then run again.
- **Older clients.** Yarn before 4.10 refuses an unknown setting in an rc file, so the age gate
  needs Yarn 4.10+ in every repo on the machine (the standard pins 4.18); npm before 11.10 only
  warns about the two `min-release-age` keys and ignores them.

## The gh doctor's machine rows

`repo-doctor gh` reads the same two files (read-only, files only) for two rows:

- **`home secrets`**: a token held literally (`npmAuthToken`/`npmAuthIdent`; `_authToken`,
  `_auth`, `_password`) rather than by `${NAME}`, named by file, line and key, never the value; a
  file that holds one and that others can read also says `world-readable (644)` and the fix
  starts `chmod 600`.
- **`registry config`**: the files disagree on the route, the token's source (the variable it
  names, or `literal`), or the age gate in days; or a file routes a scope it does not exempt
  (`not exempt: ~/.npmrc routes @friend/*`). Unset, Yarn applies its own 1-day default and npm
  none, which counts as a disagreement. The fix: `repo-doctor registry --apply`.

## Design goals (the tests check these)

Temp home folders only (`tests/registry/`; the command reads `$HOME`): the dry run writes
nothing; `--apply` writes both, keeps the rest and is idempotent; a literal is kept and never
printed; the rows name places, never values.
