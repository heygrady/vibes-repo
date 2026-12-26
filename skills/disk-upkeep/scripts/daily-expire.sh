#!/bin/bash
# The daily clean-up of a Mac, through launchd: once for the machine, the agent CLIs' history over
# 7 days old (`repo-doctor machine --prune --apply`, with the first repo's repo-doctor), and every
# rebuildable folder of every project out of Time Machine (`--backup-scope --apply`); then in each
# repo `yarn storage:expire --apply` (which also removes idle git worktrees); where the repo
# declares a fetch cache, `vibes_store.cache file --unfiled` (what only the cache has goes to Drive)
# and then `evict`; where `scheduler.json` has a `driveRoot`, `storage --gdrive --fix` (expired
# scratch on Drive goes to Drive's trash); and `vibes-scheduler clean` for each host of kind
# `local`. Then, where the repo's vibes-scheduler knows run holds (`host hold`): `clean` on each
# other host that answers over ssh (not Colab or a rented pod), the Drive check once a week, and
# at the end of the log one `places` table for all the repos; its last line names what is over
# budget or growing fast. A host that does not answer is one line and never fails the night.
# Last, every project folder beside the repos (and beside this checkout) over 10 GiB, with its
# biggest folders and one notification (ADR 0006).
#
#   daily-expire.sh install <repo folder>...   schedule it, 04:30 daily (or at the next wake)
#   daily-expire.sh run <repo folder>...       what launchd calls: every repo, one after another
#   daily-expire.sh uninstall                  stop it
#
# Log: ~/Library/Logs/vibes-storage-expire.log. A failure also shows a notification.
set -u
label=dev.vibes.storage-expire
plist="$HOME/Library/LaunchAgents/$label.plist"
log="$HOME/Library/Logs/vibes-storage-expire.log"
self="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
export PATH="$HOME/.local/share/vite-plus/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"

# The names of this repo's scheduler hosts that are this machine.
local_hosts() {
  [ -f scheduler.json ] || return 0
  node -e '
    const read = (file) => JSON.parse(require("fs").readFileSync(file, "utf8"));
    for (const [name, host] of Object.entries(read(read("scheduler.json").hosts).hosts))
      if (host.kind === "local") console.log(name);'
}

# File on Drive what was written into the fetch cache, so that `evict` may free it later. An older
# vibes-store has no `--unfiled`. A failure is said and never fails the night.
file_unfiled() {
  grep -q '"cache"' storage/homes.json 2>/dev/null || return 0
  .venv/bin/python -m vibes_store.cache file --help 2>/dev/null | grep -q -- --unfiled || return 0
  local out
  out="$(.venv/bin/python -m vibes_store.cache file --unfiled 2>&1)" ||
    echo "cache: not everything unfiled could be filed; it stays local"
  printf '%s\n' "$out" | tail -30
}

# Trim the fetch cache to its budget, where storage/homes.json declares one. Still over because the
# rest is in use or held is a line, not a failure: the next night takes it.
evict_cache() {
  grep -q '"cache"' storage/homes.json 2>/dev/null || return 0
  local out
  out="$(.venv/bin/python -m vibes_store.cache evict 2>&1)" && { printf '%s\n' "$out"; return 0; }
  printf '%s\n' "$out"
  printf '%s\n' "$out" | grep -qE '^cache: [0-9.]+ GiB of' || return 1 # it did not get to the end
  ! printf '%s\n' "$out" | grep -qE 'cannot (check|list)' || return 1
  echo "cache: still over its budget: the rest is in use or held"
}

# Expired scratch on Drive goes to Drive's trash. An older scheduler says "not built yet".
drive_expired() {
  [ -f scheduler.json ] || return 0
  node -e 'process.exit(JSON.parse(require("fs").readFileSync("scheduler.json")).driveRoot ? 0 : 1)' ||
    return 0
  local out
  out="$(.venv/bin/vibes-scheduler storage --gdrive --fix </dev/null 2>&1)"
  printf '%s\n' "$out" | grep -E 'drive fix|not built yet' | tail -40
  printf '%s\n' "$out" | grep -qE 'drive fix|not built yet|storage on Drive' ||
    echo "drive fix: did not run: $(printf '%s\n' "$out" | tail -1)"
}

