---
repo: football-scans
skills: [work-loop, label-dataset, model-package]
agent: claude-opus-5-5 (low), working agent (region models assessment)
date: 2026-11-08
---

Assess tecmo's region proposer v13 and region block model v11 on common ground and on paddle-balanced.

## Friction

- The brief asked for an owner-only ("trusted owner v3 pages first") evaluation, and I started
  one before reading label-dataset. The skill forbids exactly that ("never draw ... an evaluation
  set ... from one reviewer's labels"), but nothing in work-loop or model-package's eval step
  sends an agent to label-dataset before it scores. The owner caught it mid-task. Suggestion:
  model-package's eval and compare steps (and work-loop step 2 for "score", "compare", "held-out")
  should name label-dataset's "grep the reader for a filter on who labelled" check as step one,
  including for the brief itself.
- label-dataset has no rule for ranking two answers under different guide lineages (an owner save
  under guide v3 made after a reviewer answer under guide v4-draft). I ranked by guide lineage,
  then time, and sent the 70 pages where the two disagree to the review queue. A line in
  references/label-policy.md on "policy version vs time" would settle it.
- model-package assumes a model has weights to copy. tecmo's region block model never saved any
  (probabilities only), so "promote" means retrain. A "no weights: port is a retrain" case in the
  port runbook would have saved a search.
