param(
  [Parameter(Mandatory = $true)][string]$FtpHost,
  [Parameter(Mandatory = $true)][int]$FtpPort,
  [Parameter(Mandatory = $true)][string]$FtpUser,
  [Parameter(Mandatory = $true)][string]$FtpPassword,
  [string]$RemoteRoot = "/",
  [string]$RenownConfig = "game/tf/cfg/sourcemod/renown.cfg",
  [string]$SyncToken = "",
  [string]$MinidumpAccount = "",
  [string]$RotationFile,
  [string]$RotationRemotePath = "game/tf/mapcycle.txt",
  [switch]$RotationOnly
)

$ErrorActionPreference = "Stop"
# Fail early with a readable message when the game server host is gone. The
# FTP client otherwise reports only "The remote name could not be resolved"
# from inside the first upload, which reads like a network blip.
try {
  [void][Net.Dns]::GetHostAddresses($FtpHost)
} catch {
  throw "The FTP host of this game server does not resolve in DNS, so the server was moved or cancelled. Set its *_FTP_HOST repository secret, and renown_public_address in the matching renown.*.cfg, to the new address."
}
if (-not $RotationOnly) {
  $repoRoot = Split-Path -Parent $PSScriptRoot
  $verifyRipext = Join-Path $PSScriptRoot "verify-ripext-runtime.ps1"
  if (-not (Test-Path -LiteralPath $verifyRipext -PathType Leaf)) {
    throw "Missing REST in Pawn runtime verifier: $verifyRipext"
  }
  & $verifyRipext -GameRoot (Join-Path $repoRoot "game/tf")
}
$files = @()
if (-not $RotationOnly) {
  $files = @(
  "game/tf/addons/sourcemod/plugins/renown.smx",
  "game/tf/addons/sourcemod/plugins/aot.smx",
  "game/tf/addons/sourcemod/plugins/navmesh.smx",
  "game/tf/addons/sourcemod/plugins/AllClassReviveMarker.smx",
  "game/tf/addons/sourcemod/plugins/ghostmode.smx",
  "game/tf/addons/sourcemod/plugins/trails-chroma.smx",
  "game/tf/addons/sourcemod/plugins/team_radar.smx",
  "game/tf/addons/sourcemod/plugins/stamina.smx",
  "game/tf/addons/sourcemod/plugins/TF2Chat-Annotations.smx",
  "game/tf/addons/sourcemod/plugins/tf2dropweapon.smx",
  "game/tf/addons/sourcemod/plugins/tf2dropweapon_config.smx",
  "game/tf/addons/sourcemod/plugins/tf2attributes.smx",
  "game/tf/addons/sourcemod/plugins/tf2_defenderbots.smx",
  "game/tf/addons/sourcemod/plugins/tf2_bwree.smx",
  "game/tf/addons/sourcemod/plugins/tf2utils.smx",
  "game/tf/addons/sourcemod/plugins/tf_econ_data.smx",
  "game/tf/addons/sourcemod/plugins/tf2playerclassdata.smx",
  "game/tf/addons/sourcemod/configs/renown_maps.cfg",
  "game/tf/addons/sourcemod/configs/renown_contracts.seed.cfg",
  "game/tf/addons/sourcemod/configs/renown_mvm_contracts.seed.cfg",
  "game/tf/addons/sourcemod/configs/tf2_team_radar.cfg",
  "game/tf/addons/sourcemod/configs/trails-list.cfg",
  "game/tf/addons/sourcemod/configs/dropweapon.cfg",
  "game/tf/addons/sourcemod/gamedata/renown.revivemarker.txt",
  "game/tf/addons/sourcemod/gamedata/tf2.allclassrevivemarker.txt",
  "game/tf/addons/sourcemod/gamedata/tfdropweapon.games.txt",
  "game/tf/addons/sourcemod/gamedata/tf2.attributes.txt",
  "game/tf/addons/sourcemod/gamedata/tf2.defenderbots.txt",
  "game/tf/addons/sourcemod/gamedata/tf2.bwree.txt",
  "game/tf/addons/sourcemod/gamedata/tf2.utils.nosoop.txt",
  "game/tf/addons/sourcemod/gamedata/tf2.econ_data.txt",
  "game/tf/addons/sourcemod/gamedata/tf2pcdh.games.txt",
  "game/tf/addons/sourcemod/gamedata/actions.games.txt",
  "game/tf/addons/sourcemod/gamedata/cbasenpc.txt",
  "game/tf/addons/sourcemod/gamedata/collisionhook.txt",
  "game/tf/addons/sourcemod/extensions/actions.ext.2.tf2.so",
  "game/tf/addons/sourcemod/extensions/x64/actions.ext.2.tf2.so",
  "game/tf/addons/sourcemod/extensions/cbasenpc.ext.2.tf2.so",
  "game/tf/addons/sourcemod/extensions/collisionhook.ext.2.tf2.so",
  "game/tf/addons/sourcemod/extensions/x64/collisionhook.ext.2.tf2.so",
  "game/tf/addons/sourcemod/extensions/rip.ext.so",
  "game/tf/addons/sourcemod/extensions/x64/rip.ext.so",
  "game/tf/addons/sourcemod/extensions/jansson.ext.so",
  "game/tf/addons/sourcemod/extensions/accelerator.ext.so",
  "game/tf/addons/sourcemod/extensions/x64/accelerator.ext.so",
  "game/tf/addons/sourcemod/extensions/accelerator.autoload",
  "game/tf/addons/sourcemod/gamedata/accelerator.games.txt",
  "game/tf/addons/sourcemod/configs/ripext/ca-bundle.crt",
  "game/tf/addons/sourcemod/configs/defenderbots/**",
  "game/tf/addons/sourcemod/configs/bwree/**",
  "game/tf/cfg/sourcemod/renown.cfg",
  "game/tf/cfg/sourcemod/allclassrevivemarker.cfg",
  "game/tf/cfg/sourcemod/trails-chroma.cfg",
  "game/tf/cfg/sourcemod/stamina.cfg",
  "game/tf/addons/sourcemod/translations/ghostmode.phrases.txt",
  "game/tf/addons/sourcemod/translations/bwree.phrases.txt",
  "game/tf/materials/trails/beam_01.vmt",
  "game/tf/materials/trails/beam_01.vtf",
  "game/tf/maps/**",
  # The Workshop missions that tools/workshop-import.ts installed.
  "game/tf/scripts/population/**"
  )
}
# Attack on Teufort's configs and missions come from its own checkout
# (tools/aot-source.ts), the files its release ships; aot.smx is built with
# the plugins above.
$aotFiles = @()
if (-not $RotationOnly) {
  $aotJson = & bun (Join-Path $PSScriptRoot "aot-files.ts")
  if ($LASTEXITCODE -ne 0) {
    throw "The Attack on Teufort file list failed (bun tools/aot-files.ts)"
  }
  $aotFiles = @($aotJson | ConvertFrom-Json)
}

