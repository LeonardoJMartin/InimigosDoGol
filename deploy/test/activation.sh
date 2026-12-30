#!/usr/bin/env bash
set -Eeuo pipefail

# Cada cenário roda em outro processo para preservar a semântica de set -e e ERR.
if [[ $# == 0 ]]; then
  for scenario in backup-query backup-disabled backup-copy backup-ready success migration health unguarded timer; do
    status=0
    output=$(bash "$0" "$scenario") || status=$?
    if [[ "$scenario" == backup-* ]]; then
      expected_status=1
      case "$scenario" in
        backup-query) expected=$'stop timer\nquery failed\nstart timer' ;;
        backup-disabled) expected=$'stop timer\nquery failed' ;;
        backup-copy) expected=$'stop timer\nstop api\nbackup\nstart api\nstart timer' ;;
        backup-ready) expected_status=0; expected=$'stop timer\nstop api\nbackup\nactivate' ;;
      esac
      [[ "$status" == "$expected_status" && "$output" == "$expected" ]] || {
        printf 'D1 %s: esperado [%s], obtido [%s], saída %s\n' "$scenario" "$expected" "$output" "$status" >&2
        exit 1
      }
    elif [[ "$scenario" == success ]]; then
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
if [[ "$scenario" == backup-* ]]; then
  # Execute a sequência real após o provisionamento sem tocar nos serviços do host.
  systemctl() {
    case "$1:$2" in
      show:timer) if [[ "$scenario" == backup-disabled ]]; then echo inactive; else echo active; fi ;;
      stop:timer|start:timer|stop:api|start:api) echo "$*" ;;
      show:api) echo 0 ;;
      show:inimigos-do-gol-backup.service)
        if [[ "$scenario" == backup-query || "$scenario" == backup-disabled ]]; then
          echo 'query failed' >&3
          return 1
        fi
        echo inactive ;;
      *) exit 3 ;;
    esac
  }
  verify_operational_database() { :; }
  ss() { :; }
  run_api() { [[ "$2" == backup ]] || exit 3; echo backup; [[ "$scenario" != backup-copy ]]; }
  activate_candidate() { echo activate; exit 0; }
  exec 3>&1
  source <(sed -n '/^verify_operational_database$/,$p' "$(dirname "${BASH_SOURCE[0]}")/../activate-release.sh")
  exit 3
fi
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
