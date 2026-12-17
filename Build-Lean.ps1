# Rebuild the desktop runtime and native Expo bundles from source, Windows x64.
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$env:PYTHONUTF8 = '1'
$env:EXPO_NO_TELEMETRY = '1'
function Invoke-LeanBuild {
    param([string]$Executable, [string[]]$Arguments)
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Executable failed ($LASTEXITCODE)" }
}
$python = '.venv/Scripts/python.exe'
if (!(Test-Path $python)) {
    Invoke-LeanBuild uv @('venv','--python','3.12','.venv')
}
Invoke-LeanBuild uv @('pip','install','--python',$python,'-r','backend/requirements.txt')
if (!(Test-Path 'tmp/pg/node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe')) {
    New-Item -ItemType Directory -Path tmp/pg -Force | Out-Null
    Copy-Item ops/pg/package*.json tmp/pg
    Push-Location tmp/pg
    try { Invoke-LeanBuild npm.cmd @('ci','--no-audit','--no-fund','--ignore-scripts') }
    finally { Pop-Location }
}
Push-Location mobile
try {
    Invoke-LeanBuild npm.cmd @('ci','--ignore-scripts','--no-audit','--no-fund')
    Invoke-LeanBuild npm.cmd @('run','check')
    Invoke-LeanBuild node @('node_modules/expo/bin/cli','export','--platform','all','--max-workers','3','--output-dir','../tmp/secure-app-build')
} finally { Pop-Location }
Invoke-LeanBuild $python @('desktop/package.py')
