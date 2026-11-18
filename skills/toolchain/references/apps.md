# Apps and dev server ownership

This document owns **app command mappings and dev server ownership**: how Astro and FastAPI apps
map `build`, `dev`, `check`, `test`, `test:e2e`, and `preview` onto the repo's script names, and
the shared-resource policy for dev servers. It exists so app scripts stay on the
repo's names and an agent never starts a server the operator owns.

- **Root scripts and focused package commands:** read [commands.md](commands.md) when you need the
  standard root commands, workspace scripts, or focused test recipes.
- **CI contract:** read [ci.md](ci.md) when wiring or debugging CI (where `dev` never runs and
  `test:e2e` runs last).
- **Toolchain overview:** read [../SKILL.md](../SKILL.md) when you need the full monorepo setup.

## Apps

`build`, `dev` and `test` mean more for an app than for a library, so an app maps its framework's
own commands onto the repo names in its `package.json` and changes nothing else.

| Repo name  | Library                    | Astro app (`apps/site`)                                                                       | API app (`apps/api`, FastAPI)                                |
| ---------- | -------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `build`    | `vp pack` (published only) | `astro build`: the static site or server bundle, assets, to `dist/`                           | none, or an image or wheel (`uv build --package api`)        |
| `dev`      | `vp pack --watch`          | `astro dev`: dev server with reload                                                           | `uv run uvicorn api.main:app --reload`, in the root `dev:py` |
| `check`    | root `vp check`            | `astro check` (types in `.astro` files), as the app's `check`                                 | root ruff and ty                                             |
| `test`     | root `vp test`             | root `vp test` for its modules in `tests/`                                                    | root pytest with FastAPI's `TestClient`                      |
| `test:e2e` | —                          | `playwright test`: `e2e/*.spec.ts` against a build it serves on its own port (test-doctor skill) | —                                                         |
| `preview`  | —                          | `astro preview`: serve the built site                                                         | —                                                            |

**One app instead of the whole repo:**

- Node app: `yarn workspace @scope/site run dev` (or `build`, `preview`, `test:e2e`), or `yarn vp
  run @scope/site#dev`; its dependencies' watch builds too: `yarn vp run --filter "@scope/site..."
  dev`.
- Python app: `uv run --package api uvicorn api.main:app --reload --port 8000`, or the root part,
  `yarn dev:py`.
- The whole stack: `yarn dev`.

## Who owns the dev server

This is a policy for a shared resource, not a hard block.

**The operator owns the dev server.** The person running the session starts `yarn dev`, or one app's
dev command, in their own terminal, and starts, restarts and stops it. They are glad to: if you need
it running, restarted, or on another port, ask, and say why. If you are blocked on it (it is down,
stale, or wedged), tell the operator rather than working around it.

**Prove things with tests, not by driving the dev server.** Unit and integration tests first; for an
app, an e2e test (Playwright for Astro, `yarn workspace <app> run test:e2e`) shows the page works.
Its Playwright `webServer` builds the app and serves it on the app's own e2e port with
`reuseExistingServer: false`, so it never attaches to, restarts or races the operator's dev server
(test-doctor skill, `references/tiers.md`, E2E). A small e2e smoke test is the usual way to show the
app is healthy without running a dev server yourself. The Vite+ and Astro rigs are solid: in normal
work the dev server needs no fiddling, so trust it.

**Debugging the dev server itself** is the allowed exception. Ask the operator to stop theirs, or
offer to stop it for them, then run it yourself for as long as the debugging takes. When it is fixed
and you are moving on, stop yours and hand it back: tell the operator to start it again.

Commands that start and stop within themselves are always fine: `yarn build`, a test run, a preview
started, checked and stopped in one command.