clean_jobs() {
  local hosts host
  hosts="$(local_hosts)" || return 1
  for host in $hosts; do
    .venv/bin/vibes-scheduler clean --older-than 7d --host "$host" || return 1
  done
}

# This repo's lasting remote hosts, one "name ssh-destination" a line.
remote_hosts() {
  [ -f scheduler.json ] || return 0
  node -e '
    const read = (file) => JSON.parse(require("fs").readFileSync(file, "utf8"));
    for (const [name, host] of Object.entries(read(read("scheduler.json").hosts).hosts))
      if (!["colab", "local", "runpod"].includes(host.kind) && host.ssh)
        console.log(name, host.ssh);'
}

# An older vibes-scheduler would delete held runs, so the passes below need one that knows holds.
knows_holds() {
  .venv/bin/vibes-scheduler host hold --help >/dev/null 2>&1
}

# The retention pass on each remote host that answers; only what changed or needs a look is kept.
clean_hosts() {
  [ -f scheduler.json ] || return 0
  if ! knows_holds; then
    echo "hosts: not cleaned: this repo's vibes-scheduler has no run holds yet (upgrade it)"
    return 0
  fi
  local hosts host dest out failed=0
  hosts="$(remote_hosts)" || return 1
  while read -r host dest; do
    [ -n "$host" ] || continue
    if ! ssh -n -o BatchMode=yes -o ConnectTimeout=10 "$dest" true >/dev/null 2>&1; then
      echo "$host: does not answer; not cleaned tonight"
      continue
    fi
    if out="$(.venv/bin/vibes-scheduler clean --older-than 7d --host "$host" </dev/null 2>&1)"; then
      printf '%s\n' "$out" | grep -E 'removed|freeing|refused|no copy on Drive|WARNING|HOLD'
    else
      printf '%s: clean failed\n%s\n' "$host" "$(printf '%s\n' "$out" | tail -5)"
      failed=1
    fi
  done <<<"$hosts"
  return $failed
}

# The Drive check, once a week: its findings never fail the night.
drive_weekly() {
  [ -f scheduler.json ] && knows_holds || return 0
  local stamp out
  stamp="$HOME/Library/Logs/vibes-storage-drive-$(basename "$PWD").stamp"
  [ -n "$(find "$stamp" -mtime -7 2>/dev/null)" ] && return 0
  out="$(.venv/bin/vibes-scheduler storage --gdrive </dev/null 2>&1)"
  # a report has a "red" or "green" line; anything else is a check that did not run
  if printf '%s\n' "$out" | grep -qE '(red|warning|green)'; then
    printf '%s\n' "$out" | head -20
    touch "$stamp"
  else
    printf 'Drive check did not run:\n%s\n' "$(printf '%s\n' "$out" | tail -3)"
  fi
}

# One table of every place, for all the repos that have a scheduler with `places`.
places_table() {
  local repo first="" with=()
  for repo in "$@"; do
    [ -f "$repo/scheduler.json" ] && (cd "$repo" && knows_holds) || continue
    if [ -z "$first" ]; then first="$repo"; else with+=(--with "$repo"); fi
  done
  [ -n "$first" ] || return 0
  (cd "$first" && .venv/bin/vibes-scheduler places ${with[@]+"${with[@]}"} </dev/null) ||
    echo "places: the table could not be made"
}

