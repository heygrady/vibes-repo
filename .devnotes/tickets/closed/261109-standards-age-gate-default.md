---
title: "The 7-day age gate is a default in every repo and on every machine; our own scopes are always exempt"
status: closed
track: standards
created: 2026-11-09
updated: 2026-11-09
---

**Diagnosis:** missing policy. The age gate exists only in the machine config `repo-doctor registry`
writes (`npmMinimalAgeGate: 7d`, `min-release-age=7`), with `@heygrady/*` hard-coded as the
exemption. No repo `.yarnrc.yml` sets it, so collaborators and CI get Yarn's 1-day default, and a
repo or person with another private scope has no way to exempt it.

Owner (2026-11-09): "I think that's a smart policy broadly, especially given the common occurrence
of supply chain attacks. I'm comfortable with that. But I do think we need to be sure that personal
private packages need an exemptions. It's not possible to hold heygrady packages for me. So, as
long as we can negotiate that. It's really a per-repo policy that's wise for the whole machine."

Decided: default (opt-out), at both levels. **Ours is what we route:** every scope a `.yarnrc.yml`
sends to its own registry in `npmScopes` (and the npm twin, `@scope:registry=`) is exempt from the
gate, at the level that declares it. No hard-coded scope; a collaborator's scope works the same.

## Done when

- [x] A repo rule (repo-doctor): the repo `.yarnrc.yml` sets `npmMinimalAgeGate: 7d` (or longer)
      and lists every `npmScopes` scope in `npmPreapprovedPackages`; `fix` writes both. Opt-out
      declared in `vibes.json` with a reason. Replaces the `@heygrady/*`-only preapproval check in
      `yarn-github-scope`.
- [x] `repo-doctor registry` derives its exemptions from the machine's routed scopes instead of the
      `@heygrady/*` constant; the gh `registry config` row checks the same.
- [x] Dependabot `cooldown` matches the gate and excludes the same scopes (gh-repo already says so;
      the rule or the doc points at one source).
- [x] The toolchain and gh-repo skills say it once: the gate, why (supply-chain attacks), the
      exemption rule, the npm >= 11.10 / Yarn >= 4.10 floors.
- [x] Customer pointers at the release (each customer's `.yarnrc.yml` warns `age-gate` at its
      next pin; the text-geometry template's `.yarnrc.yml` needs the gate too).

## Log

- 2026-11-09: filed from the owner's answer to the age-gate question (board, Waiting on the owner).
- 2026-11-09: built on `feat/age-gate-and-docs-bumps`, gates green (`yarn check`, `yarn test`: 612 TS tests). New repo rule `age-gate` (repo-doctor `src/rules/age-gate.ts` over `src/age-gate/`, in `REPO_RULES`, `checkRepo`/`fixRepo`, the pkg-doctor README table and `docs/rules.md`), one id with findings by key: `exempt` (error, fixable by a bare `fix`) a scope routed to its own registry in `npmScopes` (an `npmRegistryServer`) missing from `npmPreapprovedPackages`; `gate` (warning, `fix --rule age-gate` writes `npmMinimalAgeGate: 7d`) unset or under 7 days; `dependabot` (warning) an npm entry in `.github/dependabot.yml` with no `cooldown`, `default-days` under 7 or an `exclude` missing a routed scope; `yarn` (warning, alone, not fixable) the repo's Yarn (`yarnPath`, else `packageManager`) below 4.10, so `fix` writes nothing. Opt-out: `vibes.json` `"ageGate": { "disabled": "<reason>" }` (vibes-config schema), which drops `gate` and `dependabot`, never `exempt`. `yarn-github-scope` keeps its id and now checks only the route (`npmScopes.heygrady`); its fix (and `pin`'s) also writes the routed scopes' exemptions. `repo-doctor registry` and the gh `registry config` row derive exemptions from each file's routed scopes (`~/.yarnrc.yml` `npmScopes`, `~/.npmrc` `@scope:registry=`); `REGISTRY.exempt` is gone, the days come from `AGE_GATE`. Fixed in passing: pkg-doctor's `RULES` (what `off` and `fix --rule` accept) was a hand-kept subset that missed `repo-doctor-missing`, whose hint names `--rule`; it is now every rule in `LAYERS`. vibes-repo's `.yarnrc.yml` fixed (before: `exempt` error and `gate` warning; after: `repo-doctor: ok`; `yarn install` accepts it, `yarn config get npmMinimalAgeGate` is 10080). Skills: the home is toolchain `references/sharing.md`, The age gate; toolchain SKILL.md, gh-repo (Dependabot, CI causes, local secrets), cross-repo and repo-create `references/adopting.md` link to it; work-loop `references/choices.md` has the default's row. Left: customer pointers at the release.
- 2026-11-09: customer pointers filed (ticket line and log line each): text-geometry (the template) will fail `exempt` (no `npmPreapprovedPackages`) and warn `gate`; vibes-model, vibes-package, tecmo-super-bowl and football-scans warn `gate` only; stock-vibes.vibes-adoption sees nothing (gate, exemption and dependabot cooldown all set); sklearn-emeans has no tickets folder and passes `exempt` (inline `["@heygrady/*"]`), warns `gate` only, so skipped. Machine side (`repo-doctor registry --apply`) is the owner's.
- 2026-11-09: Closed (completed).
