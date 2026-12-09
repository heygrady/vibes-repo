# Mixed, hidden and shadow domains

A ticket or a plan is written above the work, without the context the work brings, so it names
the obvious parts and glosses over the rest. That is expected, not a flaw in the ticket. Part of
landing any feature — and steering a multi-step sequence — is spotting what the work just exposed:

- **A mixed domain** is two domains tightly coupled together that belong as two separate domains
  with a declared, codified integration (two lifecycles sharing one mutable work folder, or pricing
  math split across two packages with different conventions). Test: changing one forces the other
  to rerun, or callers have to coordinate through side-files and flags.
- **A hidden domain** is a domain engulfed inside another — either as a module that should be its
  own feature or package, or an undeclared/informal reliance on another system (a "dataset" that is
  both paid labels and a rebuildable build, or train/serve feature assembly duplicated across
  callers). Test: the parts have different versions, retention, owners, or drift risk.
- **A shadow domain** is a missing domain or policy not previously noticed that pressures you
  toward hacks or compromises (re-keying when ids move, job admission, a missing cross-sectional
  summary dataset, or a missing target-population registry). Test: you catch yourself accepting a
  workaround, scattering ad-hoc logic, or guessing at coverage because no owner exists.

## When to check

- **Before a multi-step plan:** scan for compromises or workarounds in the plan — a workaround is
  often a shadow domain asking to be named first.
- **After a milestone lands** (before starting the next ticket in a sequence): look back at what
  the work just taught. Did it expose a mixed lifecycle, duplicated contract, or missing shared
  piece? Adjust the plan order before building more on top of it.

## What to do

When you find one: name it in the domain's words, write down what it owns and its contract with
its neighbours (inputs, outputs, versions), give it a module or package (or a self-contained ticket
if it should not block the current pass), add it to the ownership map, and note it in the ticket.
Ask the owner only when the split changes what was asked for. As the feature grows, keep its
internal boundaries explicit, so each part can change without the others.
