"""`$JOB_LIB`: the shell a parts job needs, staged with every run (docs/drive-jobs.md).

A part is written in scratch and appears under `outputs_dir` in one rename, its marker already
inside, so nothing that files or pulls parts can meet half of one.
"""

from __future__ import annotations

FILE = "job-lib.sh"

# bash 3.2 (macOS) and later; safe under `set -euo pipefail`.
SCRIPT = r"""# drive_in NAME    prints an input's folder, waiting for one marked `later`
# part_done NAME   true when NAME is finished: filed by this run, or whole here
# part_open NAME   prints a new empty folder to write NAME in
# part_close NAME  NAME is whole: it moves to the job's outputs with its marker
part_marker=${DRIVE_MARKER:-DONE}

part_name() {
  case "/$1/" in
    *//* | */./* | */../*) echo "[part] not a part name: '$1'" >&2; return 2 ;;
  esac
}

drive_in() {
  local name path said=
  name=$(printf %s "$1" | tr '[:lower:]' '[:upper:]')
  eval "path=\${DRIVE_IN_$name:-}"
  if [ -z "$path" ]; then echo "[drive] no input is named '$1'" >&2; return 2; fi
  until [ -e "$path" ]; do
    if [ -f "$DRIVE_STATE/late-$1.failed" ]; then
      echo "[drive] input $1 did not come: $(cat "$DRIVE_STATE/late-$1.failed")" >&2; return 1
    fi
    if [ -z "$said" ]; then echo "[drive] waiting for input $1" >&2; said=1; fi
    sleep 2
  done
  echo "$path"
}

part_done() {
  part_name "$1" || return
  if [ -f "${DRIVE_DONE:-}" ] && grep -qxF -- "$1" "$DRIVE_DONE"; then return 0; fi
  [ -f "${JOB_OUT_DIR:?}/$1/$part_marker" ]
}

part_open() {
  part_name "$1" || return
  rm -rf "${SCRATCH:?}/parts/$1"
  mkdir -p "$SCRATCH/parts/$1" && echo "$SCRATCH/parts/$1"
}

part_close() {
  part_name "$1" || return
  local from="${SCRATCH:?}/parts/$1" to="${JOB_OUT_DIR:?}/$1"
  if [ -z "$(ls -A "$from" 2>/dev/null)" ]; then echo "[part] $1 is empty" >&2; return 1; fi
  echo 0 > "$from/$part_marker" && mkdir -p "$(dirname "$to")" && rm -rf "$to" && mv "$from" "$to"
}
"""
