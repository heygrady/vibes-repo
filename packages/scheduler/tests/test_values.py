"""Design goal: `${KEY}` and `${KEY:-default}` are substituted literally; a missing required
placeholder survives so a later check can name it; nothing is ever evaluated by a shell."""

from vibes_scheduler.values import subst


def test_values_defaults_and_missing() -> None:
    job = {"a": "${X}-${Y:-d}", "b": ["${Z}", {"c": "$(rm -rf /)"}]}
    out = subst(job, {"X": "1"})
    assert out == {"a": "1-d", "b": ["${Z}", {"c": "$(rm -rf /)"}]}
