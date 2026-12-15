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
$translationsRoot = Join-Path $gameRootPath "addons/sourcemod/translations"
$bwreeSourceRoot = Join-Path $repoRoot "game/tf/addons/sourcemod/scripting/third_party/bwree"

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

# Expand-Archive reads only zip files; the Linux extension builds ship as
# .tar.gz, which the tar on Windows 10+ and Linux both read.
function Extract-Tarball([string]$archive, [string]$destination, [string]$sentinel) {
  if (Test-Path -LiteralPath $sentinel) {
    return
  }

  Ensure-Directory $destination
  & tar -xzf $archive -C $destination
  if ($LASTEXITCODE -ne 0) {
    throw "tar could not extract $archive"
  }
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
Ensure-Directory $translationsRoot

# Accelerator replaces the stock SRCDS crash handler and uploads symbolized
# minidumps to Throttle (crash.limetech.org). Official 2.6.0 git167 build for
# SourceMod 1.12, both Linux architectures. The server must start with
# LD_PRELOAD set to the 32-bit system libstdc++.so.6: without it the libstdc++
# that Accelerator loads binds its locale ids to the copy inside
# sourcemod.logic.so, and the server crashes while it prepares the upload.
$acceleratorArchive = Join-Path $cacheRoot "accelerator-2.6.0-git167-64931dd-linux.zip"
$acceleratorUri = "https://builds.limetech.io/files/accelerator-2.6.0-git167-64931dd-linux.zip"
Download-Asset $acceleratorUri $acceleratorArchive
Assert-Sha256 $acceleratorArchive "3e10aedbb93fcf343853d68e37fb7fffa6c7282eb9422d4a2ca5a961ab731c46"
$acceleratorExtract = Join-Path $cacheRoot "accelerator-2.6.0-git167-64931dd"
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

# Actions and CBaseNPC are the extensions Defender Bots and BWREE need.
# The CBaseNPC SourceMod 1.12 build is 32-bit only, so Invasion runs on 32-bit
# srcds; the x64 Actions build ships anyway so a 64-bit server reports one
# missing extension, not two.
$actionsArchive = Join-Path $cacheRoot "actions.ext-3.9.2.zip"
Download-Asset "https://github.com/Vinillia/actions.ext/releases/download/v3.9.2/actions.ext.zip" $actionsArchive
Assert-Sha256 $actionsArchive "e093ca79bf977b48fdb318b4fa4bc3ab1ce01c7ad7cf0c871354a52e5f8fdd15"
$actionsExtract = Join-Path $cacheRoot "actions-3.9.2"
$actionsRoot = Join-Path $actionsExtract "actions.ext"
Extract-Asset $actionsArchive $actionsExtract (Join-Path $actionsRoot "extensions/actions.ext.2.tf2.so")
Copy-Item (Join-Path $actionsRoot "extensions/actions.ext.2.tf2.so") (Join-Path $extensionsRoot "actions.ext.2.tf2.so") -Force
Copy-Item (Join-Path $actionsRoot "extensions/x64/actions.ext.2.tf2.so") (Join-Path $extensionsRoot "x64/actions.ext.2.tf2.so") -Force
Copy-Item (Join-Path $actionsRoot "gamedata/actions.games.txt") (Join-Path $gamedataRoot "actions.games.txt") -Force

# TF2-DMB/CBaseNPC is archived; its last release (1.15.4.126) reads TheNavMesh
# from fixed offsets into CNavMesh::Load, which the current TF2 build moved, and
# srcds crashes on every map start. The voided/CBaseNPC 2.0 line resolves both
# through the server_srv.so symbols and keeps 1.x natives and raw addresses on
# 32-bit, so the Defender Bots and BWREE release binaries load unchanged.
$cbasenpcArchive = Join-Path $cacheRoot "cbasenpc2.0.0.157-sm1.12_linux.tar.gz"
Download-Asset "https://github.com/voided/CBaseNPC/releases/download/2.0.0.157/cbasenpc2.0.0.157-sm1.12_linux.tar.gz" $cbasenpcArchive
Assert-Sha256 $cbasenpcArchive "a506f13509804821e5b32cfbebae5f521cfd438bc36016a134ce09f71268f9b6"
$cbasenpcExtract = Join-Path $cacheRoot "cbasenpc-2.0.0.157"
$cbasenpcRoot = Join-Path $cbasenpcExtract "addons/sourcemod"
Extract-Tarball $cbasenpcArchive $cbasenpcExtract (Join-Path $cbasenpcRoot "extensions/cbasenpc.ext.2.tf2.so")
Copy-Item (Join-Path $cbasenpcRoot "extensions/cbasenpc.ext.2.tf2.so") (Join-Path $extensionsRoot "cbasenpc.ext.2.tf2.so") -Force
Copy-Item (Join-Path $cbasenpcRoot "gamedata/cbasenpc.txt") (Join-Path $gamedataRoot "cbasenpc.txt") -Force

# CollisionHook is optional for BWREE (robots pass through each other).
$collisionArchive = Join-Path $cacheRoot "collisionhook-1.4.0.102-sm1.12-linux.tar.gz"
Download-Asset "https://github.com/voided/CollisionHook/releases/download/v1.4.0.102/collisionhook-1.4.0.102-sm1.12-linux.tar.gz" $collisionArchive
Assert-Sha256 $collisionArchive "b1db85aec6ffe8138b8fe5fec64faa039ddb76a3c23ac9df04f28f6e454d4e24"
$collisionExtract = Join-Path $cacheRoot "collisionhook-1.4.0.102"
$collisionRoot = Join-Path $collisionExtract "addons/sourcemod"
Extract-Tarball $collisionArchive $collisionExtract (Join-Path $collisionRoot "extensions/collisionhook.ext.2.tf2.so")
Copy-Item (Join-Path $collisionRoot "extensions/collisionhook.ext.2.tf2.so") (Join-Path $extensionsRoot "collisionhook.ext.2.tf2.so") -Force
Copy-Item (Join-Path $collisionRoot "extensions/x64/collisionhook.ext.2.tf2.so") (Join-Path $extensionsRoot "x64/collisionhook.ext.2.tf2.so") -Force
Copy-Item (Join-Path $collisionRoot "gamedata/collisionhook.txt") (Join-Path $gamedataRoot "collisionhook.txt") -Force

# TF2 Utils and TF Econ Data are library plugins that Defender Bots, BWREE and
# Drop Weapon all require.
$pluginAssets = @(
  @{ Uri = "https://github.com/nosoop/SM-TFUtils/releases/download/1.5.1.2/tf2utils.smx"; Name = "tf2utils-1.5.1.2.smx"; Sha = "5e5245674c987ba4493bf0b56b8a5cf857671c70431d6368152e8c5a0fd9c0e8"; Target = (Join-Path $pluginsRoot "tf2utils.smx") },
  @{ Uri = "https://github.com/nosoop/SM-TFUtils/releases/download/1.5.1.2/tf2.utils.nosoop.txt"; Name = "tf2.utils.nosoop-1.5.1.2.txt"; Sha = "2b25355214dde7aec76d349e65daf6feb14ab165ba3855f4fa8f5b720d796ebb"; Target = (Join-Path $gamedataRoot "tf2.utils.nosoop.txt") },
  @{ Uri = "https://github.com/nosoop/SM-TFEconData/releases/download/0.19.1.8/tf_econ_data.smx"; Name = "tf_econ_data-0.19.1.8.smx"; Sha = "bcabda17e600c5bd878872abbc81945e2d84091f40974cd9b3b0de59714eb369"; Target = (Join-Path $pluginsRoot "tf_econ_data.smx") },
  @{ Uri = "https://github.com/nosoop/SM-TFEconData/releases/download/0.19.1.8/tf2.econ_data.txt"; Name = "tf2.econ_data-0.19.1.8.txt"; Sha = "252616eb4d70e6da88029702fa69ab51f68611e7a5c01557bd2f52b8020fc1a6"; Target = (Join-Path $gamedataRoot "tf2.econ_data.txt") }
)
foreach ($asset in $pluginAssets) {
  $cached = Join-Path $cacheRoot $asset.Name
  Download-Asset $asset.Uri $cached
  Assert-Sha256 $cached $asset.Sha
  Copy-Item $cached $asset.Target -Force
}

# Drop Weapon requires the "tf2playerclassdatahook" library, which
# tf2playerclassdata.smx registers. Its gamedata (tf2pcdh.games.txt) is
# checked in under gamedata/.
$pcdhArchive = Join-Path $cacheRoot "TF2ClassDataHook-23w23a.zip"
Download-Asset "https://github.com/DosMike/TF2-PlayerClassDataHook/releases/download/23w23a/TF2ClassDataHook.zip" $pcdhArchive
Assert-Sha256 $pcdhArchive "365695e9c1a5905c8a41cf0f864f4360d0799227e7800fccf89406896a8a3d92"
$pcdhExtract = Join-Path $cacheRoot "pcdh-23w23a"
Extract-Asset $pcdhArchive $pcdhExtract (Join-Path $pcdhExtract "plugins/tf2playerclassdata.smx")
Copy-Item (Join-Path $pcdhExtract "plugins/tf2playerclassdata.smx") (Join-Path $pluginsRoot "tf2playerclassdata.smx") -Force

# Be With Robots: Expanded & Enhanced. Its gamedata, phrases and configs are
# vendored under scripting/third_party/bwree, which SourceMod never reads, so
# they are copied to the folders it does read. Renown itself opens the
# tf2.bwree gamedata and fails to start without it. The plugin is the
# upstream 1.5.6.2 SourceMod 1.12 release build of that same source.
Copy-Item (Join-Path $bwreeSourceRoot "gamedata/tf2.bwree.txt") (Join-Path $gamedataRoot "tf2.bwree.txt") -Force
Copy-Item (Join-Path $bwreeSourceRoot "translations/bwree.phrases.txt") (Join-Path $translationsRoot "bwree.phrases.txt") -Force
$bwreeConfigTarget = Join-Path $configsRoot "bwree"
Ensure-Directory $bwreeConfigTarget
Copy-Item (Join-Path $bwreeSourceRoot "configs/bwree/*") $bwreeConfigTarget -Recurse -Force
$bwreeArchive = Join-Path $cacheRoot "TF2-Be_With_Robots_Expanded_Enhanced-1.5.6.2-sm1.12.x.zip"
Download-Asset "https://github.com/Awesomes-Awesome-Servers/TF2-Be_With_Robots_Expanded_Enhanced/releases/download/1.5.6.2/TF2-Be_With_Robots_Expanded_Enhanced-sm1.12.x.zip" $bwreeArchive
Assert-Sha256 $bwreeArchive "2a1977b74b7ab6e7ee6548b3251b571ee5c79270c515d353769655220d066db6"
$bwreeExtract = Join-Path $cacheRoot "bwree-1.5.6.2"
Extract-Asset $bwreeArchive $bwreeExtract (Join-Path $bwreeExtract "plugins/tf2_bwree.smx")
Copy-Item (Join-Path $bwreeExtract "plugins/tf2_bwree.smx") (Join-Path $pluginsRoot "tf2_bwree.smx") -Force

# SteamWorks sets the server browser's "Game" column to "Renown | <mode>"
# (scripting/renown/server_browser.inc). The git132 build is 32-bit only, like
# srcds_linux on the game servers; on a 64-bit srcds Renown runs without it.
$steamworksArchive = Join-Path $cacheRoot "SteamWorks-git132-linux.tar.gz"
Download-Asset "https://users.alliedmods.net/~kyles/builds/SteamWorks/SteamWorks-git132-linux.tar.gz" $steamworksArchive
Assert-Sha256 $steamworksArchive "c8b19182b13f9d166e9c113bea3559c3880beb214c819b6c79469772cf35b5fa"
$steamworksExtract = Join-Path $cacheRoot "steamworks-git132"
Extract-Tarball $steamworksArchive $steamworksExtract (Join-Path $steamworksExtract "addons/sourcemod/extensions/SteamWorks.ext.so")
Copy-Item (Join-Path $steamworksExtract "addons/sourcemod/extensions/SteamWorks.ext.so") (Join-Path $extensionsRoot "SteamWorks.ext.so") -Force

# StAC (Steph's AntiCheat), the server-side TF2 anticheat (#113), pinned to
# the v6.4.0 release. Its zip also brings the Connect, Conplex and SourceTV
# Manager extensions StAC needs (all 32-bit and 64-bit but Conplex, which is
# 32-bit only, like srcds_linux on the game servers). The SteamWorks build
# above stays: StAC only calls SteamWorks_GetPublicIP, which it has. Webcon
# and the Windows builds are left out. The settings are in
# cfg/sourcemod/stac.cfg.
$stacArchive = Join-Path $cacheRoot "stac-6.4.0.zip"
Download-Asset "https://github.com/sapphonie/StAC-tf2/releases/download/v6.4.0/stac.zip" $stacArchive
Assert-Sha256 $stacArchive "470752bd23d3df010eabd7bc4783ebc3c2dac02969e748ef5cbe65e1f911c7b5"
$stacExtract = Join-Path $cacheRoot "stac-6.4.0"
Extract-Asset $stacArchive $stacExtract (Join-Path $stacExtract "plugins/stac.smx")
Copy-Item (Join-Path $stacExtract "plugins/stac.smx") (Join-Path $pluginsRoot "stac.smx") -Force
foreach ($name in @("connect.ext.2.tf2.so", "conplex.ext.so", "sourcetvmanager.ext.2.tf2.so")) {
  Copy-Item (Join-Path $stacExtract "extensions/$name") (Join-Path $extensionsRoot $name) -Force
}
foreach ($name in @("connect.ext.2.tf2.so", "sourcetvmanager.ext.2.tf2.so")) {
  Copy-Item (Join-Path $stacExtract "extensions/x64/$name") (Join-Path $extensionsRoot "x64/$name") -Force
}
foreach ($name in @("stac.txt", "connect.games.txt", "conplex.games.txt", "sourcetvmanager.games.txt")) {
  Copy-Item (Join-Path $stacExtract "gamedata/$name") (Join-Path $gamedataRoot $name) -Force
}
Copy-Item (Join-Path $stacExtract "translations/stac.phrases.txt") (Join-Path $translationsRoot "stac.phrases.txt") -Force

# A package missing one of these fails at server start, so stop here instead.
$required = @(
  "plugins/tf2attributes.smx",
  "plugins/tf2utils.smx",
  "plugins/tf_econ_data.smx",
  "plugins/tf2playerclassdata.smx",
  "plugins/tf2_defenderbots.smx",
  "plugins/tf2_bwree.smx",
  "plugins/stac.smx",
  "extensions/actions.ext.2.tf2.so",
  "extensions/cbasenpc.ext.2.tf2.so",
  "extensions/collisionhook.ext.2.tf2.so",
  "extensions/rip.ext.so",
  "extensions/accelerator.ext.so",
  "extensions/SteamWorks.ext.so",
  "extensions/connect.ext.2.tf2.so",
  "extensions/conplex.ext.so",
  "extensions/sourcetvmanager.ext.2.tf2.so",
  "gamedata/actions.games.txt",
  "gamedata/cbasenpc.txt",
  "gamedata/collisionhook.txt",
  "gamedata/tf2.attributes.txt",
  "gamedata/tf2.utils.nosoop.txt",
  "gamedata/tf2.econ_data.txt",
  "gamedata/tf2pcdh.games.txt",
  "gamedata/tfdropweapon.games.txt",
  "gamedata/tf2.defenderbots.txt",
  "gamedata/tf2.bwree.txt",
  "gamedata/stac.txt",
  "gamedata/connect.games.txt",
  "gamedata/conplex.games.txt",
  "gamedata/sourcetvmanager.games.txt",
  "translations/bwree.phrases.txt",
  "translations/stac.phrases.txt",
  "configs/bwree/general.cfg",
  "configs/defenderbots"
)
$sourcemodRoot = Join-Path $gameRootPath "addons/sourcemod"
$missing = @($required | Where-Object { -not (Test-Path -LiteralPath (Join-Path $sourcemodRoot $_)) })
if ($missing.Count -gt 0) {
  throw "The SourceMod runtime is missing: $($missing -join ', ')"
}

Write-Host "SourceMod runtime dependencies are ready under $gameRootPath."