if ($RotationOnly -and [string]::IsNullOrWhiteSpace($RotationFile)) {
  throw "RotationOnly requires -RotationFile"
}

function Get-FtpUri([string]$relativePath) {
  $normalizedRoot = $RemoteRoot.Trim("/")
  $normalizedFile = $relativePath.Replace("\\", "/")
  $normalizedFile = $normalizedFile -replace "^game/tf/", "tf/"
  if ($normalizedRoot.Length -gt 0) {
    return "ftp://$FtpHost`:$FtpPort/$normalizedRoot/$normalizedFile"
  }
  return "ftp://$FtpHost`:$FtpPort/$normalizedFile"
}

$knownRemoteDirectories = @{}
function Ensure-FtpDirectory([string]$relativeDirectory) {
  $segments = $relativeDirectory.Split('/', [StringSplitOptions]::RemoveEmptyEntries)
  $current = ""
  foreach ($segment in $segments) {
    if ($current.Length -gt 0) {
      $current = "$current/$segment"
    } else {
      $current = $segment
    }
    if ($knownRemoteDirectories.ContainsKey($current)) {
      continue
    }

    $request = [Net.FtpWebRequest]::Create((Get-FtpUri "$current/"))
    $request.Method = [Net.WebRequestMethods+Ftp]::MakeDirectory
    $request.Credentials = [Net.NetworkCredential]::new($FtpUser, $FtpPassword)
    $request.UsePassive = $true
    $request.KeepAlive = $false
    try {
      $response = $request.GetResponse()
      $response.Dispose()
    } catch [Net.WebException] {
      $ftpResponse = $_.Exception.Response
      if (-not ($ftpResponse -is [Net.FtpWebResponse]) -or $ftpResponse.StatusCode -ne [Net.FtpStatusCode]::ActionNotTakenFileUnavailable) {
        throw
      }
      $ftpResponse.Dispose()
    }
    $knownRemoteDirectories[$current] = $true
  }
}

