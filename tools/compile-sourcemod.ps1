param(
  [string]$SourceModRoot = "tools/.sourcemod",
  [switch]$SkipOptionalAi
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
$compiler = Join-Path $SourceModRoot "addons/sourcemod/scripting/spcomp.exe"
if (-not (Test-Path $compiler)) {
  $compiler = Join-Path $SourceModRoot "addons/sourcemod/scripting/spcomp"
}
if (-not (Test-Path $compiler)) {
  throw "SourceMod 1.12 spcomp was not found under $SourceModRoot"
}

$stockInclude = Join-Path $SourceModRoot "addons/sourcemod/scripting/include"
$sourceRoot = "game/tf/addons/sourcemod/scripting"
$includeRoot = Join-Path $sourceRoot "include"
$trailsInclude = Join-Path $sourceRoot "third_party/trails-chroma/include"
$dropWeaponRoot = Join-Path $sourceRoot "third_party/dropweapon"
$pluginRoot = "game/tf/addons/sourcemod/plugins"
$navMeshCacheRoot = Join-Path $repoRoot ".vendor-cache/sourcepawn-navmesh"
$navMeshSourceRoot = Join-Path $navMeshCacheRoot "addons/sourcemod/scripting"
$navMeshIncludeRoot = Join-Path $navMeshSourceRoot "include"
$navMeshSource = Join-Path $navMeshSourceRoot "navmesh.sp"
$navMeshInclude = Join-Path $navMeshIncludeRoot "navmesh.inc"
New-Item -ItemType Directory -Force -Path $pluginRoot | Out-Null

function Download-NavMeshSource([string]$uri, [string]$path) {
  if ((Test-Path -LiteralPath $path) -and ((Get-Item -LiteralPath $path).Length -gt 0)) {
    return
  }
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path) | Out-Null
  Write-Host "Downloading SourcePawn NavMesh source"
  Invoke-WebRequest -Uri $uri -OutFile $path -MaximumRedirection 5
}

$navMeshCommit = "2179f82ea57410a8840cef6f85b1f66e78f54657"
Download-NavMeshSource "https://raw.githubusercontent.com/KitRifty/sourcepawn-navmesh/$navMeshCommit/addons/sourcemod/scripting/navmesh.sp" $navMeshSource
Download-NavMeshSource "https://raw.githubusercontent.com/KitRifty/sourcepawn-navmesh/$navMeshCommit/addons/sourcemod/scripting/include/navmesh.inc" $navMeshInclude

# SourcePawn 1.12 tightened function-type and float-return checking. Keep the
# upstream parser pinned, but apply these three mechanical compatibility fixes
# before compiling its standalone helper plugin.
$navMeshText = [IO.File]::ReadAllText($navMeshSource)
$navMeshText = $navMeshText.Replace("NavPathCostFunctor iCostFunction", "Function iCostFunction")
$navMeshText = $navMeshText.Replace("view_as<NavPathCostFunctor>(GetNativeFunction(4))", "GetNativeFunction(4)")
$navMeshText = $navMeshText.Replace("return g_TerrorNavMeshNavMaxViewDistance;", "return view_as<int>(g_TerrorNavMeshNavMaxViewDistance);")
[IO.File]::WriteAllText($navMeshSource, $navMeshText, [Text.UTF8Encoding]::new($false))

# Attack on Teufort, the game mode on normal maps, is its own project that
# anyone can host. Renown builds the AOT commit tools/aot.lock.json pins,
# unchanged, and uses it through AOT's include/aot.inc.
$aotRoot = & bun (Join-Path $PSScriptRoot "aot-source.ts") | Select-Object -Last 1
if ($LASTEXITCODE -ne 0 -or -not $aotRoot) {
  throw "Attack on Teufort could not be fetched (bun tools/aot-source.ts)"
}
$aotSourceRoot = Join-Path $aotRoot "addons/sourcemod/scripting"

# The build stamp !version and the heartbeat report (scripting/renown/
# version.inc): the commit `git archive` wrote into tools/build-stamp.txt,
# written as renown_build.inc into a folder of its own for this compile.
$stampRoot = Join-Path ([IO.Path]::GetTempPath()) ("renown-build-" + [guid]::NewGuid().ToString("N"))
# aot.sp gets its own: the pinned commit and its day (aot/version.inc).
$stampRoot = & bun (Join-Path $PSScriptRoot "plugin-build-stamp.ts") $stampRoot $aotRoot | Select-Object -Last 1
if ($LASTEXITCODE -ne 0 -or -not $stampRoot) {
  throw "The plugin build stamp could not be written (bun tools/plugin-build-stamp.ts)"
}

# AOT's include/ (aot.inc, navfile.inc) before the stock folder: a server
# used as -SourceModRoot can keep an older AOT's navfile.inc there.
$includeArgs = @("-i", $stampRoot, "-i", (Join-Path $aotSourceRoot "include"), "-i", $stockInclude, "-i", $includeRoot, "-i", $sourceRoot, "-i", $trailsInclude, "-i", $dropWeaponRoot, "-i", $navMeshIncludeRoot)

# spcomp needs the quotes of AOT_BUILD_COMMIT="..." in its argument;
# PowerShell before 7.3 drops them unless they are escaped.
$aotDefines = @(Get-Content -LiteralPath (Join-Path $stampRoot "aot-defines.txt") | Where-Object { $_ })
if ($PSVersionTable.PSVersion -lt [version]"7.3") {
  $aotDefines = @($aotDefines | ForEach-Object { $_.Replace('"', '\"') })
}

function Compile-Plugin([string]$name, [string]$source, [string[]]$defines = @()) {
  $output = Join-Path $pluginRoot $name
  Write-Host "Compiling $source -> $output"
  # A warning fails the build, except in navmesh.sp: pinned upstream code
  # that SourcePawn 1.12 warns about and Renown does not edit.
  $strict = @(if ($name -ne "navmesh.smx") { "-E" })
  & $compiler @includeArgs @defines @strict -O2 -o $output $source
  if ($LASTEXITCODE -ne 0) {
    throw "spcomp failed for $source with exit code $LASTEXITCODE"
  }
}

Compile-Plugin "aot.smx" (Join-Path $aotSourceRoot "aot.sp") $aotDefines
Compile-Plugin "renown.smx" (Join-Path $sourceRoot "renown.sp")
Compile-Plugin "navmesh.smx" $navMeshSource
Compile-Plugin "trails-chroma.smx" (Join-Path $sourceRoot "third_party/trails-chroma/trails-chroma.sp")
Compile-Plugin "team_radar.smx" (Join-Path $sourceRoot "third_party/team-radar/team_radar.sp")
Compile-Plugin "tf2dropweapon.smx" (Join-Path $dropWeaponRoot "tf2dropweapon.sp")
Compile-Plugin "tf2dropweapon_config.smx" (Join-Path $dropWeaponRoot "tf2dropweapon_config.sp")
Compile-Plugin "staff_sync.smx" (Join-Path $sourceRoot "staff_sync.sp")
Compile-Plugin "renown_updater.smx" (Join-Path $sourceRoot "renown_updater.sp")

if (-not $SkipOptionalAi) {
  Write-Host "Defender TFBots sources are installed under third_party/defenderbots; compile them only after the upstream CBaseNPC, Actions, TF2Utils, and Econ Data dependencies are present."
}

Remove-Item -Recurse -Force -LiteralPath $stampRoot -ErrorAction SilentlyContinue
Write-Host "SourceMod plugin compilation completed."
