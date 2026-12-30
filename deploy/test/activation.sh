#!/usr/bin/env bash
set -Eeuo pipefail

# Cada cenário roda em outro processo para preservar a semântica de set -e e ERR.
if [[ $# == 0 ]]; then
  for scenario in success migration health unguarded timer; do
    status=0
    output=$(bash "$0" "$scenario") || status=$?
    if [[ "$scenario" == success ]]; then
      [[ "$status" == 0 && "$output" == released ]]
    else
      [[ "$status" == 1 && "$output" == restored ]]
    fi
    echo "OK: $scenario"
  done
  exit 0
fi

source "$(dirname "${BASH_SOURCE[0]}")/../activate-release.sh"
scenario=$1
work=$(mktemp -d)
marker="$work/activating"
trap 'rmdir "$work" || exit 3' EXIT
release=candidate
previous=previous
service=api
timer=timer
backup_dir=$work
database="$work/production.sqlite"
(
  run_api() { [[ "$2" == verify-restore && "$3" == "$database" && "$valid" == yes ]]; }
  valid=yes
  if verify_operational_database 2>/dev/null; then exit 3; fi
  : > "$database"
  if verify_operational_database 2>/dev/null; then exit 3; fi
  printf 'fixture' > "$database"
  valid=no
  if verify_operational_database; then exit 3; fi
  valid=yes
  verify_operational_database
  unlink "$database"
)
snapshot="$work/before.sqlite"
account=test
restored=no
verified=no
current=$previous
install() {
  [[ -d "$marker" ]] || exit 3
  if [[ "$1" == -o ]]; then
    [[ "$7" == "$snapshot" && "$8" == "$database" ]] || exit 3
    restored=yes
  fi
}
run_api() {
  [[ -d "$marker" ]] || exit 3
  if [[ "${2:-}" == verify ]]; then
    [[ "$restored" == yes && "$3" == "$database" ]] || exit 3
    verified=yes
  else
    [[ "$scenario" != migration ]]
  fi
}
swap_link() { current=$1; }
curl() { if [[ "$scenario" == unguarded ]]; then printf 401; else printf 503; fi; }
health() {
  if [[ "$current" == "$previous" ]]; then
    [[ ! -e "$marker" && "$verified" == yes ]] || exit 3
    echo restored
  else
    [[ -d "$marker" ]] || exit 3
    [[ "$scenario" != health ]]
  fi
}
systemctl() {
  case "$1" in
    show) echo 0 ;;
    stop|enable) [[ -d "$marker" ]] || exit 3 ;;
    start)
      if [[ "$current" == "$previous" ]]; then
        [[ ! -e "$marker" ]] || exit 3
      else
        [[ -d "$marker" ]] || exit 3
        [[ "$2" != "$timer" || "$scenario" != timer ]]
      fi ;;
    *) exit 3 ;;
  esac
}
activate_candidate
[[ ! -e "$marker" && "$current" == "$release" ]]
echo released
