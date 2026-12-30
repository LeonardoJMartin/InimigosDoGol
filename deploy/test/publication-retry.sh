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

# Execute a primeira troca em outro processo para manter o set -e do publicador.
if [[ $# == 1 ]]; then
    scenario=$1
    base=$(mktemp -d)
    trap 'rm -rf -- "$base"' EXIT
    active=previous
    mkdir -p "$base/releases/"{previous,"$sha"}/api/dist "$base/releases/$sha/"{web-admin,web-public}
    touch "$base/releases/"{previous,"$sha"}/api/dist/server.js "$base/releases/$sha/"{web-admin,web-public}/index.html \
        "$base/releases/$sha/.publication-checksums" "$base/release-manifest.txt" "$base/activate-release.sh"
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

publish_release /idg-test-no-artifacts "$sha" "$base"
inactive_service=inimigos-do-gol.service expect_failure publish_release /idg-test-no-artifacts "$sha" "$base"
inactive_service=inimigos-do-gol-backup.timer expect_failure publish_release /idg-test-no-artifacts "$sha" "$base"
health_body='{"status":"unavailable"}' expect_failure publish_release /idg-test-no-artifacts "$sha" "$base"
public_available=no expect_failure publish_release /idg-test-no-artifacts "$sha" "$base"
admin_status=500 expect_failure publish_release /idg-test-no-artifacts "$sha" "$base"
inactive_service=myfinances-cd-tunnel.service expect_failure publish_release /idg-test-no-artifacts "$sha" "$base"
shared_status=503 expect_failure publish_release /idg-test-no-artifacts "$sha" "$base"
