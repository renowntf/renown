param(
  [Parameter(Mandatory = $true)][string]$FtpHost,
  [Parameter(Mandatory = $true)][int]$FtpPort,
  [Parameter(Mandatory = $true)][string]$FtpUser,
  [Parameter(Mandatory = $true)][string]$FtpPassword,
  [string]$RemoteRoot = "/",
  [string]$GameRoot = "game/tf",
  [Parameter(Mandatory = $true)][ValidatePattern('^[0-9]{17}$')][string]$MinidumpAccount
)

$ErrorActionPreference = "Stop"

function Get-FtpUri([string]$relativePath) {
  $normalizedRoot = $RemoteRoot.Trim("/")
  $normalizedFile = $relativePath.Replace("\\", "/")
  $normalizedFile = $normalizedFile -replace "^game/tf/", "tf/"
  if ($normalizedRoot.Length -gt 0) {
    return "ftp://$FtpHost`:$FtpPort/$normalizedRoot/$normalizedFile"
  }
  return "ftp://$FtpHost`:$FtpPort/$normalizedFile"
}

function New-FtpRequest([string]$remotePath, [string]$method) {
  $request = [Net.FtpWebRequest]::Create((Get-FtpUri $remotePath))
  $request.Method = $method
  $request.Credentials = [Net.NetworkCredential]::new($FtpUser, $FtpPassword)
  $request.UsePassive = $true
  $request.KeepAlive = $false
  return $request
}

function Get-RemoteFileSize([string]$remotePath) {
  $request = New-FtpRequest $remotePath ([Net.WebRequestMethods+Ftp]::GetFileSize)
  $response = $request.GetResponse()
  try {
    return $response.ContentLength
  } finally {
    $response.Dispose()
  }
}

function Get-RemoteText([string]$remotePath, [switch]$Optional) {
  $request = New-FtpRequest $remotePath ([Net.WebRequestMethods+Ftp]::DownloadFile)
  try {
    $response = $request.GetResponse()
    try {
      $reader = [IO.StreamReader]::new($response.GetResponseStream())
      try {
        return $reader.ReadToEnd()
      } finally {
        $reader.Dispose()
      }
    } finally {
      $response.Dispose()
    }
  } catch [Net.WebException] {
    if ($Optional -and $_.Exception.Response -is [Net.FtpWebResponse] -and $_.Exception.Response.StatusCode -eq [Net.FtpStatusCode]::ActionNotTakenFileUnavailable) {
      $_.Exception.Response.Dispose()
      return $null
    }
    throw
  }
}

function Get-RemoteNames([string]$remoteDirectory) {
  $request = New-FtpRequest "$remoteDirectory/" ([Net.WebRequestMethods+Ftp]::ListDirectory)
  $response = $request.GetResponse()
  try {
    $reader = [IO.StreamReader]::new($response.GetResponseStream())
    try {
      return @($reader.ReadToEnd() -split "`r?`n" | Where-Object { $_.Length -gt 0 })
    } finally {
      $reader.Dispose()
    }
  } finally {
    $response.Dispose()
  }
}

function Write-RedactedDiagnostics([string]$label, [string]$text) {
  $lines = @($text -split "`r?`n" | Where-Object {
      $_ -match "(?i)accelerator|crash|upload|presubmit|failed|error|unable to load"
    } | Where-Object {
      $_ -notmatch "(?i)token|authorization|password|secret"
    } | Select-Object -Last 25)
  if ($lines.Count -eq 0) {
    Write-Host "$label present; no redacted diagnostic lines found."
    return
  }
  Write-Host "$label diagnostic lines:"
  foreach ($line in $lines) {
    Write-Host ($line -replace "(?i)(account|steamid|user(id)?)(\s*[:=]\s*)\S+", '$1$2[redacted]')
  }
}

$requiredFiles = @(
  "addons/sourcemod/extensions/accelerator.ext.so",
  "addons/sourcemod/extensions/x64/accelerator.ext.so",
  "addons/sourcemod/extensions/accelerator.autoload",
  "addons/sourcemod/gamedata/accelerator.games.txt"
)

foreach ($relativePath in $requiredFiles) {
  $localPath = Join-Path $GameRoot $relativePath.Replace("/", [IO.Path]::DirectorySeparatorChar)
  if (-not (Test-Path -LiteralPath $localPath -PathType Leaf)) {
    throw "Missing local Accelerator artifact: $localPath"
  }
  $remotePath = "game/tf/$relativePath"
  $localSize = (Get-Item -LiteralPath $localPath).Length
  $remoteSize = Get-RemoteFileSize $remotePath
  if ($localSize -ne $remoteSize) {
    throw "Remote size mismatch for $remotePath. Local $localSize bytes, remote $remoteSize bytes"
  }
  Write-Host "Remote size verified: $remotePath ($remoteSize bytes)"
}

$coreText = Get-RemoteText "game/tf/addons/sourcemod/configs/core.cfg"
$coreValues = [ordered]@{
  MinidumpAccount = $MinidumpAccount
  MinidumpSymbolUpload = "3"
  MinidumpBinaryUpload = "yes"
  MinidumpPresubmit = "yes"
  MinidumpUrl = "https://crash.limetech.org/submit"
  MinidumpSymbolUrl = "https://crash.limetech.org/symbols/submit"
  MinidumpBinaryUrl = "https://crash.limetech.org/binary/submit"
}
foreach ($entry in $coreValues.GetEnumerator()) {
  $key = [regex]::Escape($entry.Key)
  $value = [regex]::Escape($entry.Value)
  if ($coreText -notmatch "(?m)^\s*`"$key`"\s*`"$value`"\s*$") {
    throw "Remote core.cfg is missing the expected $($entry.Key) value"
  }
}
Write-Host "Remote core.cfg verified with the Accelerator account and HTTPS endpoints."

$acceleratorLog = Get-RemoteText "game/tf/addons/sourcemod/logs/accelerator.log" -Optional
if ($null -eq $acceleratorLog) {
  Write-Host "No accelerator.log exists yet; no crash upload has been recorded on this server."
} else {
  Write-RedactedDiagnostics "accelerator.log" $acceleratorLog
}

$logNames = Get-RemoteNames "game/tf/addons/sourcemod/logs"
$latestErrorLog = $logNames | Where-Object { $_ -match '^errors_.*\.log$' } | Sort-Object | Select-Object -Last 1
if ($latestErrorLog) {
  $errorText = Get-RemoteText "game/tf/addons/sourcemod/logs/$latestErrorLog" -Optional
  if ($null -ne $errorText) {
    Write-RedactedDiagnostics $latestErrorLog $errorText
  }
} else {
  Write-Host "No SourceMod errors log is present in the remote logs directory."
}
