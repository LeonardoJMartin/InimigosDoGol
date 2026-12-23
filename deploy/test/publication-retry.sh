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

publish_release /idg-test-no-artifacts "$sha" "$base"
inactive_service=inimigos-do-gol.service expect_failure publish_release /idg-test-no-artifacts "$sha" "$base"
inactive_service=inimigos-do-gol-backup.timer expect_failure publish_release /idg-test-no-artifacts "$sha" "$base"
health_body='{"status":"unavailable"}' expect_failure publish_release /idg-test-no-artifacts "$sha" "$base"
public_available=no expect_failure publish_release /idg-test-no-artifacts "$sha" "$base"
admin_status=500 expect_failure publish_release /idg-test-no-artifacts "$sha" "$base"
inactive_service=myfinances-cd-tunnel.service expect_failure publish_release /idg-test-no-artifacts "$sha" "$base"
shared_status=503 expect_failure publish_release /idg-test-no-artifacts "$sha" "$base"
