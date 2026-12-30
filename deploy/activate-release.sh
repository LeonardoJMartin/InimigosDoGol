#!/usr/bin/env bash
set -Eeuo pipefail
umask 0077

run_api() { runuser -u "$account" --preserve-environment -- "$node" "$@"; }
verify_operational_database() {
  [[ -f "$database" && -s "$database" ]] || { echo 'Banco ausente ou vazio. Confira o volume e o provisionamento.' >&2; return 1; }
  run_api "$release/api/dist/db/backup-cli.js" verify-restore "$database"
}
swap_link() {
  ln -s "$1" "$base/.current-$PPID-$$" || return 1
  mv -Tf "$base/.current-$PPID-$$" "$base/current"
}
health() {
  for attempt in {1..20}; do
    pid=$(systemctl show "$service" -p MainPID --value)
    if systemctl is-active --quiet "$service" && [[ "$pid" =~ ^[1-9][0-9]*$ ]] &&
       ss -H -ltnp 'sport = :3137' | grep -Fq "pid=$pid," &&
       curl -fsS --max-time 2 http://127.0.0.1:3137/api/health | grep -q '"status":"ok"' &&
       curl -fsS --max-time 5 -H 'Host: inimigosdogol.com.br' http://127.0.0.1:3137/api/public/season -o /dev/null; then
      return 0
    fi
    sleep 1
  done
  return 1
}

rollback() {
  trap - ERR
  set +e
  echo 'Falha de ativação. Restaurando a versão anterior.' >&2
  systemctl stop "$service" || exit 2
  [[ "$(systemctl show "$service" -p MainPID --value)" == 0 ]] || exit 2
  if [[ -n "$snapshot" ]]; then
    # O serviço está parado. Preserve o estado que falhou para diagnóstico.
    failed="$backup_dir/failed-$(date -u +%Y%m%dT%H%M%SZ)-${release##*/}"
    install -d -m 0700 "$failed" || exit 2
    for file in "$database" "$database-wal" "$database-shm"; do
      if [[ -e "$file" ]]; then mv "$file" "$failed/" || exit 2; fi
    done
    install -o "$account" -g "$account" -m 0600 "$snapshot" "$database" || exit 2
    if ! run_api "$release/api/dist/db/backup-cli.js" verify "$database"; then exit 2; fi
  fi
  if [[ -d "$marker" ]]; then rmdir "$marker" || exit 2; fi
  if [[ -n "$previous" ]]; then
    swap_link "$previous" || exit 2
    systemctl start "$service" "$timer" || exit 2
    health || exit 2
  elif [[ -L "$base/current" ]]; then
    unlink "$base/current"
  fi
  exit 1
}

activate_candidate() {
  trap rollback ERR
  mkdir "$marker"
  run_api "$release/api/dist/db/migrate.js"
  swap_link "$release"
  systemctl start "$service"
  health
  [[ "$(curl -sS --max-time 5 -H 'Host: gestao.inimigosdogol.com.br' -o /dev/null -w '%{http_code}' http://127.0.0.1:3137/api/admin/players)" == 503 ]]
  systemctl enable "$service" "$timer"
  systemctl start "$timer"
  # Depois de liberar a gestão, nenhuma falha pode restaurar a cópia anterior.
  trap - ERR
  rmdir "$marker"
}

if [[ "${BASH_SOURCE[0]}" != "$0" ]]; then return; fi

# Execute como root após preparar o diretório da versão e instalar as unidades.
[[ $# == 1 && $1 =~ ^[0-9a-f]{7,40}$ && $EUID == 0 ]]
base=/srv/inimigos-do-gol
release="$base/releases/$1"
database=/var/lib/inimigos-do-gol/production.sqlite
backup_dir=/var/backups/inimigos-do-gol
node=/opt/inimigos-do-gol/node/bin/node
service=inimigos-do-gol.service
timer=inimigos-do-gol-backup.timer
account=inimigos-do-gol
marker=/run/inimigos-do-gol-activating

exec 9>/run/lock/inimigos-do-gol-deploy.lock
flock -n 9
[[ -f "$release/api/dist/server.js" && -f "$release/web-public/index.html" && -f "$release/web-admin/index.html" ]]
[[ -f "$release/api/dist/activation.js" && ! -e "$marker" ]] || { echo 'Verifique a proteção de ativação da API e o marcador de manutenção.' >&2; exit 1; }
[[ "$(uname -m)" == x86_64 && "$("$node" -p 'process.versions.node.split(".")[0]')" == 24 ]]
[[ ! -e "$base/current" || -L "$base/current" ]]
previous=
if [[ -L "$base/current" ]]; then previous=$(readlink -f "$base/current"); fi
[[ -z "$previous" || "$previous" == "$base/releases/"* ]]
[[ "$previous" != "$release" ]]

set -a
source /etc/inimigos-do-gol/api.env
set +a
[[ "$DATABASE_PATH" == "$database" && "$HOST" == 127.0.0.1 && "$PORT" == 3137 ]]
export NODE_ENV=production
# Até a primeira ativação exige provisionamento. Valide antes de parar a versão atual.
verify_operational_database
snapshot="$backup_dir/pre-deploy-$(date -u +%Y%m%dT%H%M%SZ)-$1.sqlite"
(
  # Antes da migração, só é preciso retomar os serviços que foram interrompidos.
  resume_timer=no
  resume_api=no
  timer_state=$(systemctl show "$timer" -p ActiveState --value)
  case "$timer_state" in
    active|activating|reloading) resume_timer=yes ;;
    inactive|failed) ;;
    *) echo 'Estado do timer de backup indefinido. Ativação interrompida.' >&2; exit 1 ;;
  esac
  resume_before_migration() {
    local status=$?
    if [[ "$resume_api" == yes ]]; then systemctl start "$service" || status=2; fi
    if [[ "$resume_timer" == yes ]]; then systemctl start "$timer" || status=2; fi
    exit "$status"
  }
  trap resume_before_migration EXIT
  systemctl stop "$timer"
  # Aguarde uma eventual execução do backup sem finalizar o processo à força.
  for attempt in {1..120}; do
    backup_state=$(systemctl show inimigos-do-gol-backup.service -p ActiveState --value)
    case "$backup_state" in inactive|failed) break ;; esac
    sleep 1
  done
  [[ "$backup_state" == inactive || "$backup_state" == failed ]]
  systemctl stop "$service"
  if [[ -n "$previous" ]]; then resume_api=yes; fi
  [[ "$(systemctl show "$service" -p MainPID --value)" == 0 ]]
  listeners=$(ss -H -ltn 'sport = :3137')
  if [[ -n "$listeners" ]]; then
    resume_api=no
    echo 'Porta 3137 ocupada. API parada. Libere a porta e reinicie a versão anterior.' >&2
    exit 1
  fi
  run_api "$release/api/dist/db/backup-cli.js" backup "$snapshot"
  trap - EXIT
)

activate_candidate
echo "Versão $1 ativa."
