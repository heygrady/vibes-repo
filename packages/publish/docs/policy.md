# The bump policy (`src/policy.ts`, `src/commits.ts`)

Conventional commits decide the bump; nobody picks version numbers by hand. Owner (2026-11-06):
"define for feat, fix, doc, breaking, whatever that translates to as a bump. Patch, Minor, Major
and leave it at that. ... use breaking as the major."

| Commit                                            | Bump  | Why                                                      |
| ------------------------------------------------- | ----- | -------------------------------------------------------- |
| `feat`                                            | minor | something new a consumer can use                         |
| `fix`, `perf`, `revert`                           | patch | same surface, behaves better (a revert undoes a change)  |
| `!` after the type or scope, or a `BREAKING CHANGE:` (or `BREAKING-CHANGE:`) footer, any type | major | a consumer has to change something |
| `docs` in a content package (`"vibes": { "kind": "skills" }`)  | patch | the content is the product: a consumer reads it |
| `docs`, `refactor`, `test`, `chore`, `style`, `build`, `ci`, anything else | none | nothing a consumer runs changed |

- **Highest wins.** A package's bump is the highest of its commits since its last version.
- **No bump is no version.** A package with only no-bump commits keeps its version. Lerna itself
  bumped a patch for any change to a package; we don't, because a version that changes nothing a
  consumer runs is noise. `refactor` is "no behavior change" by definition; `build` (a dependency
  or build change) that a consumer would notice is a `fix` and should be committed as one.
- **Docs.** A code package's `docs/` is its spec, but a doc change alone changes no code. It
  rides along in the next version that has a bumping commit.
- **Content packages bump on docs.** A package whose product is its content (a package.json
  with no code, `"vibes": { "kind": ... }` one of `CONTENT_KINDS` in `src/policy.ts`; today only
  `skills`) gets a patch for a `docs` commit that touches it, and its CHANGELOG lists them under
  Docs. Otherwise a customer who pins it never sees a prose change. Owner (2026-11-09): "Yes.
  It's confusing otherwise." The rule follows the kind, not a list of names; code packages are
  unchanged. Skill prose is committed `docs(<skill>)`; `feat(<skill>)` is for a change customers
  act on.
- **0.x, lerna's way.** Below 1.0.0, a breaking change bumps the minor (`0.3.1` -> `0.4.0`);
  feat and fix are unchanged. Going to 1.0.0 is a choice, never automatic: a hand-written
  changeset with `major` (`changeset add`, or a file by hand) is how to ask for it.
- **First version.** A package at `0.0.0` goes to at least `0.1.0` (a patch from 0.0.0 counts as
  a minor). Owner on starting at 0.1.0: "For now, maybe."
- **Dependents bump too** (changesets' `updateInternalDependencies: patch`, `src/dependents.ts`).
  Yarn publishes a `workspace:` dependency as the exact version on disk, so a dependent that is
  not versioned again keeps installing the old one: `pkg-doctor@0.14.1` pinned
  `repo-doctor: 0.5.0` and ran 0.5.0's rules after 0.6.0 shipped (2026-11-09). So when a package
  bumps, every package that depends on it through `workspace:` in `dependencies`,
  `optionalDependencies` or `peerDependencies` gets at least a patch, transitively; a package
  already bumping keeps its own (higher) bump. `devDependencies` do not cascade (not published),
  and nothing cascades into a `"private": true` package (never installed by version). Its
  CHANGELOG says why: `Dependency bumps: repo-doctor 0.6.0`. A uv member that names another
  member in its runtime requirements (`[project]` dependencies or extras) cascades the same way:
  a consumer pins such a set at the dependent's tag (repo-doctor `pinSet`), so without a new tag
  on the dependent the set keeps the old dependency.
- Plain `x.y.z` only: prerelease versions are not handled (changesets' pre mode is the tool for
  that, in GitHub mode).

The 0.x and first-version rules are applied when the kept changeset is written, so the file
says the bump that will happen and a plain `changeset version` agrees with ours.

## Parsing

The header is `type(scope)!: subject` (scope and `!` optional; type case-insensitive). A message
whose header is not conventional (a merge commit, "WIP") counts for nothing. Which packages a
commit counts for is decided by the paths it touched, not by its scope (lerna's rule): a
`feat(block-store)` commit that also updated a caller in `corpus-units` counts for both.
