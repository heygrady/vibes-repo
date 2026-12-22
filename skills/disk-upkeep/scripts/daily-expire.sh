#!/bin/bash
# Run `yarn storage:expire --apply` in each repo once a day on a Mac, through launchd.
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
export PATH="$HOME/.local/share/vite-plus/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"

run() {
  local failed="" repo
  for repo in "$@"; do
    echo "== $(date '+%Y-%m-%d %H:%M') $repo"
    (cd "$repo" && yarn storage:expire --apply) || failed="$failed $(basename "$repo")"
  done
  [ -z "$failed" ] && return 0
  echo "FAILED:$failed"
  osascript -e "display notification \"Kept what was not saved. See vibes-storage-expire.log\" with title \"Storage expiry failed:$failed\""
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
  run) run "$@" ;;
  install) install "$@" ;;
  uninstall) launchctl bootout "gui/$UID/$label"; rm -f "$plist" ;;
  *) sed -n '2,9p' "$self"; exit 2 ;;
esac
