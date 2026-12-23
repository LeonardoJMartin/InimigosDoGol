param(
    [Parameter(Mandatory)]
    [ValidateSet('Publicar', 'Preparar', 'Diagnosticar', 'Firewall', 'HTTPS')]
    [string]$Acao,
    [string]$Destino = $env:IDG_SSH_TARGET,
    [string]$Versao,
    [string]$Artefatos
)

$ErrorActionPreference = 'Stop'
if (!$Destino) { $Destino = Read-Host 'Destino SSH (usuario@servidor)' }
if ($Destino -notmatch '^(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*@)?[a-zA-Z0-9][a-zA-Z0-9.-]*$') {
    throw 'Informe um usuario e Host SSH validos ou um alias de ~/.ssh/config.'
}

function Invoke-Vps([string]$Command, [switch]$Terminal) {
    if ($Terminal) { & ssh -t $Destino $Command } else { & ssh $Destino $Command }
    if ($LASTEXITCODE -ne 0) { throw 'O comando na VPS terminou com erro.' }
}

if ($Acao -eq 'Diagnosticar') {
    Invoke-Vps 'systemctl status inimigos-do-gol.service inimigos-do-gol-backup.timer caddy --no-pager; readlink -f /srv/inimigos-do-gol/current; ss -ltn; curl -fsS --max-time 5 http://127.0.0.1:3137/api/health'
    return
}
if ($Acao -eq 'HTTPS') {
    Invoke-Vps 'sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile && sudo systemctl enable --now caddy && sudo systemctl reload caddy' -Terminal
    return
}

if ($Acao -in @('Publicar', 'Preparar')) {
    if (!$Versao) { $Versao = Read-Host 'SHA completo da versao' }
    if ($Versao -notmatch '^[a-f0-9]{40}$') { throw 'Informe o SHA completo de 40 caracteres.' }
    $Versao = $Versao.ToLowerInvariant()
}

$pack = @()
$hashFile = $null
try {
    switch ($Acao) {
        'Publicar' {
            if (!$Artefatos) { $Artefatos = Read-Host 'Pasta com os tres ZIPs do GitHub Actions' }
            $hashes = foreach ($name in @('api-linux-x64.zip', 'web-public.zip', 'web-admin.zip')) {
                $file = (Resolve-Path -LiteralPath (Join-Path $Artefatos $name)).Path
                $pack += $file
                $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
                "$hash  $name"
            }
            $hashDirectory = Join-Path ([IO.Path]::GetTempPath()) ('idg-publicacao-' + [guid]::NewGuid().ToString('N'))
            New-Item -ItemType Directory -Path $hashDirectory | Out-Null
            $hashFile = Join-Path $hashDirectory 'checksums.txt'
            [IO.File]::WriteAllText($hashFile, ($hashes -join "`n") + "`n")
            $pack += $hashFile
            $script = 'deploy-publication-release.sh'
            $companions = @('activate-release.sh')
        }
        'Preparar' {
            $script = 'prepare-publication.sh'
            $companions = @('Caddyfile')
        }
        'Firewall' {
            $script = 'idg-web-firewall.sh'
            $companions = @('idg-web-firewall.service')
        }
    }
    foreach ($name in @($script) + $companions) { $pack += Join-Path $PSScriptRoot $name }

    $stage = (Invoke-Vps 'umask 077; mktemp -d /tmp/idg-publicacao.XXXXXXXX').Trim()
    if ($stage -notmatch '^/tmp/idg-publicacao\.[a-zA-Z0-9]+$') { throw 'Caminho de preparacao inesperado na VPS.' }
    Write-Host "Arquivos da operacao na VPS em $stage"
    & scp @pack "${Destino}:$stage/"
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao transferir os arquivos.' }
    Invoke-Vps "sudo bash '$stage/$script' '$stage' $Versao" -Terminal
    $remoteFiles = ($pack | ForEach-Object { "'$stage/" + (Split-Path -Leaf $_) + "'" }) -join ' '
    try {
        Invoke-Vps "rm -f -- $remoteFiles && rmdir -- '$stage'"
    } catch {
        Write-Warning "A operacao terminou. A pasta temporaria ainda pode estar na VPS em $stage."
    }
} finally {
    if ($hashFile) {
        Remove-Item -LiteralPath $hashFile -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath $hashDirectory -ErrorAction SilentlyContinue
    }
}
