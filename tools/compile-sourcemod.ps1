param(
  [string]$SourceModRoot = "tools/.sourcemod",
  [switch]$SkipOptionalAi
)

$ErrorActionPreference = "Stop"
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
New-Item -ItemType Directory -Force -Path $pluginRoot | Out-Null

$includeArgs = @("-i", $stockInclude, "-i", $includeRoot, "-i", $sourceRoot, "-i", $trailsInclude, "-i", $dropWeaponRoot)

function Compile-Plugin([string]$name, [string]$source) {
  $output = Join-Path $pluginRoot $name
  Write-Host "Compiling $source -> $output"
  & $compiler @includeArgs -O2 -o $output $source
  if ($LASTEXITCODE -ne 0) {
    throw "spcomp failed for $source with exit code $LASTEXITCODE"
  }
}

Compile-Plugin "renown.smx" (Join-Path $sourceRoot "renown.sp")
Compile-Plugin "ghostmode.smx" (Join-Path $sourceRoot "third_party/ghostmode/ghostmode.sp")
Compile-Plugin "trails-chroma.smx" (Join-Path $sourceRoot "third_party/trails-chroma/trails-chroma.sp")
Compile-Plugin "team_radar.smx" (Join-Path $sourceRoot "third_party/team-radar/team_radar.sp")
Compile-Plugin "stamina.smx" (Join-Path $sourceRoot "third_party/stamina/stamina.sp")
Compile-Plugin "TF2Chat-Annotations.smx" (Join-Path $sourceRoot "third_party/chat-annotations/TF2Chat-Annotations.sp")
Compile-Plugin "AllClassReviveMarker.smx" (Join-Path $sourceRoot "third_party/allclassrevivemarker/AllClassReviveMarker.sp")
Compile-Plugin "tf2dropweapon.smx" (Join-Path $dropWeaponRoot "tf2dropweapon.sp")
Compile-Plugin "tf2dropweapon_config.smx" (Join-Path $dropWeaponRoot "tf2dropweapon_config.sp")

if (-not $SkipOptionalAi) {
  Write-Host "Defender TFBots sources are installed under third_party/defenderbots; compile them only after the upstream CBaseNPC, Actions, TF2Utils, and Econ Data dependencies are present."
}

Write-Host "SourceMod plugin compilation completed."
