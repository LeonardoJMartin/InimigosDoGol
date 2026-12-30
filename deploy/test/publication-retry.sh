#!/usr/bin/env bash
set -Eeuo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/../deploy-publication-release.sh"

base=/idg-publication-test
sha=1111111111111111111111111111111111111111

readlink() {
    [[ "$*" == "-f $base/current" ]] || return 1
    printf '%s\n' "$base/releases/$sha"
}

systemctl() {
    [[ $# == 3 && "$1" == is-active && "$2" == --quiet && "$3" != "${inactive_service:-}" ]]
}

curl() {
    local argument url= default_health='{"status":"ok"}'
    for argument in "$@"; do
        if [[ "$argument" == http://* ]]; then url=$argument; fi
    done
    case "$url" in
        */api/health) printf '%s\n' "${health_body:-$default_health}" ;;
        */api/public/season) [[ "${public_available:-yes}" == yes ]] ;;
        */api/admin/players) printf '%s' "${admin_status:-401}" ;;
        http://127.0.0.1:8787/) printf '%s' "${shared_status:-403}" ;;
        *) return 1 ;;
    esac
}

expect_failure() {
    if "$@"; then
        echo "Publicacao retornou sucesso indevidamente: $*" >&2
        exit 1
    fi
}

install_fixture() {
    local root=$1 site file
    mkdir -p "$root/api/dist/db"
    for file in server activation db/migrate db/backup-cli; do
        printf 'export {}' > "$root/api/dist/$file.js"
    done
    for site in web-public web-admin; do
        mkdir -p "$root/$site/assets"
        printf '%s\n' '<script type="module" crossorigin src="/assets/main.js"></script>' \
            '<link rel="stylesheet" crossorigin href="/assets/main.css">' > "$root/$site/index.html"
        printf 'export {}' > "$root/$site/assets/main.js"
        printf 'body{}' > "$root/$site/assets/main.css"
    done
}

# Execute a primeira troca em outro processo para manter o set -e do publicador.
if [[ $# == 1 ]]; then
    scenario=$1
    base=$(mktemp -d)
    trap 'rm -rf -- "$base"' EXIT
    active=previous
    mkdir -p "$base/releases/"{previous,"$sha"}/api/dist "$base/releases/$sha/"{web-admin,web-public}
    touch "$base/releases/"{previous,"$sha"}/api/dist/server.js "$base/releases/$sha/"{web-admin,web-public}/index.html \
        "$base/releases/$sha/.publication-checksums" "$base/release-manifest.txt" "$base/activate-release.sh"
    install_fixture "$base/releases/$sha"
    readlink() { echo "$base/releases/$active"; }
    systemctl() {
        if [[ "$1" == show ]]; then echo "ActiveState=${shared_state:-active}"; return; fi
        [[ "$1" == is-active && "$3" != "${inactive_service:-}" ]]
    }
    verify_manifest() { :; }
    mktemp() { command mktemp -d "$base/qa.XXXXXXXX"; }
    chown() { :; }
    runuser() { :; }
    bash() {
        if [[ "$1" == -n ]]; then return; fi
        echo 'ativou'
        active=$sha
        if [[ "$scenario" == after ]]; then inactive_service=myfinances-cd-tunnel.service; fi
    }
    if [[ "$scenario" == before ]]; then
        inactive_service=myfinances-cd-web.service
        shared_state=failed
        shared_status=503
    elif [[ "$scenario" == http ]]; then
        shared_status=503
    fi
    publish_release "$base" "$sha" "$base"
    exit 0
fi

failed=0
for scenario in healthy before http after; do
    status=0
    output=$(bash "$0" "$scenario" 2>&1) || status=$?
    case "$scenario" in
        healthy) [[ "$status" == 0 && "$output" == *ativou* && "$output" == *preservado* ]] && continue ;;
        before|http) [[ "$status" == 1 && "$output" != *ativou* && "$output" == *MyFinances* ]] && continue ;;
        after) [[ "$status" == 1 && "$output" == *ativou* && "$output" == *MyFinances* ]] && continue ;;
    esac
    echo "REV-7 $scenario: saída $status, obtido [$output]" >&2
    failed=1
done
[[ "$failed" == 0 ]] || exit 1
echo 'OK REV-7 — disponibilidade antes e depois da troca'

base=$(mktemp -d)
trap 'rm -rf -- "$base"' EXIT
stage="$base/stage"
record="$base/releases/$sha/.publication-checksums"
mkdir -p "$stage" "$base/releases/$sha"
write_manifest() {
    local name digest
    printf 'commit %s\nrun %s 1\n' "$sha" "$1"
    for name in api-linux-x64.zip web-public.zip web-admin.zip; do
        printf 'pacote %s' "$1" > "$stage/$name"
        digest=$(sha256sum --binary "$stage/$name")
        printf '%s  %s\n' "${digest:0:64}" "$name"
    done
}
write_manifest 41 > "$stage/release-manifest.txt"
# A primeira instalação manual precisa deixar a versão pronta para a repetição.
verify_manifest "$stage" "$sha" "$base/releases/$sha"
cmp -s "$stage/release-manifest.txt" "$record" || {
    echo 'B129-R07: primeira instalação sem cópia idêntica do manifesto' >&2
    exit 1
}
retry() { publish_release "$stage" "$sha" "$base"; }
release="$base/releases/$sha"
install_fixture "$release"
retry
check_incomplete() {
    local output
    if output=$(retry 2>&1); then
        echo "3AE-R8 sucesso indevido sem $1: $output" >&2
        failed=1
    elif [[ "$output" != *"Instalação incompleta"* ]]; then
        echo "3AE-R8 erro inesperado sem $1: $output" >&2
        failed=1
    fi
    cmp -s "$stage/release-manifest.txt" "$record"
}
rm -- "$release/"{web-public,web-admin}/index.html
check_incomplete 'os dois sites'
install_fixture "$release"
for file in {web-public,web-admin}/{index.html,assets/main.js,assets/main.css} api/dist/{server,activation,db/migrate,db/backup-cli}.js; do
    rm -- "$release/$file"
    check_incomplete "$file"
    install_fixture "$release"
done
printf '<html></html>' > "$release/web-public/index.html"
check_incomplete 'entrada do aplicativo'
install_fixture "$release"
: > "$release/web-admin/assets/main.js"
check_incomplete 'conteúdo do JavaScript'
install_fixture "$release"
[[ "$failed" == 0 ]] || exit 1
echo 'OK 3AE-R8 — repetição verifica a instalação ativa'
retry
inactive_service=inimigos-do-gol.service expect_failure retry
inactive_service=inimigos-do-gol-backup.timer expect_failure retry
health_body='{"status":"unavailable"}' expect_failure retry
public_available=no expect_failure retry
admin_status=500 expect_failure retry
inactive_service=myfinances-cd-tunnel.service expect_failure retry
shared_status=503 expect_failure retry

write_manifest 42 > "$stage/release-manifest.txt"
verify_manifest "$stage" "$sha"
expect_failure verify_manifest "$stage" "$sha" "$base/releases/$sha"
if cmp -s "$record" "$stage/release-manifest.txt"; then exit 3; fi
if retry; then
    echo 'R339-I aceitou a execução 42 com os pacotes da execução 41 ativos' >&2
    exit 1
fi
cp "$stage/release-manifest.txt" "$record"
retry
printf 'divergente' >> "$stage/web-admin.zip"
expect_failure retry
write_manifest 42 > "$stage/release-manifest.txt"
rm -- "$record"
expect_failure retry
echo 'OK R339-I — repetição exige pacotes verificados e manifesto ativo idêntico'
