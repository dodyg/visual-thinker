# Packaging (P5-05): publish win-x64 self-contained + ReadyToRun, refresh the notices and the bundle file list in
# neoastra.json, then run `dotnet neoastra bundle`. Pass -Real to create the artifacts (default is --dry-run).
param([switch]$Real, [string]$Rid = 'win-x64')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$desktop = Join-Path $root 'src/VisualThinker.Desktop'
$publish = Join-Path $root 'artifacts/publish'
if (Test-Path $publish) { Remove-Item $publish -Recurse -Force }
dotnet publish $desktop -c Release -r $Rid --self-contained -p:PublishReadyToRun=true -o $publish
if ($LASTEXITCODE) { throw 'publish failed' }
node (Join-Path $PSScriptRoot 'third-party-notices.mjs') $publish
if ($LASTEXITCODE) { throw 'license check failed' }

# The bundle allowlist is the publish folder, minus debug symbols and the TypeScript bindings.
$cfgPath = Join-Path $desktop 'neoastra.json'
$cfg = Get-Content $cfgPath -Raw | ConvertFrom-Json
$files = Get-ChildItem $publish -Recurse -File |
  ForEach-Object { $_.FullName.Substring($publish.Length + 1).Replace('\', '/') } |
  Where-Object { $_ -notmatch '\.pdb$' -and $_ -ne 'neoastra/neoastra.ts' } | Sort-Object
$cfg.bundle.files = @($files)
$cfg | ConvertTo-Json -Depth 20 | Set-Content $cfgPath -Encoding utf8

$manifest = Join-Path $desktop "obj/Release/net11.0/$Rid/neoastra/frontend/neoastra-assets.json"
$out = Join-Path $root 'artifacts/bundle'
$args = @('neoastra', 'bundle', '--config', $cfgPath, '--rid', $Rid, '--publish', $publish, '--assets-manifest', $manifest, '--output', $out)
if (-not $Real) { $args += '--dry-run' }
dotnet @args
exit $LASTEXITCODE
