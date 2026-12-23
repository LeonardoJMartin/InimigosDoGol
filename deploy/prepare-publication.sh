#!/usr/bin/env bash
set -Eeuo pipefail
umask 027
[[ $EUID == 0 && $# == 2 && "$1" =~ ^/tmp/idg-publicacao\.[A-Za-z0-9]+$ && "$2" =~ ^[0-9a-f]{40}$ ]]
stage="$1"
expected="$2"
base=/srv/inimigos-do-gol
node=/opt/inimigos-do-gol/node/bin/node
account=inimigos-do-gol
config=/etc/caddy/Caddyfile
marker=/etc/caddy/idg-publication.sha256
[[ -f "$stage/Caddyfile" && -f "$base/current/api/dist/server.js" ]]
[[ -f "$base/current/web-public/index.html" && -f "$base/current/web-admin/index.html" ]]
[[ "$(readlink -f "$base/current")" == "$base/releases/$expected" ]]
systemctl is-active --quiet inimigos-do-gol.service
systemctl is-active --quiet inimigos-do-gol-backup.timer
shared_before=$(systemctl show myfinances-cd-web.service myfinances-cd-tunnel.service -p Id -p MainPID -p ActiveState)
shared_http_before=$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:8787/)
curl -fsS --max-time 5 http://127.0.0.1:3137/api/health
echo
curl -fsS --max-time 5 -H 'Host: inimigosdogol.com.br' http://127.0.0.1:3137/api/public/season -o /dev/null

# Do not overwrite an existing installation or take a port from another service.
if command -v caddy >/dev/null 2>&1; then
    if [[ -f "$marker" && -f "$config" ]] && sha256sum -c "$marker" && cmp -s "$stage/Caddyfile" "$config"; then
        echo 'Configuracao IDG existente reconhecida.'
    else
        echo 'Caddy ja existe com configuracao nao reconhecida; nenhuma alteracao feita.' >&2
        exit 1
    fi
else
    [[ -z "$(ss -H -ltn 'sport = :80 or sport = :443')" ]] || { echo 'Portas 80/443 ocupadas; interrompido.' >&2; exit 1; }
    echo 'Instalando apenas Caddy e dependencias necessarias pelo repositorio APT configurado.'
    apt-get update
    DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends caddy
    systemctl disable --now caddy
    caddy validate --config "$stage/Caddyfile" --adapter caddyfile
    if [[ -f "$config" ]]; then
      install -m 0600 "$config" "/root/Caddyfile.idg-before-$(date -u +%Y%m%dT%H%M%SZ)"
    fi
    install -m 0644 "$stage/Caddyfile" "$config"
    sha256sum "$config" > "$marker"
    chmod 0600 "$marker"
fi
caddy validate --config "$config" --adapter caddyfile
runuser -u caddy -- test -r "$base/current/web-public/index.html"
runuser -u caddy -- test -r "$base/current/web-admin/index.html"

# Provision the operational account only if absent. Credentials stay on the remote terminal.
(
    set -a
    source /etc/inimigos-do-gol/api.env
    set +a
    [[ "$DATABASE_PATH" == /var/lib/inimigos-do-gol/production.sqlite ]]
    [[ "$HOST" == 127.0.0.1 && "$PORT" == 3137 ]]
    [[ "$ADMIN_ORIGIN" == https://gestao.inimigosdogol.com.br && "$PUBLIC_ORIGIN" == https://inimigosdogol.com.br ]]
    [[ -n "${BETTER_AUTH_SECRET:-}" && "${#BETTER_AUTH_SECRET}" -ge 32 ]]
    cd "$base/current/api"
    count=$(runuser -u "$account" --preserve-environment -- "$node" --input-type=commonjs -e 'const D=require("better-sqlite3"); const db=new D(process.env.DATABASE_PATH,{readonly:true,fileMustExist:true}); console.log(db.prepare("select count(*) as n from administrators").get().n); db.close()')
    if [[ "$count" == 0 ]]; then
        if ! grep -Eq 'minPasswordLength:[[:space:]]*8([,[:space:]}]|$)' dist/auth.js; then
            echo 'A versao ativa ainda nao aceita o minimo de 8 caracteres. Implante a versao aprovada com a nova regra antes do cadastro.' >&2
            exit 1
        fi
        echo 'Crie a conta administrativa operacional. Use uma senha exclusiva com pelo menos 8 caracteres.'
        read -r -p 'Nome da pessoa administradora: ' ADMIN_NAME
        read -r -p 'E-mail: ' ADMIN_EMAIL
        read -r -s -p 'Senha: ' ADMIN_PASSWORD; echo
        read -r -s -p 'Confirme a senha: ' confirm; echo
        [[ -n "$ADMIN_NAME" && "$ADMIN_EMAIL" == *@* && "${#ADMIN_PASSWORD}" -ge 8 && "$ADMIN_PASSWORD" == "$confirm" ]] || { echo 'Nome ou credenciais invalidos; tente novamente.' >&2; exit 1; }
        unset confirm
        export ADMIN_NAME ADMIN_EMAIL ADMIN_PASSWORD
        runuser -u "$account" --preserve-environment -- "$node" dist/provision-admin.js
        unset ADMIN_NAME ADMIN_EMAIL ADMIN_PASSWORD
    elif [[ "$count" =~ ^[1-9][0-9]*$ ]]; then
        echo 'Contas administrativas existentes preservadas.'
    else
        echo 'Quantidade inesperada de administradores; interrompido.' >&2; exit 1
    fi
)
echo '=== Firewall local (somente diagnostico) ==='
if command -v ufw >/dev/null; then ufw status verbose || true; fi
if command -v iptables >/dev/null; then iptables -S INPUT || true; fi
if command -v ip6tables >/dev/null; then ip6tables -S INPUT || true; fi
echo '=== Confirmacao dos servicos compartilhados ==='
[[ "$(systemctl show myfinances-cd-web.service myfinances-cd-tunnel.service -p Id -p MainPID -p ActiveState)" == "$shared_before" ]]
[[ "$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:8787/)" == "$shared_http_before" ]]
curl -fsS --max-time 5 http://127.0.0.1:3137/api/health
echo
echo 'PREPARACAO OK: Caddy configurado/validado; credenciais prontas. Nenhuma porta de firewall foi alterada. A ativacao HTTPS depende de DNS e liberacao de ingresso.'
