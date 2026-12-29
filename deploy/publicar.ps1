param(
    [Parameter(Mandatory)]
    [ValidateSet('Publicar', 'Preparar', 'Diagnosticar', 'Firewall', 'HTTPS', 'Verificar')]
    [string]$Acao,
    [string]$Destino = $env:IDG_SSH_TARGET,
    [string]$Versao,
    [string]$Artefatos
)

$ErrorActionPreference = 'Stop'
if ($Acao -ne 'Verificar' -and !$Destino) { $Destino = Read-Host 'Destino SSH (usuario@servidor)' }
if ($Acao -ne 'Verificar' -and $Destino -notmatch '^(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*@)?[a-zA-Z0-9][a-zA-Z0-9.-]*$') {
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

if ($Acao -in @('Publicar', 'Preparar', 'Verificar')) {
    if (!$Versao) { $Versao = Read-Host 'SHA completo da versao' }
    if ($Versao -notmatch '^[a-f0-9]{40}$') { throw 'Informe o SHA completo de 40 caracteres.' }
    $Versao = $Versao.ToLowerInvariant()
}

$pack = @()
$hashFile = $null
try {
    switch ($Acao) {
        { $_ -in @('Publicar', 'Verificar') } {
            if (!$Artefatos) { $Artefatos = Read-Host 'Pasta com os quatro ZIPs da mesma execucao do GitHub Actions' }
            Add-Type -AssemblyName System.IO.Compression.FileSystem
            $zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath (Join-Path $Artefatos 'release-manifest.zip')).Path)
            try {
                $entry = $zip.GetEntry('release-manifest.txt')
                if (!$entry -or $zip.Entries.Count -ne 1 -or $entry.Length -gt 1024) { throw 'Manifesto do CI invalido.' }
                $reader = [IO.StreamReader]::new($entry.Open())
                try { $manifest = $reader.ReadToEnd() } finally { $reader.Dispose() }
            } finally { $zip.Dispose() }
            $lines = $manifest.Split([char]10)
            if ($lines.Count -ne 6 -or $lines[0] -cne "commit $Versao" -or $lines[1] -cnotmatch '^run [1-9][0-9]* [1-9][0-9]*$' -or $lines[5]) {
                throw 'O manifesto nao corresponde ao SHA solicitado ou esta incompleto.'
            }
            $hashes = foreach ($name in @('api-linux-x64.zip', 'web-public.zip', 'web-admin.zip')) {
                $file = (Resolve-Path -LiteralPath (Join-Path $Artefatos $name)).Path
                $pack += $file
                $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
                "$hash  $name"
            }
            if (($hashes -join "`n") -cne ($lines[2..4] -join "`n")) { throw 'Pacotes divergentes do manifesto do CI. Confira a execucao dos tres ZIPs.' }
            Write-Host "Manifesto conferido para $Versao ($($lines[1]))."
            if ($Acao -eq 'Verificar') { return }
            $hashDirectory = Join-Path ([IO.Path]::GetTempPath()) ('idg-publicacao-' + [guid]::NewGuid().ToString('N'))
            New-Item -ItemType Directory -Path $hashDirectory | Out-Null
            $hashFile = Join-Path $hashDirectory 'release-manifest.txt'
            [IO.File]::WriteAllText($hashFile, $manifest)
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
