param(
  [string]$SourceModRoot = "tools/.sourcemod",
  [string]$OutFile = "",
  [switch]$SkipBuild,
  [switch]$RequirePatchedRipext
)

# Builds the server package that srcds unpacks over its game folder: a .tgz
# whose top folder is tf/, with the same files as the CI artifact plus the
# Attack on Teufort configs and missions. Untar it with -C <srcds root>.
#
# The runtime fetch brings the stock REST in Pawn release. The build with
# tools/patches/ripext-frame-hook-lock.patch comes from
# tools/build-server-package.sh (Linux), which passes -RequirePatchedRipext so
# a package without it is not written. Without that switch this script warns.

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $repoRoot
try {
  if (-not $SkipBuild) {
    & bun tools/generate-mvm-contract-seed.ts
    if ($LASTEXITCODE -ne 0) { throw "The contract seed generation failed" }
    & (Join-Path $PSScriptRoot "compile-sourcemod.ps1") -SourceModRoot $SourceModRoot -SkipOptionalAi
    & (Join-Path $PSScriptRoot "fetch-sourcemod-runtime.ps1")
  }

  $commit = (& git rev-parse --short=10 HEAD 2>$null)
  if ($LASTEXITCODE -ne 0 -or -not $commit) { $commit = "local" }
  if ([string]::IsNullOrWhiteSpace($OutFile)) {
    $OutFile = Join-Path $repoRoot "renown-tf-$commit.tgz"
  }

  $stage = Join-Path ([IO.Path]::GetTempPath()) ("renown-package-" + [Guid]::NewGuid().ToString("N"))
  $tf = Join-Path $stage "tf"
  $game = Join-Path $repoRoot "game/tf"

  function Copy-Tree([string]$relative, [string]$filter = "*") {
    $from = Join-Path $game $relative
    if (-not (Test-Path -LiteralPath $from)) { return }
    Get-ChildItem -LiteralPath $from -Recurse -File -Filter $filter | ForEach-Object {
      $rest = $_.FullName.Substring($game.Length).TrimStart('\', '/')
      $target = Join-Path $tf $rest
      New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target) | Out-Null
      Copy-Item -LiteralPath $_.FullName -Destination $target -Force
    }
  }

  New-Item -ItemType Directory -Force -Path (Join-Path $tf "addons/sourcemod/plugins") | Out-Null
  Get-ChildItem -LiteralPath (Join-Path $game "addons/sourcemod/plugins") -File -Filter "*.smx" | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $tf "addons/sourcemod/plugins") -Force
  }
  foreach ($folder in @("configs", "gamedata", "extensions", "translations")) {
    Copy-Tree "addons/sourcemod/$folder"
  }
  Copy-Tree "cfg/sourcemod"
  Copy-Tree "materials/trails"
  # The Civilian model (escort bots, #134): kept out of git, put in place by tools/tf-assets/fetch.sh.
  Copy-Tree "materials/models/player/civilian_vip"
  Copy-Tree "models/player/civilian"
  Copy-Tree "maps"
  Copy-Tree "scripts/population" "*.pop"

  $aotJson = & bun (Join-Path $PSScriptRoot "aot-files.ts")
  if ($LASTEXITCODE -ne 0) { throw "The Attack on Teufort file list failed (bun tools/aot-files.ts)" }
  foreach ($file in @($aotJson | ConvertFrom-Json)) {
    $target = Join-Path $tf $file.to
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target) | Out-Null
    Copy-Item -LiteralPath $file.from -Destination $target -Force
  }

  try {
    & (Join-Path $PSScriptRoot "verify-ripext-runtime.ps1") -GameRoot $tf
  } catch {
    if ($RequirePatchedRipext) {
      Remove-Item -LiteralPath $stage -Recurse -Force
      throw
    }
    Write-Warning "REST in Pawn in this package is not the patched build: $($_.Exception.Message)"
  }

  & tar -czf $OutFile -C $stage tf
  if ($LASTEXITCODE -ne 0) { throw "tar could not write $OutFile" }
  Remove-Item -LiteralPath $stage -Recurse -Force
  Write-Host "Wrote $OutFile"
} finally {
  Pop-Location
}
