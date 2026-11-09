---
title: "The 7-day age gate is a default in every repo and on every machine; our own scopes are always exempt"
status: open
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

- [ ] A repo rule (repo-doctor): the repo `.yarnrc.yml` sets `npmMinimalAgeGate: 7d` (or longer)
      and lists every `npmScopes` scope in `npmPreapprovedPackages`; `fix` writes both. Opt-out
      declared in `vibes.json` with a reason. Replaces the `@heygrady/*`-only preapproval check in
      `yarn-github-scope`.
- [ ] `repo-doctor registry` derives its exemptions from the machine's routed scopes instead of the
      `@heygrady/*` constant; the gh `registry config` row checks the same.
- [ ] Dependabot `cooldown` matches the gate and excludes the same scopes (gh-repo already says so;
      the rule or the doc points at one source).
- [ ] The toolchain and gh-repo skills say it once: the gate, why (supply-chain attacks), the
      exemption rule, the npm >= 11.10 / Yarn >= 4.10 floors; customer pointers at the release.

## Log

- 2026-11-09: filed from the owner's answer to the age-gate question (board, Waiting on the owner).
