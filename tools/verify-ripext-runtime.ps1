param(
  [string]$GameRoot = "game/tf"
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
$gameRootPath = if ([IO.Path]::IsPathRooted($GameRoot)) {
  $GameRoot
} else {
  Join-Path $repoRoot $GameRoot
}
$marker = "renown-ripext-frame-queue-lock-v1"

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

function Assert-BinaryContains([string]$path, [string]$text) {
  $bytes = [IO.File]::ReadAllBytes($path)
  $needle = [Text.Encoding]::ASCII.GetBytes($text)
  for ($offset = 0; $offset -le $bytes.Length - $needle.Length; $offset++) {
    $matched = $true
    for ($index = 0; $index -lt $needle.Length; $index++) {
      if ($bytes[$offset + $index] -ne $needle[$index]) {
        $matched = $false
        break
      }
    }
    if ($matched) {
      return
    }
  }
  throw "Patched REST in Pawn marker is missing from $path"
}

$checks = @(
  @{ RelativePath = "addons/sourcemod/extensions/rip.ext.so"; ElfClass = 1; ElfMachine = 3 },
  @{ RelativePath = "addons/sourcemod/extensions/x64/rip.ext.so"; ElfClass = 2; ElfMachine = 62 }
)

foreach ($check in $checks) {
  $path = Join-Path $gameRootPath $check.RelativePath
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
    throw "Missing REST in Pawn runtime file: $path"
  }
  $elf = Get-ElfMetadata $path
  if ($elf.Class -ne $check.ElfClass -or $elf.Machine -ne $check.ElfMachine) {
    throw "Unexpected ELF architecture for $path"
  }
  Assert-BinaryContains $path $marker
}

Write-Host "Patched REST in Pawn runtime verified for Linux 32-bit and 64-bit servers."
