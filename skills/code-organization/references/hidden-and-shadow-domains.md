# Hidden and shadow domains

A ticket or a plan is written above the work, without the context the work brings, so it names
the obvious parts and glosses over the rest. That is expected, not a flaw in the ticket. Part of
landing any feature is finding what it left out and organizing it:

- **A hidden domain** is two domains lumped under one name (a "dataset" that is both the paid
  labels and the rebuildable build). Test: the parts have different versions, retention, owners
  or failure modes.
- **A shadow domain** is work that already happens with no owner (re-keying when ids move, job
  admission, a review queue). Test: code for it is scattered, repeated, or lives in scratch.

When you find one: name it in the domain's words, write down what it owns and its contract with
its neighbours (inputs, outputs, versions), give it a module or package, add it to the ownership
map, and say so in the ticket. Ask the owner only when the split changes what was asked for. As
the feature grows, keep its internal boundaries explicit, so each part can change without the
others.