function Upload-FtpFile([string]$localPath, [string]$remotePath, [string]$displayPath) {
  Ensure-FtpDirectory (Split-Path -Parent $remotePath).Replace([IO.Path]::DirectorySeparatorChar, "/")
  $request = [Net.FtpWebRequest]::Create((Get-FtpUri $remotePath))
  $request.Method = [Net.WebRequestMethods+Ftp]::UploadFile
  $request.Credentials = [Net.NetworkCredential]::new($FtpUser, $FtpPassword)
  $request.UseBinary = $true
  $request.UsePassive = $true
  $request.KeepAlive = $false
  $bytes = [IO.File]::ReadAllBytes($localPath)
  $request.ContentLength = $bytes.Length
  $stream = $request.GetRequestStream()
  try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() }
  $response = $request.GetResponse()
  try { Write-Host "Uploaded $displayPath" } finally { $response.Dispose() }
}

$effectiveRenownConfig = $RenownConfig
$temporaryRenownConfig = $null
$temporaryCoreConfig = $null
if (-not [string]::IsNullOrWhiteSpace($SyncToken)) {
  if ($SyncToken -match '[\r\n"]') {
    throw "SyncToken contains an unsupported config character"
  }
  if (-not (Test-Path -LiteralPath $RenownConfig)) {
    throw "Missing Renown server profile: $RenownConfig"
  }
  $temporaryRenownConfig = [IO.Path]::GetTempFileName()
  $profileText = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $RenownConfig).Path)
  $profileLines = $profileText -split "`r?`n"
  $profileLines = $profileLines | ForEach-Object {
    if ($_ -match '^\s*renown_sync_token\s+') {
      "renown_sync_token `"$SyncToken`""
    } else {
      $_
    }
  }
  [IO.File]::WriteAllText($temporaryRenownConfig, ($profileLines -join [Environment]::NewLine), [Text.UTF8Encoding]::new($false))
  $effectiveRenownConfig = $temporaryRenownConfig
}

if (-not [string]::IsNullOrWhiteSpace($MinidumpAccount)) {
  if ($MinidumpAccount -notmatch '^[0-9]{17}$') {
    throw "MinidumpAccount must be a 17-digit SteamID64"
  }
  $coreRemotePath = "game/tf/addons/sourcemod/configs/core.cfg"
  $coreRequest = [Net.FtpWebRequest]::Create((Get-FtpUri $coreRemotePath))
  $coreRequest.Method = [Net.WebRequestMethods+Ftp]::DownloadFile
  $coreRequest.Credentials = [Net.NetworkCredential]::new($FtpUser, $FtpPassword)
  $coreRequest.UsePassive = $true
  $coreRequest.KeepAlive = $false
  $coreResponse = $coreRequest.GetResponse()
  try {
    $coreReader = [IO.StreamReader]::new($coreResponse.GetResponseStream())
    $coreText = $coreReader.ReadToEnd()
    $coreReader.Dispose()
  } finally {
    $coreResponse.Dispose()
  }
  $coreEntries = @(
    "    `"MinidumpAccount`"    `"$MinidumpAccount`"",
    '    "MinidumpSymbolUpload"    "3"',
    '    "MinidumpBinaryUpload"    "yes"',
    '    "MinidumpPresubmit"    "yes"',
    '    "MinidumpUrl"    "http://crash.limetech.org/submit"',
    '    "MinidumpSymbolUrl"    "http://crash.limetech.org/symbols/submit"',
    '    "MinidumpBinaryUrl"    "http://crash.limetech.org/binary/submit"'
  )
  $missingCoreEntries = @()
  foreach ($coreEntry in $coreEntries) {
    $coreKey = [regex]::Match($coreEntry, '^\s*"([^"]+)"').Groups[1].Value
    $corePattern = "(?im)^[ \t]*`"$([regex]::Escape($coreKey))`"[^\r\n]*"
    if ($coreText -match $corePattern) {
      $coreText = [regex]::Replace($coreText, $corePattern, $coreEntry)
    } else {
      $missingCoreEntries += $coreEntry
    }
  }
  if ($missingCoreEntries.Count -gt 0) {
    $coreInsertAt = $coreText.LastIndexOf('}')
    if ($coreInsertAt -lt 0) {
      throw "core.cfg has no closing brace"
    }
    $coreText = $coreText.Insert($coreInsertAt, [Environment]::NewLine + ($missingCoreEntries -join [Environment]::NewLine) + [Environment]::NewLine)
  }
  $temporaryCoreConfig = [IO.Path]::GetTempFileName()
  [IO.File]::WriteAllText($temporaryCoreConfig, $coreText, [Text.UTF8Encoding]::new($false))
}

foreach ($relativePath in $files) {
  if ($relativePath -eq "game/tf/cfg/sourcemod/renown.cfg") {
    if (-not (Test-Path -LiteralPath $effectiveRenownConfig)) {
      throw "Missing Renown server profile: $RenownConfig"
    }
    $profilePath = (Resolve-Path -LiteralPath $effectiveRenownConfig).Path
    Upload-FtpFile $profilePath $relativePath $RenownConfig
    continue
  }
  $localPaths = @()
  if ($relativePath.EndsWith("/**")) {
    $directoryPath = $relativePath.Substring(0, $relativePath.Length - 3).Replace("/", [IO.Path]::DirectorySeparatorChar)
    if (-not (Test-Path -LiteralPath $directoryPath)) {
      throw "Missing deployment directory: $directoryPath"
    }
    $localPaths = @(Get-ChildItem -LiteralPath $directoryPath -Recurse -File | ForEach-Object { $_.FullName })
  } else {
    $localPath = $relativePath.Replace("/", [IO.Path]::DirectorySeparatorChar)
    if (-not (Test-Path -LiteralPath $localPath)) {
      throw "Missing deployment artifact: $relativePath"
    }
    $localPaths = @((Resolve-Path -LiteralPath $localPath).Path)
  }

  foreach ($localPath in $localPaths) {
    $resolvedRelativePath = $localPath.Substring((Get-Location).Path.Length + 1).Replace([IO.Path]::DirectorySeparatorChar, "/")
    Upload-FtpFile $localPath $resolvedRelativePath $resolvedRelativePath
  }
}

foreach ($aotFile in $aotFiles) {
  Upload-FtpFile $aotFile.from "game/tf/$($aotFile.to)" "aot: $($aotFile.to)"
}

if ($temporaryCoreConfig) {
  Upload-FtpFile $temporaryCoreConfig "game/tf/addons/sourcemod/configs/core.cfg" "game/tf/addons/sourcemod/configs/core.cfg"
}

if (-not [string]::IsNullOrWhiteSpace($RotationFile)) {
  if (-not (Test-Path -LiteralPath $RotationFile)) {
    throw "Missing rotation artifact: $RotationFile"
  }
  $rotationLocalPath = (Resolve-Path -LiteralPath $RotationFile).Path
  Upload-FtpFile $rotationLocalPath $RotationRemotePath $RotationFile
}

Write-Host "FTP deployment completed without deleting or renaming existing remote files."
if ($temporaryRenownConfig -and (Test-Path -LiteralPath $temporaryRenownConfig)) {
  Remove-Item -LiteralPath $temporaryRenownConfig -Force
}
if ($temporaryCoreConfig -and (Test-Path -LiteralPath $temporaryCoreConfig)) {
  Remove-Item -LiteralPath $temporaryCoreConfig -Force
}
