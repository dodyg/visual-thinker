<#
.SYNOPSIS
  Smoke test of the real desktop window (P5-04): starts the app with WebView2 remote debugging on a loopback port,
  runs frontend\scripts\desktop-smoke.mjs against it, and fails on console errors such as CSP violations.
.PARAMETER Exe   The app to run (default: the Debug build).
.PARAMETER Port  The debugging port (default 9222, loopback only).
#>
param(
    [string]$Exe = (Join-Path $PSScriptRoot '..\src\VisualThinker.Desktop\bin\Debug\net11.0\VisualThinker.Desktop.exe'),
    [int]$Port = 9222
)
$ErrorActionPreference = 'Stop'
$frontend = (Resolve-Path (Join-Path $PSScriptRoot '..\src\VisualThinker.Desktop\frontend')).Path
$dir = Join-Path ([IO.Path]::GetTempPath()) ("vt-smoke-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $dir | Out-Null
$env:VISUALTHINKER_DATA_DIR = $dir
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$Port --remote-debugging-address=127.0.0.1"
$p = Start-Process -FilePath (Resolve-Path $Exe).Path -ArgumentList '--automated' -PassThru
try {
    $up = $false
    for ($i = 0; $i -lt 60 -and -not $up; $i++) {
        try { Invoke-WebRequest "http://127.0.0.1:$Port/json/version" -UseBasicParsing -TimeoutSec 1 | Out-Null; $up = $true } catch { Start-Sleep -Milliseconds 250 }
    }
    if (-not $up) { throw 'the window did not open its debugging port' }
    Push-Location $frontend
    try { node scripts/desktop-smoke.mjs $Port; $code = $LASTEXITCODE } finally { Pop-Location }
    if ($code -ne 0) { Write-Host '--- host log ---'; Get-Content (Join-Path $dir 'logspp.log') -Tail 15 -ErrorAction SilentlyContinue }
    exit $code
} finally {
    Get-Process -Name 'VisualThinker.Desktop' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 700
    Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue
    Remove-Item Env:\VISUALTHINKER_DATA_DIR, Env:\WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue
}
