<#
.SYNOPSIS
  Desktop performance numbers (P5-03): startup time and memory of the real app.

.DESCRIPTION
  Startup: starts the Release build 5 times in fresh data folders and measures process start to the page's first paint
  (the page logs "perf first-paint"; the host log timestamps it). Memory: starts the Debug build with 1,000 shapes added
  through the debug service, waits for them to render, and sums the working set and the private memory of the app and
  all its WebView2 descendants. Build both first:  dotnet build VisualThinker.slnx -c Debug ; dotnet build src\VisualThinker.Desktop -c Release
  Output is JSON; copy the numbers into docs/gates/perf.md.
#>
param(
    [int]$StartupRuns = 5,
    [int]$Items = 1000,
    [string]$Debug = (Join-Path $PSScriptRoot '..\src\VisualThinker.Desktop\bin\Debug\net11.0\VisualThinker.Desktop.exe'),
    [string]$Release = (Join-Path $PSScriptRoot '..\src\VisualThinker.Desktop\bin\Release\net11.0\VisualThinker.Desktop.exe')
)
$ErrorActionPreference = 'Stop'

function New-DataDir { $d = Join-Path ([IO.Path]::GetTempPath()) ("vt-perf-" + [Guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $d | Out-Null; $d }

function Wait-Log([string]$log, [string]$pattern, [int]$seconds) {
    $end = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $end) {
        if (Test-Path $log) { $m = Select-String -Path $log -Pattern $pattern | Select-Object -First 1; if ($m) { return $m.Line } }
        Start-Sleep -Milliseconds 100
    }
    return $null
}

function Descendants([int]$rootPid) {
    $all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId
    $ids = @($rootPid); $queue = @($rootPid)
    while ($queue.Count -gt 0) {
        $next = @(); foreach ($q in $queue) { $next += $all | Where-Object { $_.ParentProcessId -eq $q } | ForEach-Object { $_.ProcessId } }
        $ids += $next; $queue = $next
    }
    $ids
}

function Stop-All([int]$rootPid) {
    foreach ($id in (Descendants $rootPid)) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
}

$result = [ordered]@{}

# --- startup (Release) ---
if (Test-Path $Release) {
    $times = @()
    for ($i = 1; $i -le $StartupRuns; $i++) {
        $dir = New-DataDir
        $env:VISUALTHINKER_DATA_DIR = $dir
        Remove-Item Env:\VISUALTHINKER_DEBUG_EDITS -ErrorAction SilentlyContinue
        $p = Start-Process -FilePath (Resolve-Path $Release).Path -ArgumentList '--automated' -PassThru
        $line = Wait-Log (Join-Path $dir 'logs\app.log') 'perf first-paint' 30
        if ($line) {
            $stamp = [DateTimeOffset]::Parse(($line -split ' ')[0])
            $times += [math]::Round(($stamp.UtcDateTime - $p.StartTime.ToUniversalTime()).TotalMilliseconds)
        }
        Stop-All $p.Id
        Start-Sleep -Milliseconds 700
        Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue
    }
    $sorted = $times | Sort-Object
    $result.startupMs = $times
    $result.startupMedianMs = if ($sorted.Count) { $sorted[[int][math]::Floor(($sorted.Count - 1) / 2)] } else { $null }
} else { $result.startupMs = 'Release build not found' }

# --- memory (Debug build, debug edits) ---
$dir = New-DataDir
$env:VISUALTHINKER_DATA_DIR = $dir
$env:VISUALTHINKER_DEBUG_EDITS = "$Items"
$p = Start-Process -FilePath (Resolve-Path $Debug).Path -ArgumentList '--automated' -PassThru
if (Wait-Log (Join-Path $dir 'logs\app.log') "debug edits applied $Items" 60) {
    Start-Sleep -Seconds 6
    $procs = Descendants $p.Id | ForEach-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue } | Where-Object { $_ }
    $host_ = ($procs | Where-Object { $_.Id -eq $p.Id }).WorkingSet64
    $total = ($procs | Measure-Object -Property WorkingSet64 -Sum).Sum
    $result.items = $Items
    $result.hostWorkingSetMB = [math]::Round($host_ / 1MB)
    $result.totalWorkingSetMB = [math]::Round($total / 1MB)
    $result.totalPrivateMB = [math]::Round(($procs | Measure-Object -Property PrivateMemorySize64 -Sum).Sum / 1MB)
    $result.processCount = @($procs).Count
} else { $result.items = 'edits were not applied' }
Stop-All $p.Id
Start-Sleep -Milliseconds 700
Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue
Remove-Item Env:\VISUALTHINKER_DATA_DIR, Env:\VISUALTHINKER_DEBUG_EDITS -ErrorAction SilentlyContinue
$result | ConvertTo-Json
