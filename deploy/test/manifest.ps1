$ErrorActionPreference = 'Stop'
$helper = Join-Path $PSScriptRoot '../publicar.ps1'
$folder = Join-Path ([IO.Path]::GetTempPath()) ('idg-manifest-' + [guid]::NewGuid().ToString('N'))
$version = '1' * 40
$packages = @('api-linux-x64.zip', 'web-public.zip', 'web-admin.zip')
New-Item -ItemType Directory -Path $folder | Out-Null
try {
    $lines = foreach ($name in $packages) {
        $file = Join-Path $folder $name
        [IO.File]::WriteAllText($file, $name)
        $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
        "$hash  $name"
    }
    $manifest = Join-Path $folder 'release-manifest.txt'
    [IO.File]::WriteAllText($manifest, "commit $version`nrun 42 1`n" + ($lines -join "`n") + "`n")
    Compress-Archive -LiteralPath $manifest -DestinationPath (Join-Path $folder 'release-manifest.zip')
    & $helper -Acao Verificar -Versao $version -Artefatos $folder
    try {
        & $helper -Acao Verificar -Versao ('2' * 40) -Artefatos $folder
        throw 'SHA incorreto aceito.'
    } catch { if ($_.Exception.Message -notlike 'O manifesto nao corresponde*') { throw } }
    [IO.File]::AppendAllText((Join-Path $folder 'web-admin.zip'), 'outro build')
    try {
        & $helper -Acao Verificar -Versao $version -Artefatos $folder
        throw 'Mistura de pacotes aceita.'
    } catch { if ($_.Exception.Message -notlike 'Pacotes divergentes*') { throw } }
    Write-Host 'OK - verificacao local do manifesto'
} finally {
    foreach ($name in $packages + @('release-manifest.txt', 'release-manifest.zip')) {
        Remove-Item -LiteralPath (Join-Path $folder $name) -ErrorAction SilentlyContinue
    }
    Remove-Item -LiteralPath $folder
}
