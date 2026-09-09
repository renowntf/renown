param(
  [string]$GameRoot = "game/tf"
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
$gameRootPath = Join-Path $repoRoot $GameRoot
$cacheRoot = Join-Path $repoRoot ".vendor-cache/sourcemod-runtime"
$extensionsRoot = Join-Path $gameRootPath "addons/sourcemod/extensions"
$pluginsRoot = Join-Path $gameRootPath "addons/sourcemod/plugins"
$gamedataRoot = Join-Path $gameRootPath "addons/sourcemod/gamedata"
$configsRoot = Join-Path $gameRootPath "addons/sourcemod/configs"

function Ensure-Directory([string]$path) {
  New-Item -ItemType Directory -Force -Path $path | Out-Null
}

function Download-Asset([string]$uri, [string]$path) {
  if ((Test-Path -LiteralPath $path) -and ((Get-Item -LiteralPath $path).Length -gt 0)) {
    return
  }

  Ensure-Directory (Split-Path -Parent $path)
  Write-Host "Downloading $uri"
  Invoke-WebRequest -Uri $uri -OutFile $path -MaximumRedirection 5
}

function Extract-Asset([string]$archive, [string]$destination, [string]$sentinel) {
  if (Test-Path -LiteralPath $sentinel) {
    return
  }

  Ensure-Directory $destination
  Expand-Archive -LiteralPath $archive -DestinationPath $destination -Force
}

function Assert-Sha256([string]$path, [string]$expected) {
  $algorithm = [Security.Cryptography.SHA256]::Create()
  try {
    $actual = ([BitConverter]::ToString($algorithm.ComputeHash([IO.File]::ReadAllBytes($path))) -replace "-", "").ToLowerInvariant()
  } finally {
    $algorithm.Dispose()
  }
  if ($actual -ne $expected.ToLowerInvariant()) {
    throw "SHA-256 mismatch for $path. Expected $expected, got $actual"
  }
}

Ensure-Directory $cacheRoot
Ensure-Directory $extensionsRoot
Ensure-Directory (Join-Path $extensionsRoot "x64")
Ensure-Directory $pluginsRoot
Ensure-Directory $gamedataRoot
Ensure-Directory $configsRoot

# Accelerator replaces the stock SRCDS crash handler and uploads symbolized
# minidumps to Throttle. This build is compiled against the SourceMod 1.12
# runtime used by the project and contains both Linux architectures.
$acceleratorArchive = Join-Path $cacheRoot "accelerator-2.6.0-git166-a4dbe6f-linux.zip"
$acceleratorUri = "https://builds.limetech.io/files/accelerator-2.6.0-git166-a4dbe6f-linux.zip"
Download-Asset $acceleratorUri $acceleratorArchive
Assert-Sha256 $acceleratorArchive "01bd4a02b92ce129183e63a415dae45ca2555db23e2429fdfc99462364a7142e"
$acceleratorExtract = Join-Path $cacheRoot "accelerator-2.6.0-git166-a4dbe6f"
$acceleratorRoot = Join-Path $acceleratorExtract "linux"
Extract-Asset $acceleratorArchive $acceleratorExtract (Join-Path $acceleratorRoot "addons/sourcemod/extensions/accelerator.ext.so")
Copy-Item (Join-Path $acceleratorRoot "addons/sourcemod/extensions/accelerator.ext.so") (Join-Path $extensionsRoot "accelerator.ext.so") -Force
Copy-Item (Join-Path $acceleratorRoot "addons/sourcemod/extensions/x64/accelerator.ext.so") (Join-Path $extensionsRoot "x64/accelerator.ext.so") -Force
Copy-Item (Join-Path $acceleratorRoot "addons/sourcemod/extensions/accelerator.autoload") (Join-Path $extensionsRoot "accelerator.autoload") -Force
Copy-Item (Join-Path $acceleratorRoot "addons/sourcemod/gamedata/accelerator.games.txt") (Join-Path $gamedataRoot "accelerator.games.txt") -Force

# REST in Pawn: both layouts are kept because TF2 deployments may still be
# running either the legacy or 64-bit Linux engine.
$ripextArchive = Join-Path $cacheRoot "sm-ripext-1.3.2-linux.zip"
$ripextUri = "https://github.com/ErikMinekus/sm-ripext/releases/download/1.3.2/sm-ripext-1.3.2-linux.zip"
Download-Asset $ripextUri $ripextArchive
$ripextExtract = Join-Path $cacheRoot "ripext"
Extract-Asset $ripextArchive $ripextExtract (Join-Path $ripextExtract "addons/sourcemod/extensions/rip.ext.so")
Copy-Item (Join-Path $ripextExtract "addons/sourcemod/extensions/rip.ext.so") (Join-Path $extensionsRoot "rip.ext.so") -Force
Copy-Item (Join-Path $ripextExtract "addons/sourcemod/extensions/x64/rip.ext.so") (Join-Path $extensionsRoot "x64/rip.ext.so") -Force
Ensure-Directory (Join-Path $configsRoot "ripext")
Copy-Item (Join-Path $ripextExtract "addons/sourcemod/configs/ripext/ca-bundle.crt") (Join-Path $configsRoot "ripext/ca-bundle.crt") -Force

# Jansson is retained for companion SourceMod integrations that consume the
# shared JSON natives; Renown's sync path remains REST in Pawn based. CI
# overlays the patched REST in Pawn build after this download step.
$janssonArchive = Join-Path $cacheRoot "jansson-ubuntu-latest-v1.9.0.4.zip"
$janssonUri = "https://github.com/rejchev/sm-jansson/releases/download/v1.9.0/jansson-ubuntu-latest-v1.9.0.4.zip"
Download-Asset $janssonUri $janssonArchive
$janssonExtract = Join-Path $cacheRoot "jansson"
Extract-Asset $janssonArchive $janssonExtract (Join-Path $janssonExtract "addons/sourcemod/extensions/jansson.ext.so")
Copy-Item (Join-Path $janssonExtract "addons/sourcemod/extensions/jansson.ext.so") (Join-Path $extensionsRoot "jansson.ext.so") -Force

# TF2Attributes provides the runtime natives used by permanent weapon/class
# attributes, spell slots, and the shared enemy-health view.
$tf2AttributesRoot = Join-Path $cacheRoot "tf2attributes"
Ensure-Directory $tf2AttributesRoot
Download-Asset "https://github.com/FlaminSarge/tf2attributes/releases/download/v1.7.5/tf2attributes.smx" (Join-Path $tf2AttributesRoot "tf2attributes.smx")
Download-Asset "https://github.com/FlaminSarge/tf2attributes/releases/download/v1.7.5/tf2.attributes.txt" (Join-Path $tf2AttributesRoot "tf2.attributes.txt")
Copy-Item (Join-Path $tf2AttributesRoot "tf2attributes.smx") (Join-Path $pluginsRoot "tf2attributes.smx") -Force
Copy-Item (Join-Path $tf2AttributesRoot "tf2.attributes.txt") (Join-Path $gamedataRoot "tf2.attributes.txt") -Force

# Keep the human-side defender bot population available without compiling
# its upstream CBaseNPC/Actions dependency tree in this repository.
$defenderArchive = Join-Path $cacheRoot "TF2-MvM-Defender-TFBots-sm1.12.7164.zip"
$defenderUri = "https://github.com/OfficerSpy/TF2-MvM-Defender-TFBots/releases/download/1.5.5/TF2-MvM-Defender-TFBots-sm1.12.7164.zip"
Download-Asset $defenderUri $defenderArchive
$defenderExtract = Join-Path $cacheRoot "defenderbots"
Extract-Asset $defenderArchive $defenderExtract (Join-Path $defenderExtract "plugins/tf2_defenderbots.smx")
Copy-Item (Join-Path $defenderExtract "plugins/tf2_defenderbots.smx") (Join-Path $pluginsRoot "tf2_defenderbots.smx") -Force
Copy-Item (Join-Path $defenderExtract "gamedata/tf2.defenderbots.txt") (Join-Path $gamedataRoot "tf2.defenderbots.txt") -Force
$defenderConfigTarget = Join-Path $configsRoot "defenderbots"
Ensure-Directory $defenderConfigTarget
Copy-Item (Join-Path $defenderExtract "configs/defenderbots/*") $defenderConfigTarget -Recurse -Force

Write-Host "SourceMod runtime dependencies are ready under $gameRootPath."
