#!/usr/bin/env bash

verify_manifest() (
    cd "$1" || exit 1
    local -a lines
    mapfile -t lines < release-manifest.txt || exit 1
    [[ ${#lines[@]} == 5 && ${lines[0]} == "commit $2" && ${lines[1]} =~ ^run\ [1-9][0-9]*\ [1-9][0-9]*$ ]] || exit 1
    local index=2 name hash
    for name in api-linux-x64.zip web-public.zip web-admin.zip; do
        hash=$(sha256sum --binary "$name") || exit 1
        [[ ${lines[index]} == "${hash:0:64}  $name" ]] || exit 1
        index=$((index + 1))
    done
    # Na instalação manual, grave o manifesto só depois de validar os três ZIPs.
    if [[ $# == 3 ]]; then
        local record="$3/.publication-checksums"
        [[ "$3" == /*/releases/"$2" && -d "$3" && ! -L "$3" && ! -L "$record" ]] || exit 1
        if [[ ! -e "$record" ]]; then
            (set -C; umask 022; cat release-manifest.txt > "$record") || exit 1
        fi
        [[ -f "$record" ]] && cmp -s release-manifest.txt "$record" || {
            echo 'O manifesto da versão instalada diverge da execução informada.' >&2
            exit 1
        }
    fi
    echo "Manifesto conferido: ${lines[1]}"
)

verify_file() {
    [[ -f "$1" && -s "$1" && -r "$1" ]] || {
        echo "Instalação incompleta: arquivo ausente, vazio ou ilegível: $1" >&2
        return 1
    }
}

verify_site() {
    local root=$1 html path tag script=0 style=0
    # Os dois builds Vite usam entradas externas e caminhos locais a partir da raiz.
    local reference="<(script|link)([[:space:]][^>]*)?[[:space:]](src|href)[[:space:]]*=[[:space:]]*['\"]([^'\"]+)['\"]"
    verify_file "$root/index.html" || return 1
    html=$(< "$root/index.html") || return 1
    while [[ "$html" =~ $reference ]]; do
        tag=${BASH_REMATCH[1]}
        path=${BASH_REMATCH[4]%%[?#]*}
        html=${html#*"${BASH_REMATCH[0]}"}
        path=${path#/}
        path=${path#./}
        if [[ ! "$path" =~ ^[[:alnum:]_./-]+$ || "/$path/" == */../* ]]; then
            echo "Instalação incompleta: referência inválida em $root/index.html" >&2
            return 1
        fi
        verify_file "$root/$path" || return 1
        if [[ "$tag" == script && "$path" == *.js ]]; then script=1; fi
        if [[ "$tag" == link && "$path" == *.css ]]; then style=1; fi
    done
    if [[ "$script" != 1 || "$style" != 1 ]]; then
        echo "Instalação incompleta: entrada JavaScript ou CSS ausente em $root/index.html" >&2
        return 1
    fi
}

verify_installation() {
    local root=$1 file
    for file in server activation db/migrate db/backup-cli; do
        verify_file "$root/api/dist/$file.js" || return 1
    done
    verify_site "$root/web-public" && verify_site "$root/web-admin"
}

verify_active_release() {
    local base=$1 release=$2 admin_code
    [[ "$(readlink -f "$base/current")" == "$release" ]] &&
    verify_installation "$release" &&
    systemctl is-active --quiet inimigos-do-gol.service &&
    systemctl is-active --quiet inimigos-do-gol-backup.timer &&
    curl -fsS --max-time 5 http://127.0.0.1:3137/api/health | grep -Fq '"status":"ok"' &&
    curl -fsS --max-time 5 -H 'Host: inimigosdogol.com.br' http://127.0.0.1:3137/api/public/season -o /dev/null &&
    admin_code=$(curl -sS --max-time 5 -H 'Host: gestao.inimigosdogol.com.br' -o /dev/null -w '%{http_code}' http://127.0.0.1:3137/api/admin/players) &&
    [[ "$admin_code" == 401 ]]
}

verify_shared_services() {
    local http_code
    systemctl is-active --quiet myfinances-cd-web.service &&
    systemctl is-active --quiet myfinances-cd-tunnel.service &&
    http_code=$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:8787/) &&
    [[ "$http_code" =~ ^[234][0-9]{2}$ ]] &&
    printf '%s' "$http_code"
}

publish_release() (
    set -Eeuo pipefail
    stage=$1
    sha=$2
    base=$3
    release="$base/releases/$sha"
    node=/opt/inimigos-do-gol/node/bin/node
    account=inimigos-do-gol
    data=/var/lib/inimigos-do-gol/production.sqlite
    previous=$(readlink -f "$base/current")
    if [[ "$previous" == "$release" ]]; then
        verify_manifest "$stage" "$sha" || { echo 'Manifesto ou pacotes divergentes do CI.' >&2; exit 1; }
        if [[ ! -f "$release/.publication-checksums" ]]; then
            echo 'A versão ativa não tem manifesto para conferir os artefatos.' >&2
            exit 1
        fi
        cmp -s "$stage/release-manifest.txt" "$release/.publication-checksums" || {
            echo 'O SHA está ativo com outro manifesto. Confira a execução e os pacotes do CI.' >&2
            exit 1
        }
        if verify_active_release "$base" "$release" && verify_shared_services >/dev/null; then
            echo 'Versao ja ativa e verificacoes aprovadas; nenhuma nova migracao.'
            exit 0
        fi
        echo 'A versao esta ativa, mas as verificacoes de saude falharam.' >&2
        exit 1
    fi
    [[ "${previous%/*}" == "$base/releases" && -f "$previous/api/dist/server.js" ]]
    systemctl is-active --quiet inimigos-do-gol.service
    systemctl is-active --quiet inimigos-do-gol-backup.timer
    shared_http_before=$(verify_shared_services) || {
        echo 'MyFinances indisponível antes da publicação. Ativação interrompida.' >&2
        exit 1
    }
    shared_before=$(systemctl show myfinances-cd-web.service myfinances-cd-tunnel.service -p Id -p MainPID -p ActiveState)
    cd "$stage"
    verify_manifest "$stage" "$sha" || { echo 'Manifesto ou pacotes divergentes do CI.' >&2; exit 1; }
    bash -n activate-release.sh
    work=
    qa=
    cleanup() {
        if [[ -n "$qa" ]]; then
            rm -f -- "$qa/copy.sqlite" "$qa/copy.sqlite-wal" "$qa/copy.sqlite-shm" "$qa/copy.sqlite-journal"
            rmdir -- "$qa"
        fi
        if [[ -n "$work" ]]; then rm -rf -- "$work"; fi
    }
    trap cleanup EXIT
    candidate="$release"
    if [[ -e "$release" || -L "$release" ]]; then
        [[ -d "$release" && ! -L "$release" && -f "$release/.publication-checksums" ]]
        cmp -s release-manifest.txt "$release/.publication-checksums" || {
            echo 'O diretorio da versao pertence a outro conjunto de artefatos.' >&2
            exit 1
        }
    else
        work=$(mktemp -d "$base/releases/.prepare-$sha.XXXXXXXX")
        chmod 0755 "$work"
        candidate="$work/release"
        install -d -m 0755 "$candidate/api" "$candidate/web-public" "$candidate/web-admin"
        python3 -m zipfile -e api-linux-x64.zip "$work/api-zip"
        tar -xzf "$work/api-zip/api-linux-x64.tar.gz" --no-same-owner --no-same-permissions -C "$candidate/api"
        python3 -m zipfile -e web-public.zip "$candidate/web-public"
        python3 -m zipfile -e web-admin.zip "$candidate/web-admin"
    fi
    verify_installation "$candidate" || exit 1
    qa=$(mktemp -d /var/lib/inimigos-do-gol/preflight-publicacao.XXXXXXXX)
    chown "$account:$account" "$qa"
    runuser -u "$account" -- env DATABASE_PATH="$data" "$node" "$candidate/api/dist/db/backup-cli.js" backup "$qa/copy.sqlite"
    runuser -u "$account" -- env NODE_ENV=production DATABASE_PATH="$qa/copy.sqlite" "$node" "$candidate/api/dist/db/migrate.js"
    runuser -u "$account" -- "$node" "$candidate/api/dist/db/backup-cli.js" verify-restore "$qa/copy.sqlite"
    echo 'Migracoes verificadas em copia isolada.'
    if [[ "$candidate" != "$release" ]]; then
        install -m 0644 release-manifest.txt "$candidate/.publication-checksums"
        mv -T -- "$candidate" "$release"
    fi
    bash "$stage/activate-release.sh" "$sha"
    verify_active_release "$base" "$release"
    shared_http_after=$(verify_shared_services) || {
        echo 'MyFinances indisponível após a ativação. Verifique os serviços compartilhados.' >&2
        exit 1
    }
    [[ "$shared_before" == "$(systemctl show myfinances-cd-web.service myfinances-cd-tunnel.service -p Id -p MainPID -p ActiveState)" ]]
    [[ "$shared_http_before" == "$shared_http_after" ]]
    echo "Versao $sha ativa; MyFinances preservado."
)

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
    set -Eeuo pipefail
    umask 022
    [[ $EUID == 0 && $# == 2 && "$1" =~ ^/tmp/idg-publicacao\.[A-Za-z0-9]+$ && "$2" =~ ^[0-9a-f]{40}$ ]]
    exec 9>/run/lock/inimigos-do-gol-publication.lock
    flock -n 9
    publish_release "$1" "$2" /srv/inimigos-do-gol
fi