# The project folders over the budget, biggest first, each with its three biggest folders.
over_budget_projects() {
  local limit_gib=10 repo roots root dir kib over=""
  roots="$({ dirname "$(cd "$(dirname "$self")/../../.." && pwd)"; for repo in "$@"; do dirname "$repo"; done; } | sort -u)"
  local sizes
  sizes="$(while read -r root; do
    for dir in "$root"/*/; do
      dir="${dir%/}"
      printf '%s\n' "$roots" | grep -qxF "$dir" && continue # a folder of projects, not a project
      kib="$(du -xsk "$dir" 2>/dev/null | cut -f1)"
      [ "${kib:-0}" -gt $((limit_gib * 1048576)) ] && printf '%s\t%s\n' "$kib" "$dir"
    done
  done <<<"$roots" | sort -rn)"
  [ -n "$sizes" ] || { echo "projects: every one is under $limit_gib GiB"; return 0; }
  while IFS=$'\t' read -r kib dir; do
    echo "project over $limit_gib GiB: $((kib / 1048576)) GiB $dir"
    du -xk -d 2 "$dir" 2>/dev/null | sort -rn | awk -v top="$dir" -v lead="$dir/.local" \
      '$2 != top && $2 != lead && n < 3 {printf "    %.1f GiB %s\n", $1 / 1048576, substr($2, length(top) + 2); n++}'
    over="$over $(basename "$dir") $((kib / 1048576)) GiB,"
  done <<<"$sizes"
  osascript -e "display notification \"${over%,}\" with title \"Projects over $limit_gib GiB\"" >/dev/null 2>&1
  return 0
}

# Every rebuildable folder out of Time Machine: the shared caches and all projects, not only these.
# An older repo-doctor has no such step. It deletes nothing, and never fails the night.
backup_scope() {
  (cd "$1" && yarn repo-doctor machine --help 2>/dev/null | grep -q -- --backup-scope) || return 0
  (cd "$1" && yarn repo-doctor machine --backup-scope --apply 2>&1 | tail -40)
}

run() {
  local failed="" repo
  echo "== $(date '+%Y-%m-%d %H:%M') this machine"
  (cd "$1" && yarn repo-doctor machine --prune --apply) || failed=" machine"
  backup_scope "$1"
  for repo in "$@"; do
    echo "== $(date '+%Y-%m-%d %H:%M') $repo"
    (cd "$repo" && yarn storage:expire --apply) || failed="$failed $(basename "$repo")"
    (cd "$repo" && file_unfiled)
    (cd "$repo" && evict_cache) || failed="$failed $(basename "$repo")-cache"
    (cd "$repo" && drive_expired)
    (cd "$repo" && clean_jobs) || failed="$failed $(basename "$repo")-jobs"
    (cd "$repo" && clean_hosts) || failed="$failed $(basename "$repo")-hosts"
    (cd "$repo" && drive_weekly)
  done
  [ -n "$failed" ] && echo "FAILED:$failed"
  places_table "$@"
  over_budget_projects "$@"
  [ -z "$failed" ] && return 0
  osascript -e "display notification \"Nothing unsaved was deleted. See vibes-storage-expire.log\" with title \"Daily clean-up failed:$failed\""
  return 1
}

install() {
  local args="" repo path
  for repo in "$@"; do
    path="$(cd "$repo" && pwd)" || exit 1
    grep -q '"storage:expire"' "$path/package.json" || { echo "$path has no storage:expire script" >&2; exit 1; }
    args="$args<string>$path</string>"
  done
  [ -n "$args" ] || { echo "name at least one repo folder" >&2; exit 2; }
  cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$label</string>
<key>ProgramArguments</key><array><string>/bin/bash</string><string>$self</string><string>run</string>$args</array>
<key>StartCalendarInterval</key><dict><key>Hour</key><integer>4</integer><key>Minute</key><integer>30</integer></dict>
<key>StandardOutPath</key><string>$log</string>
<key>StandardErrorPath</key><string>$log</string>
<key>LowPriorityIO</key><true/>
</dict></plist>
PLIST
  plutil -lint "$plist" || exit 1
  launchctl bootout "gui/$UID/$label" 2>/dev/null
  launchctl bootstrap "gui/$UID" "$plist" && echo "scheduled daily at 04:30; log: $log"
}

command="${1:-}"
[ $# -gt 0 ] && shift
case "$command" in
  run) [ $# -gt 0 ] || { echo "name at least one repo folder" >&2; exit 2; }; run "$@" ;;
  install) install "$@" ;;
  uninstall) launchctl bootout "gui/$UID/$label"; rm -f "$plist" ;;
  *) sed -n '2,17p' "$self"; exit 2 ;;
esac
