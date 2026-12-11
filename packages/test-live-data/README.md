# test-live-data

A pytest plugin: fast tests never read live data (an archive drive, a live store). A repo turns it
on in its pytest settings; until then it does nothing.

```toml
[dependency-groups]
dev = ["vibes-test-live-data"]  # a git source pinned to test-live-data@<version>

[tool.pytest.ini_options]
live_data_roots = [".archive", ".local/store", "/Volumes/Archive", "~/.cache/huggingface", "$HF_HOME"]
live_data_baseline = "live-data-baseline.txt"  # optional: offenders still burning down
```

- A fast test that opens, stats, lists or connects to a path under a root fails, naming the path.
- A root may start with `~` or name `$VAR`; a root whose variable is unset is skipped. List the
  Hugging Face cache (`~/.cache/huggingface`, `$HF_HOME`): tests never load an HF model or
  tokenizer; they stub it at the boundary.
- `@pytest.mark.slow` together with `@pytest.mark.live_data` lets a justified real-data test read
  it; `live_data` alone is a usage error.
- Each baseline line is a test id that may still read live data; a baselined test that no longer
  does is listed at the end of the run, to come out of the file.

## What's here

- `vibes_test_live_data`: the plugin (loaded through its `pytest11` entry point).

How it works: [docs/](docs/test-live-data.md).
