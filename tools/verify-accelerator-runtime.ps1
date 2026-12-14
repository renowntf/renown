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

# SHA-256 of the files in accelerator-2.6.0-git167-64931dd-linux.zip.
$checks = @(
  @{ RelativePath = "addons/sourcemod/extensions/accelerator.ext.so"; ElfClass = 1; ElfMachine = 3; Sha256 = "861b7cc2b494bb0a164d79e84185d71d9ee5b294b7ab578993c790196fc5e9aa" },
  @{ RelativePath = "addons/sourcemod/extensions/x64/accelerator.ext.so"; ElfClass = 2; ElfMachine = 62; Sha256 = "99f5ffd36c8400763a80feed11d623dc4615aadca80f4080ccae392bdcd4c46c" },
  @{ RelativePath = "addons/sourcemod/extensions/accelerator.autoload"; ElfClass = $null },
  @{ RelativePath = "addons/sourcemod/gamedata/accelerator.games.txt"; ElfClass = $null; HasContent = $true; Sha256 = "13cd1bbd49b831f1f990cff92ccb9a0886a5d47e849c423b0b8db9716e42f1b4" }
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
  if ($check.Sha256) {
    $actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $path).Hash.ToLowerInvariant()
    if ($actual -ne $check.Sha256) {
      throw "Accelerator file is not the git167 build: $path (SHA-256 $actual)"
    }
  }
}

Write-Host "Accelerator 2.6.0 git167 runtime verified for Linux 32-bit and 64-bit servers."
