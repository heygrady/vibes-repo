#!/bin/bash
# The daily clean-up of a Mac, through launchd: once for the machine, the agent CLIs' history over
# 7 days old (`repo-doctor machine --prune --apply`, with the first repo's repo-doctor); then in each
# repo `yarn storage:expire --apply` (which also removes idle git worktrees), `vibes_store.cache
# evict` where the repo declares a fetch cache, and `vibes-scheduler clean` for each host of kind
# `local`.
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

# Trim the fetch cache to its budget, where storage/homes.json declares one.
evict_cache() {
  grep -q '"cache"' storage/homes.json 2>/dev/null || return 0
  .venv/bin/python -m vibes_store.cache evict
}

clean_jobs() {
  local hosts host
  hosts="$(local_hosts)" || return 1
  for host in $hosts; do
    .venv/bin/vibes-scheduler clean --older-than 7d --host "$host" || return 1
  done
}

run() {
  local failed="" repo
  echo "== $(date '+%Y-%m-%d %H:%M') this machine"
  (cd "$1" && yarn repo-doctor machine --prune --apply) || failed=" machine"
  for repo in "$@"; do
    echo "== $(date '+%Y-%m-%d %H:%M') $repo"
    (cd "$repo" && yarn storage:expire --apply) || failed="$failed $(basename "$repo")"
    (cd "$repo" && evict_cache) || failed="$failed $(basename "$repo")-cache"
    (cd "$repo" && clean_jobs) || failed="$failed $(basename "$repo")-jobs"
  done
  [ -z "$failed" ] && return 0
  echo "FAILED:$failed"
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
  *) sed -n '2,12p' "$self"; exit 2 ;;
esac
