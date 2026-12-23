#!/usr/bin/env bash
set -Eeuo pipefail
umask 022
[[ $EUID == 0 && $# == 2 && "$1" =~ ^/tmp/idg-publicacao\.[A-Za-z0-9]+$ && "$2" =~ ^[0-9a-f]{40}$ ]]
stage=$1
sha=$2
base=/srv/inimigos-do-gol
release="$base/releases/$sha"
previous="$base/releases/54af2207b21f2c0176e22bdd93b0eb06a05bb98f"
node=/opt/inimigos-do-gol/node/bin/node
account=inimigos-do-gol
data=/var/lib/inimigos-do-gol/production.sqlite
if [[ "$(readlink -f "$base/current")" == "$release" ]]; then
    echo 'Versao ja ativa; nenhuma nova migracao.'
    exit 0
fi
[[ "$(readlink -f "$base/current")" == "$previous" && ! -e "$release" ]]
systemctl is-active --quiet inimigos-do-gol.service
systemctl is-active --quiet inimigos-do-gol-backup.timer
shared_before=$(systemctl show myfinances-cd-web.service myfinances-cd-tunnel.service -p Id -p MainPID -p ActiveState)
shared_http_before=$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:8787/)
cd "$stage"
sha256sum -c checksums.txt
bash -n activate-release.sh
install -d -m 0755 "$release/api" "$release/web-public" "$release/web-admin"
python3 -m zipfile -e api-linux-x64.zip "$stage/api-zip"
tar -xzf "$stage/api-zip/api-linux-x64.tar.gz" --no-same-owner --no-same-permissions -C "$release/api"
python3 -m zipfile -e web-public.zip "$release/web-public"
python3 -m zipfile -e web-admin.zip "$release/web-admin"
[[ -f "$release/api/dist/server.js" && -f "$release/web-public/index.html" && -f "$release/web-admin/index.html" ]]
grep -Eq 'minPasswordLength:[[:space:]]*8([,[:space:]}]|$)' "$release/api/dist/auth.js"
qa=$(mktemp -d /var/lib/inimigos-do-gol/preflight-publicacao.XXXXXXXX)
cleanup() { rm -f -- "$qa/copy.sqlite" "$qa/copy.sqlite-wal" "$qa/copy.sqlite-shm" "$qa/copy.sqlite-journal"; rmdir -- "$qa"; }
trap cleanup EXIT
chown "$account:$account" "$qa"
runuser -u "$account" -- env DATABASE_PATH="$data" "$node" "$release/api/dist/db/backup-cli.js" backup "$qa/copy.sqlite"
runuser -u "$account" -- env DATABASE_PATH="$qa/copy.sqlite" "$node" "$release/api/dist/db/migrate.js"
runuser -u "$account" -- "$node" "$release/api/dist/db/backup-cli.js" verify "$qa/copy.sqlite"
echo 'Migracoes verificadas em copia isolada.'
cleanup
trap - EXIT
bash "$stage/activate-release.sh" "$sha"
[[ "$(readlink -f "$base/current")" == "$release" ]]
curl -fsS --max-time 5 http://127.0.0.1:3137/api/health; echo
curl -fsS --max-time 5 -H 'Host: inimigosdogol.com.br' http://127.0.0.1:3137/api/public/season -o /dev/null
[[ $(curl -sS --max-time 5 -H 'Host: gestao.inimigosdogol.com.br' -o /dev/null -w '%{http_code}' http://127.0.0.1:3137/api/admin/players) == 401 ]]
[[ "$shared_before" == "$(systemctl show myfinances-cd-web.service myfinances-cd-tunnel.service -p Id -p MainPID -p ActiveState)" ]]
[[ "$shared_http_before" == "$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:8787/)" ]]
echo "Versao $sha ativa; MyFinances preservado."
