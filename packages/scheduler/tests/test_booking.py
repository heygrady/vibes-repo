"""Design goal: booking lines have one form, read back to find who still holds a heavy slot."""

from vibes_scheduler import booking


def test_lines_round_trip_through_open_busy() -> None:
    busy = booking.busy_line("example-ml", "10:20", 20, 4.2, "GPU", "linker slate")
    assert busy == (
        "- example-ml: heavy busy (10:20, about 20 min, ~4.2 GiB peak, GPU): linker slate."
    )
    log = "\n".join([busy, booking.free_line("example-ml", "10:41", "done")])
    assert booking.open_busy(log) == []
    other = (
        "- example-legacy (stage-c, 10:30): heavy busy (10:30, about 5 min, ~3 GiB peak, CPU): x."
    )
    assert booking.open_busy(busy + "\n" + other) == ["example-ml", "example-legacy"]


def test_a_line_comes_from_the_jobs_own_plan() -> None:
    job = {"name": "j", "max_hours": 0.5, "host": {"gpus": 0}, "plan": {"memory_gib": 3}}
    assert booking.busy_from_job("repo", "09:00", job).startswith(
        "- repo: heavy busy (09:00, about 30 min, ~3 GiB peak, CPU)"
    )
    assert booking.is_heavy(job) and not booking.is_heavy({"host": {"gpus": 0}})
