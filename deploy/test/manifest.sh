#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/../deploy-publication-release.sh"
work=$(mktemp -d)
trap 'rm -f -- "$work"/{api-linux-x64.zip,web-public.zip,web-admin.zip,release-manifest.txt}; rmdir "$work"' EXIT
sha=1111111111111111111111111111111111111111
(
    cd "$work"
    echo api > api-linux-x64.zip
    echo public > web-public.zip
    echo admin > web-admin.zip
    {
        echo "commit $sha"
        echo 'run 42 1'
        for name in api-linux-x64.zip web-public.zip web-admin.zip; do
            hash=$(sha256sum "$name")
            printf '%s  %s\n' "${hash:0:64}" "$name"
        done
    } > release-manifest.txt
)
verify_manifest "$work" "$sha"
if verify_manifest "$work" "2222222222222222222222222222222222222222"; then exit 1; fi
echo outro-build > "$work/web-public.zip"
if verify_manifest "$work" "$sha"; then exit 1; fi
echo public > "$work/web-public.zip"
echo extra >> "$work/release-manifest.txt"
if verify_manifest "$work" "$sha"; then exit 1; fi
echo 'OK — SHA incorreto, pacotes misturados e manifesto invalido rejeitados.'
