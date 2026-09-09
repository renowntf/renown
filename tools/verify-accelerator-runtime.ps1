param(
  [string]$GameRoot = "game/tf"
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
$gameRootPath = if ([IO.Path]::IsPathRooted($GameRoot)) { $GameRoot } else { Join-Path $repoRoot $GameRoot }

function Get-ElfMetadata([string]$path) {
  $bytes = [IO.File]::ReadAllBytes($path)
  if ($bytes.Length -lt 20 -or $bytes[0] -ne 0x7f -or $bytes[1] -ne 0x45 -or $bytes[2] -ne 0x4c -or $bytes[3] -ne 0x46) {
    throw "Not an ELF binary: $path"
  }
  return [PSCustomObject]@{
    Class = $bytes[4]
    Machine = [BitConverter]::ToUInt16($bytes, 18)
  }
}

$checks = @(
  @{ RelativePath = "addons/sourcemod/extensions/accelerator.ext.so"; ElfClass = 1; ElfMachine = 3 },
  @{ RelativePath = "addons/sourcemod/extensions/x64/accelerator.ext.so"; ElfClass = 2; ElfMachine = 62 },
  @{ RelativePath = "addons/sourcemod/extensions/accelerator.autoload"; ElfClass = $null },
  @{ RelativePath = "addons/sourcemod/gamedata/accelerator.games.txt"; ElfClass = $null; HasContent = $true }
)

foreach ($check in $checks) {
  $path = Join-Path $gameRootPath $check.RelativePath
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
    throw "Missing Accelerator runtime file: $path"
  }
  if ($check.HasContent -and (Get-Item -LiteralPath $path).Length -le 0) {
    throw "Empty Accelerator runtime file: $path"
  }
  if ($null -ne $check.ElfClass) {
    $elf = Get-ElfMetadata $path
    if ($elf.Class -ne $check.ElfClass -or $elf.Machine -ne $check.ElfMachine) {
      throw "Unexpected ELF architecture for $path"
    }
  }
}

Write-Host "Accelerator 2.6.0 runtime verified for Linux 32-bit and 64-bit servers."
