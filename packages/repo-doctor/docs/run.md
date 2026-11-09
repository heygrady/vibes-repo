# Running repo-doctor

`repo-doctor <command> [options]` (`yarn repo-doctor` in the repo). `--help` lists the
commands, `<command> --help` the options, `--version` prints the package version.

No commands yet: the repo-layer commands (`gh`, `new-repo`, the links group, `storage`, a
repo-only `check`) move here from pkg-doctor one pass at a time, each behind a pkg-doctor alias
until customers have switched. Until then, run them through `pkg-doctor`.

Results go to stdout, messages to stderr. Exit codes: 0 ok, 1 failure, 2 usage (no command, an
unknown command or flag, a missing or extra argument).
