param(
  [Parameter(Mandatory = $true)][string]$FtpHost,
  [Parameter(Mandatory = $true)][int]$FtpPort,
  [Parameter(Mandatory = $true)][string]$FtpUser,
  [Parameter(Mandatory = $true)][string]$FtpPassword,
  [string]$RemoteRoot = "/"
)

$ErrorActionPreference = "Stop"
$files = @(
  "game/tf/addons/sourcemod/plugins/renown.smx",
  "game/tf/addons/sourcemod/plugins/AllClassReviveMarker.smx",
  "game/tf/addons/sourcemod/plugins/ghostmode.smx",
  "game/tf/addons/sourcemod/plugins/trails-chroma.smx",
  "game/tf/addons/sourcemod/plugins/team_radar.smx",
  "game/tf/addons/sourcemod/plugins/stamina.smx",
  "game/tf/addons/sourcemod/plugins/TF2Chat-Annotations.smx",
  "game/tf/addons/sourcemod/plugins/tf2dropweapon.smx",
  "game/tf/addons/sourcemod/plugins/tf2dropweapon_config.smx",
  "game/tf/addons/sourcemod/configs/renown_maps.cfg",
  "game/tf/addons/sourcemod/configs/renown_contracts.seed.cfg",
  "game/tf/addons/sourcemod/configs/tf2_team_radar.cfg",
  "game/tf/addons/sourcemod/configs/trails-list.cfg",
  "game/tf/addons/sourcemod/gamedata/tf2.allclassrevivemarker.txt",
  "game/tf/addons/sourcemod/gamedata/tfdropweapon.games.txt",
  "game/tf/cfg/sourcemod/renown.cfg",
  "game/tf/cfg/sourcemod/allclassrevivemarker.cfg",
  "game/tf/cfg/sourcemod/trails-chroma.cfg",
  "game/tf/cfg/sourcemod/stamina.cfg",
  "game/tf/addons/sourcemod/translations/ghostmode.phrases.txt",
  "game/tf/materials/trails/beam_01.vmt",
  "game/tf/materials/trails/beam_01.vtf"
)

function Get-FtpUri([string]$relativePath) {
  $normalizedRoot = $RemoteRoot.Trim("/")
  $normalizedFile = $relativePath.Replace("\\", "/")
  $normalizedFile = $normalizedFile -replace "^game/tf/", "tf/"
  if ($normalizedRoot.Length -gt 0) {
    return "ftp://$FtpHost`:$FtpPort/$normalizedRoot/$normalizedFile"
  }
  return "ftp://$FtpHost`:$FtpPort/$normalizedFile"
}

foreach ($relativePath in $files) {
  $localPath = $relativePath.Replace("/", [IO.Path]::DirectorySeparatorChar)
  if (-not (Test-Path -LiteralPath $localPath)) {
    throw "Missing deployment artifact: $relativePath"
  }
  $request = [Net.FtpWebRequest]::Create((Get-FtpUri $relativePath))
  $request.Method = [Net.WebRequestMethods+Ftp]::UploadFile
  $request.Credentials = [Net.NetworkCredential]::new($FtpUser, $FtpPassword)
  $request.UseBinary = $true
  $request.UsePassive = $true
  $request.KeepAlive = $false
  $bytes = [IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $localPath))
  $request.ContentLength = $bytes.Length
  $stream = $request.GetRequestStream()
  try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() }
  $response = $request.GetResponse()
  try { Write-Host "Uploaded $relativePath" } finally { $response.Dispose() }
}

Write-Host "FTP deployment completed without deleting or renaming existing remote files."
