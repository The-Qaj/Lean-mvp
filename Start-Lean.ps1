param([switch]$WebPreview)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (!$WebPreview) {
    if (!(Test-Path 'Lean-Windows/Lean.exe')) {
        & "$PSScriptRoot/Build-Lean.ps1"
    }
    Start-Process -FilePath (Resolve-Path 'Lean-Windows/Lean.exe')
    return
}
$env:PYTHONUTF8 = '1'
$env:EXPO_NO_TELEMETRY = '1'

function Invoke-LeanCommand {
    param([string]$Executable, [string[]]$Arguments)
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Executable failed ($LASTEXITCODE)" }
}

$python = '.venv/Scripts/python.exe'
if (!(Test-Path $python)) {
    Invoke-LeanCommand uv @('venv','--python','3.12','.venv')
}
Invoke-LeanCommand uv @('pip','install','--python',$python,'-r','backend/requirements.txt')
$pg = 'tmp/pg/node_modules/@embedded-postgres/windows-x64/native/bin'
if (!(Test-Path "$pg/pg_ctl.exe")) {
    New-Item -ItemType Directory -Force tmp/pg | Out-Null
    Copy-Item ops/pg/package*.json tmp/pg
    Push-Location tmp/pg
    try { Invoke-LeanCommand npm.cmd @('ci','--ignore-scripts','--no-audit','--no-fund') }
    finally { Pop-Location }
}
if (!(Test-Path 'mobile/dist/index.html')) {
    Push-Location mobile
    try {
        Invoke-LeanCommand npm.cmd @('ci','--no-audit','--no-fund','--ignore-scripts')
        Invoke-LeanCommand node @('node_modules/expo/bin/cli','export','--platform','web')
    } finally { Pop-Location }
}

Invoke-LeanCommand $python @('-m','ops.preview')
