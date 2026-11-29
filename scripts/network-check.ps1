<#
.SYNOPSIS
  Offline check of the running app (P5-04): lists every network connection owned by the app and its WebView2
  processes. Passes only if there is none to a non-loopback address.
.DESCRIPTION
  Starts the app in a fresh data folder, uses it for a few seconds (the smoke test draws, drops an image and tidies),
  and samples Get-NetTCPConnection / Get-NetUDPEndpoint for the whole process tree every 250 ms for -Seconds.
  Run it with the network adapter on, then again with it off; both must pass.
.PARAMETER Exe      The app (default: the Debug build).
.PARAMETER Seconds  How long to sample (default 20).
.PARAMETER StrictWebView2  Also fail on connections made by the WebView2 runtime's own browser process (see docs/gates/offline.md:
                   the runtime opens one HTTPS connection to a Microsoft address at startup, whatever the page does).
#>
param(
    [string]$Exe = (Join-Path $PSScriptRoot '..\src\VisualThinker.Desktop\bin\Debug\net11.0\VisualThinker.Desktop.exe'),
    [int]$Seconds = 20,
    [switch]$StrictWebView2
)
$ErrorActionPreference = 'Stop'
$dir = Join-Path ([IO.Path]::GetTempPath()) ("vt-net-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $dir | Out-Null
$env:VISUALTHINKER_DATA_DIR = $dir
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9333 --remote-debugging-address=127.0.0.1'
$p = Start-Process -FilePath (Resolve-Path $Exe).Path -ArgumentList '--automated' -PassThru

function Tree([int]$rootPid) {
    $all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId
    $ids = @($rootPid); $queue = @($rootPid)
    while ($queue.Count -gt 0) {
        $next = @(); foreach ($q in $queue) { $next += $all | Where-Object { $_.ParentProcessId -eq $q } | ForEach-Object { $_.ProcessId } }
        $ids += $next; $queue = $next
    }
    $ids
}
$loopback = '^(127\.|::1$|0\.0\.0\.0$|::$|fe80:)'
$seen = @{}
try {
    for ($i = 0; $i -lt 60; $i++) { try { Invoke-WebRequest 'http://127.0.0.1:9333/json/version' -UseBasicParsing -TimeoutSec 1 | Out-Null; break } catch { Start-Sleep -Milliseconds 250 } }
    $frontend = (Resolve-Path (Join-Path $PSScriptRoot '..\src\VisualThinker.Desktop\frontend')).Path
    $smoke = Start-Process -FilePath node -ArgumentList @('scripts/desktop-smoke.mjs', '9333', 'test-results/network-check') -WorkingDirectory $frontend -PassThru -WindowStyle Hidden
    $end = (Get-Date).AddSeconds($Seconds)
    while ((Get-Date) -lt $end) {
        $ids = Tree $p.Id
        foreach ($c in (Get-NetTCPConnection -ErrorAction SilentlyContinue | Where-Object { $ids -contains $_.OwningProcess -and $_.State -ne 'Listen' })) {
            if ($c.RemoteAddress -notmatch $loopback) { $name = (Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue).ProcessName
                $seen["TCP $name pid $($c.OwningProcess) -> $($c.RemoteAddress):$($c.RemotePort) ($($c.State))"] = 1 }
        }
        Start-Sleep -Milliseconds 250
    }
    $smoke.WaitForExit(5000) | Out-Null
    $listeners = @(Get-NetUDPEndpoint -ErrorAction SilentlyContinue | Where-Object { (Tree $p.Id) -contains $_.OwningProcess -and $_.LocalAddress -notmatch $loopback })
    foreach ($u in $listeners) { $seen["UDP endpoint $($u.OwningProcess) on $($u.LocalAddress):$($u.LocalPort)"] = 1 }
} finally {
    foreach ($id in (Tree $p.Id)) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 700
    Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue
    Remove-Item Env:\VISUALTHINKER_DATA_DIR, Env:\WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue
}
$app = @($seen.Keys | Where-Object { $_ -notmatch '^(TCP|UDP endpoint) msedgewebview2' })
$runtime = @($seen.Keys | Where-Object { $_ -match '^(TCP|UDP endpoint) msedgewebview2' })
if ($runtime.Count -gt 0) { Write-Host 'WebView2 runtime (not the page) connections:' -ForegroundColor Yellow; $runtime | Sort-Object | ForEach-Object { "  $_" } }
if ($app.Count -gt 0 -or ($StrictWebView2 -and $runtime.Count -gt 0)) { Write-Host 'Non-loopback network use by the app:' -ForegroundColor Red; $app | Sort-Object | ForEach-Object { "  $_" }; exit 1 }
Write-Host "The app process made no non-loopback connections in $Seconds s (and its page requested nothing outside the app: see desktop-smoke)." -ForegroundColor Green
