param(
  [string]$GameRoot = "game/tf"
)

$ErrorActionPreference = "Stop"

function Get-ElfClass([string]$path) {
  $bytes = [IO.File]::ReadAllBytes($path)
  if ($bytes.Length -lt 5 -or $bytes[0] -ne 0x7f -or $bytes[1] -ne 0x45 -or $bytes[2] -ne 0x4c -or $bytes[3] -ne 0x46) {
    throw "Not an ELF binary: $path"
  }
  return $bytes[4]
}

$checks = @(
  @{ RelativePath = "addons/sourcemod/extensions/accelerator.ext.so"; ElfClass = 1 },
  @{ RelativePath = "addons/sourcemod/extensions/x64/accelerator.ext.so"; ElfClass = 2 },
  @{ RelativePath = "addons/sourcemod/extensions/accelerator.autoload"; ElfClass = $null },
  @{ RelativePath = "addons/sourcemod/gamedata/accelerator.games.txt"; ElfClass = $null }
)

foreach ($check in $checks) {
  $path = Join-Path $GameRoot $check.RelativePath
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
    throw "Missing Accelerator runtime file: $path"
  }
  if ($null -ne $check.ElfClass -and (Get-ElfClass $path) -ne $check.ElfClass) {
    throw "Unexpected ELF class for $path"
  }
}

Write-Host "Accelerator 2.6.0 runtime verified for Linux 32-bit and 64-bit servers."
