"""Design goal: `${KEY}` and `${KEY:-default}` are substituted literally; a missing required
placeholder is refused anywhere in the job, naming the variable and the spec; nothing is ever
evaluated by a shell."""

import pytest
from vibes_scheduler.values import require_resolved, subst


def test_values_defaults_and_missing() -> None:
    job = {"a": "${X}-${Y:-d}", "b": ["${Z}", {"c": "$(rm -rf /)"}]}
    out = subst(job, {"X": "1"})
    assert out == {"a": "1-d", "b": ["${Z}", {"c": "$(rm -rf /)"}]}


def test_missing_required_value_raises_naming_it_and_the_spec() -> None:
    job = {"env": {"LIMIT": "${LIMIT}"}, "args": ["--n", "${N}"], "command": "run ${LIMIT}"}
    with pytest.raises(ValueError) as err:
        require_resolved(subst(job, {}), "jobs/x.json")
    msg = str(err.value)
    assert "LIMIT" in msg and "N" in msg and "jobs/x.json" in msg
    assert "$.env.LIMIT" in msg and "$.args[1]" in msg


def test_defaults_resolve() -> None:
    job = {"env": {"A": "${A:-}", "B": "${B:-x}"}}
    out = subst(job, {})
    require_resolved(out, "s.json")
    assert out == {"env": {"A": "", "B": "x"}}


def test_supplied_values_resolve() -> None:
    out = subst({"env": {"A": "${A}"}, "args": ["${B:-d}"]}, {"A": "1", "B": "2"})
    require_resolved(out, "s.json")
    assert out == {"env": {"A": "1"}, "args": ["2"]}
