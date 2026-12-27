param(
  [string]$SourceModRoot = "tools/.sourcemod"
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
  # A busy download host answers 503 for a moment. Windows PowerShell 5 cannot retry.
  $retry = @{}
  if ($PSVersionTable.PSVersion.Major -ge 6) {
    $retry = @{ MaximumRetryCount = 5; RetryIntervalSec = 5 }
  }
  Invoke-WebRequest -Uri $uri -OutFile $path -MaximumRedirection 5 @retry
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

# AOT's include folder (aot.inc, navfile.inc) comes before SourceMod's: an
# older AOT installed on the build machine can leave its own copies there,
# without what the pinned AOT has (AOT_GetHumanTeam, FindNavFile).
$includeArgs = @("-i", $stampRoot, "-i", (Join-Path $aotSourceRoot "include"), "-i", $stockInclude, "-i", $includeRoot, "-i", $sourceRoot, "-i", $trailsInclude, "-i", $navMeshIncludeRoot)

# spcomp needs the quotes of AOT_BUILD_COMMIT="..." in its argument;
# PowerShell before 7.3 drops them unless they are escaped.
$aotDefines = @(Get-Content -LiteralPath (Join-Path $stampRoot "aot-defines.txt") | Where-Object { $_ })
if ($PSVersionTable.PSVersion -lt [version]"7.3") {
  $aotDefines = @($aotDefines | ForEach-Object { $_.Replace('"', '\"') })
}

# Defender Bots is Renown's copy of upstream 1.5.5 (third_party/defenderbots),
# built here so that a fix in that copy reaches the servers (#342). These are
# the include files 1.5.5 itself was built with (its sp.toml, at the commits
# of its release day). They are fetched, not copied into this repo: some of
# their authors gave no licence. Git checks what it fetches against the commit.
function Get-PinnedInclude([string]$repository, [string]$commit, [string]$path) {
  $checkout = Join-Path $repoRoot ".vendor-cache/defenderbots-includes/$($repository.Replace('/', '-'))-$($commit.Substring(0, 12))"
  $complete = Join-Path $checkout ".git/renown-complete"
  if (-not (Test-Path -LiteralPath $complete)) {
    Write-Host "Downloading $path of $repository"
    Remove-Item -Recurse -Force -LiteralPath $checkout -ErrorAction SilentlyContinue
    & git init --quiet $checkout
    if ($LASTEXITCODE -eq 0) { & git -C $checkout remote add origin "https://github.com/$repository.git" }
    if ($LASTEXITCODE -eq 0) { & git -C $checkout fetch --quiet --depth 1 origin $commit }
    if ($LASTEXITCODE -eq 0) { & git -C $checkout checkout --quiet $commit -- $path }
    if ($LASTEXITCODE -ne 0) {
      throw "$path of $repository could not be fetched at $commit"
    }
    New-Item -ItemType File -Path $complete | Out-Null
  }
  return Join-Path $checkout $path
}

$defenderIncludeArgs = @(
  "-i", $stockInclude,
  "-i", (Get-PinnedInclude "FlaminSarge/tf2attributes" "6f3470383d2a90b119b8fddd42abe7c323697da8" "scripting/include"),
  "-i", (Get-PinnedInclude "nosoop/SM-TFEconData" "59fbe4854ae82458fba01f0073a5f549f03c6c53" "scripting/include"),
  "-i", (Get-PinnedInclude "nosoop/SM-TFUtils" "7ae340eab7bff13da42cd7e92a447bd7b2cd0d55" "scripting/include"),
  "-i", (Get-PinnedInclude "TF2-DMB/CBaseNPC" "84ef91f543dce9a0a68e00506aedd5699bd9b9cc" "scripting/include"),
  "-i", (Get-PinnedInclude "Vinillia/actions.ext" "ae825fe26b5bbbf07c3ceb507fcb4c8557dac4e8" "sourcemod/include"),
  "-i", (Get-PinnedInclude "ErikMinekus/sm-ripext" "85aa3338a91a71b83e88cc9e7ccac098bc400a38" "pawn/scripting/include"),
  # Its include lines start with the folder's own name.
  "-i", (Split-Path -Parent (Get-PinnedInclude "OfficerSpy/SM_Stock_OfficerSpy" "692bbdfbe4bb3cbcff4dab9834ec8d487f7ad1ed" "stocklib_officerspy"))
)

function Compile-Plugin([string]$name, [string]$source, [string[]]$defines = @(), [string[]]$includes = $includeArgs) {
  $output = Join-Path $pluginRoot $name
  Write-Host "Compiling $source -> $output"
  # A warning fails the build, except in navmesh.sp and Defender Bots:
  # upstream code that SourcePawn 1.12 warns about.
  $strict = @(if ($name -notin @("navmesh.smx", "tf2_defenderbots.smx")) { "-E" })
  & $compiler @includes @defines @strict -O2 -o $output $source
  if ($LASTEXITCODE -ne 0) {
    throw "spcomp failed for $source with exit code $LASTEXITCODE"
  }
}

Compile-Plugin "aot.smx" (Join-Path $aotSourceRoot "aot.sp") $aotDefines
Compile-Plugin "renown.smx" (Join-Path $sourceRoot "renown.sp")
Compile-Plugin "navmesh.smx" $navMeshSource
Compile-Plugin "trails-chroma.smx" (Join-Path $sourceRoot "third_party/trails-chroma/trails-chroma.sp")
Compile-Plugin "staff_sync.smx" (Join-Path $sourceRoot "staff_sync.sp")
Compile-Plugin "renown_updater.smx" (Join-Path $sourceRoot "renown_updater.sp")
Compile-Plugin "tf2_defenderbots.smx" (Join-Path $sourceRoot "third_party/defenderbots/source/tf2_defenderbots.sp") @() $defenderIncludeArgs

Remove-Item -Recurse -Force -LiteralPath $stampRoot -ErrorAction SilentlyContinue
Write-Host "SourceMod plugin compilation completed."
