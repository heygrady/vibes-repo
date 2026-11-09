# Local secrets

The registration ceremony for every secret a tool reads from an environment variable on a
person's machine: the GitHub Packages token, `RUNPOD_API_KEY`, `GHCR_READ_TOKEN`, an npmjs token,
whatever comes next (owner, 2026-11-09: "the key registration ceremony we use"). The secret is a
keychain item, never a line in a dotfile; the rc files name it and the login profile exports it.

## Two keychain services

| Service | Holds | Read by |
| --- | --- | --- |
| `vibes-local` | a person's own secrets for their machine | the login profile, into env vars |
| `vibes-ci` | what the owner pushes to repos as Actions secrets | `repo-doctor gh secrets --apply`, into `gh secret set` |

The account name is the env var's name (`GITHUB_PACKAGES_TOKEN`), so one item serves every client
that reads it.

## Register or rotate

- **macOS:** `security add-generic-password -U -s vibes-local -a NAME -w`. It prompts; the value
  is never on a command line, where it would land in shell history and `ps`. `-U` updates in
  place, so rotating is the same command.
- **Moving a literal already in a file:** pipe the line into `security -i`, so the value travels
  on stdin, not argv:
  `printf 'add-generic-password -U -s vibes-local -a NAME -w "%s"\n' "$OLD" | security -i`.
  Check the read-back (`security find-generic-password -s vibes-local -a NAME -w`) before
  deleting the literal; nothing is deleted before its copy is verified.
- **Linux with a desktop keyring** (libsecret, `libsecret-tools`):
  `secret-tool store --label=NAME service vibes-local account NAME` (prompts), read with
  `secret-tool lookup service vibes-local account NAME`.
- **Headless Linux** (WSL, servers; no keyring running): the literal stays in the rc file, which
  is `chmod 600`. CI never uses this; it gets a repo secret.

## Export from `~/.zprofile`

Agents run commands in `zsh -lc`: a login, non-interactive shell. It reads `~/.zprofile` and
never `~/.zshrc`, so a secret exported in `.zshrc` is invisible to every agent shell.
`~/.zshenv` is too broad: every zsh reads it, scripts included. One block, one line per secret:

```sh
# ~/.zprofile
_kc() { security find-generic-password -s vibes-local -a "$1" -w 2>/dev/null; }
export GITHUB_PACKAGES_TOKEN="$(_kc GITHUB_PACKAGES_TOKEN)"
export RUNPOD_API_KEY="$(_kc RUNPOD_API_KEY)"
unset -f _kc
```

On Linux the same block goes in `~/.profile`, with `secret-tool lookup` in `_kc`. Programs that
skip the login profile (GUI git clients, launchd jobs) get no secrets; give one its own
lookup if it needs them, never a literal.

## Clients name the variable

Both package clients interpolate, so neither rc file holds a secret and both read one item:

```yaml
# ~/.yarnrc.yml
npmRegistries:
  "https://npm.pkg.github.com/":
    npmAuthToken: "${GITHUB_PACKAGES_TOKEN:-}"
```

```ini
# ~/.npmrc
//npm.pkg.github.com/:_authToken=${GITHUB_PACKAGES_TOKEN}
```

Unset, Yarn says "No authentication configured" rather than crashing: the sign to check that the
shell is a login shell and the item exists.

One command writes both: `yarn repo-doctor registry` lists what it would set (dry run), and
`--apply` writes the token lines above plus our scope's route and the 7-day age gate, with every
scope each file routes to its own registry exempt (toolchain `references/sharing.md`, The age
gate), touching nothing else. It never overwrites or prints a literal token: it keeps it
and says to move it to the keychain first (above), then run again. The gh doctor
(`yarn repo-doctor gh`) reads the same files for two rows: `home secrets` (a token held literally,
or readable by others, named by file, line and key, never the value) and `registry config` (the
files disagree on route, token source or age gate, or a routed scope is not exempt). Details: repo-doctor
`docs/registry.md`. `registry` writes the machine's files, not the repo's, so
run it from any repo that has repo-doctor as a dependency (vibes-repo does).

## Out of scope

Credentials a tool stores itself are already right, so leave them: gh's keychain entry, Docker
Desktop's `credsStore`, `~/.cache/huggingface/token`, the Codex and Claude auth files (all `600`).
A repo's own `.env` (gitignored) is the repo's business.

## Per machine

The login keychain does not sync through iCloud. A new Mac gets the items through Migration
Assistant; otherwise re-register each one, regenerating it or copying it from a password manager.
`vibes-ci` values cannot be read back from GitHub, so a lost one is regenerated and pushed again.
