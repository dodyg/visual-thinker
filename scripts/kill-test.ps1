<#
.SYNOPSIS
  Crash-recovery acceptance test (P5-02): runs the real desktop app, edits, kills it mid-session, restarts, and checks
  that the work is offered for recovery. Needs a Debug build (the debug.getEdits service exists only there).

.DESCRIPTION
  For each run, in a fresh data folder (VISUALTHINKER_DATA_DIR, so real data is never touched):
    1. Start the app with --automated and VISUALTHINKER_DEBUG_EDITS=3. The page adds three shapes labelled KillTest 1..3
       and logs "debug edits applied 3".
    2. Wait 2.5 s (the autosave runs 2 s after the last change), then Stop-Process -Force.
    3. Assert Recovery\ holds a board file whose board.json has the three labels.
    4. Start the app again without the edits variable; assert the page logs "recovery offered 1".
  Exit code 0 only if every run passes.

.PARAMETER Runs     How many times to repeat (the plan asks for 10 of 10).
.PARAMETER Exe      Path to VisualThinker.Desktop.exe (default: the Debug build output).
#>
param(
    [int]$Runs = 10,
    [string]$Exe = (Join-Path $PSScriptRoot '..\src\VisualThinker.Desktop\bin\Debug\net11.0\VisualThinker.Desktop.exe')
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem

if (-not (Test-Path $Exe)) { throw "Not found: $Exe (build Debug first: dotnet build VisualThinker.slnx -c Debug)" }
$Exe = (Resolve-Path $Exe).Path

function Wait-ForLog([string]$logFile, [string]$pattern, [int]$timeoutSeconds) {
    $deadline = (Get-Date).AddSeconds($timeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if ((Test-Path $logFile) -and (Select-String -Path $logFile -Pattern $pattern -Quiet)) { return $true }
        Start-Sleep -Milliseconds 200
    }
    return $false
}

function Start-App([string]$dataDir, [string]$edits) {
    $env:VISUALTHINKER_DATA_DIR = $dataDir
    if ($edits) { $env:VISUALTHINKER_DEBUG_EDITS = $edits } else { Remove-Item Env:\VISUALTHINKER_DEBUG_EDITS -ErrorAction SilentlyContinue }
    Start-Process -FilePath $Exe -ArgumentList '--automated' -PassThru
}

function Stop-App($proc) {
    if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force }
    $proc.WaitForExit(5000) | Out-Null
}

$failures = @()
for ($i = 1; $i -le $Runs; $i++) {
    $dataDir = Join-Path ([IO.Path]::GetTempPath()) ("vt-kill-" + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $dataDir | Out-Null
    $log = Join-Path $dataDir 'logs\app.log'
    $problem = $null
    try {
        $p = Start-App $dataDir '3'
        if (-not (Wait-ForLog $log 'debug edits applied 3' 30)) { throw 'the page never applied the debug edits' }
        Start-Sleep -Milliseconds 2500
        Stop-Process -Id $p.Id -Force   # the crash
        $p.WaitForExit(5000) | Out-Null

        $boards = @(Get-ChildItem (Join-Path $dataDir 'Recovery') -Filter '*.board' -ErrorAction SilentlyContinue)
        if ($boards.Count -ne 1) { throw "expected 1 recovery board, found $($boards.Count)" }
        $zip = [IO.Compression.ZipFile]::OpenRead($boards[0].FullName)
        try {
            $entry = $zip.Entries | Where-Object { $_.FullName -eq 'board.json' }
            $json = (New-Object IO.StreamReader($entry.Open())).ReadToEnd()
        } finally { $zip.Dispose() }
        foreach ($n in 1..3) { if ($json -notlike "*KillTest $n*") { throw "recovery board is missing 'KillTest $n'" } }

        $p2 = Start-App $dataDir $null
        if (-not (Wait-ForLog $log 'recovery offered 1' 30)) { throw 'restart did not offer the recovery copy' }
        Stop-App $p2
    } catch {
        $problem = $_.Exception.Message
    } finally {
        Get-Process -Name 'VisualThinker.Desktop' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
        Start-Sleep -Milliseconds 500
        Remove-Item -Recurse -Force $dataDir -ErrorAction SilentlyContinue
    }
    if ($problem) { Write-Host "run $i FAILED: $problem" -ForegroundColor Red; $failures += $i } else { Write-Host "run $i ok" -ForegroundColor Green }
}

Remove-Item Env:\VISUALTHINKER_DATA_DIR -ErrorAction SilentlyContinue
Remove-Item Env:\VISUALTHINKER_DEBUG_EDITS -ErrorAction SilentlyContinue
Write-Host "$($Runs - $failures.Count) of $Runs runs passed"
if ($failures.Count -gt 0) { exit 1 }
