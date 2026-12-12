# Ships a Renown commit by hand to the game servers on the game VM. See the
# deployment runbook in renown-ops. Infra 3's autoship task
# normally does this for every master commit with a green build; tell Infra 3
# before you ship or roll back by hand.
#
#   ./tools/deploy-game.ps1 -Commit <sha>           build, install, check that commit
#   ./tools/deploy-game.ps1 -Commit <sha> -Force    restart even with players on
#   ./tools/deploy-game.ps1 -Status                 live commit, service, players
#   ./tools/deploy-game.ps1 -Check                  do Renown and REST in Pawn load
#   ./tools/deploy-game.ps1 -Rollback missions      put back the newest rollback archive
#   ./tools/deploy-game.ps1 -RestartPending         restart instances that waited for players to leave
#
# A ship copies the commit's files to /srv/renown/src-<short> on the VM, runs
# /srv/renown/build-pkg.sh there, then sudo /srv/renown/game-ship.sh, then
# game-ship.sh --check. The sync token and RCON passwords stay on the VM.
#
# The VM address and user come from RENOWN_GAME_HOST and RENOWN_GAME_USER
# (values in renown-ops), or from -VmHost and -VmUser.
[CmdletBinding(DefaultParameterSetName = "Ship")]
param(
  [Parameter(Mandatory = $true, ParameterSetName = "Ship")][string]$Commit,
  [Parameter(ParameterSetName = "Ship")][switch]$Force,
  [Parameter(Mandatory = $true, ParameterSetName = "Status")][switch]$Status,
  [Parameter(Mandatory = $true, ParameterSetName = "Check")][switch]$Check,
  [Parameter(Mandatory = $true, ParameterSetName = "Rollback")][ValidateSet("missions", "expeditions")][string]$Rollback,
  [Parameter(Mandatory = $true, ParameterSetName = "RestartPending")][switch]$RestartPending,
  [string]$VmHost = $env:RENOWN_GAME_HOST,
  [string]$VmUser = $env:RENOWN_GAME_USER,
  [string]$KeyFile = (Join-Path $HOME ".ssh/id_ed25519")
)

$ErrorActionPreference = "Stop"
if (-not $VmHost -or -not $VmUser) {
  throw "Set RENOWN_GAME_HOST and RENOWN_GAME_USER (values in renown-ops), or pass -VmHost and -VmUser"
}
$ship = "/srv/renown/game-ship.sh"

foreach ($tool in "git", "ssh", "scp") {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
    throw "$tool is not on PATH"
  }
}
if (-not (Test-Path -LiteralPath $KeyFile -PathType Leaf)) {
  throw "Missing SSH key $KeyFile (the deploy user's key for the game VM)"
}
$sshOptions = @(
  "-i", $KeyFile,
  "-o", "IdentitiesOnly=yes",
  "-o", "BatchMode=yes",
  "-o", "ConnectTimeout=15",
  "-o", "ServerAliveInterval=30",
  "-o", "StrictHostKeyChecking=accept-new"
)
$target = "$VmUser@$VmHost"

# Runs one shell command on the VM, shows its output, returns its exit code.
function Invoke-Vm([string]$command) {
  & ssh @sshOptions $target $command | Out-Host
  return $LASTEXITCODE
}

switch ($PSCmdlet.ParameterSetName) {
  "Status" { exit (Invoke-Vm "sudo $ship --status") }
  "Check" { exit (Invoke-Vm "sudo $ship --check") }
  "Rollback" { exit (Invoke-Vm "sudo $ship --rollback $Rollback") }
  "RestartPending" { exit (Invoke-Vm "sudo $ship --restart-pending") }
}

# Only commits on origin/master go to the game servers.
$repoRoot = Split-Path -Parent $PSScriptRoot
& git -C $repoRoot fetch --quiet origin master
if ($LASTEXITCODE -ne 0) {
  throw "git fetch origin master failed"
}
$sha = & git -C $repoRoot rev-parse --verify --quiet "$Commit^{commit}"
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($sha)) {
  throw "Unknown commit: $Commit"
}
$sha = $sha.Trim()
& git -C $repoRoot merge-base --is-ancestor $sha origin/master
if ($LASTEXITCODE -ne 0) {
  throw "Commit $sha is not on origin/master. Merge it to master first."
}
$short = $sha.Substring(0, 8)

# The source goes over as a file: piping binary data between native commands
# is not safe in every PowerShell version. scp gets a plain file name (no
# drive letter), which every scp build reads as a local path.
$tempDir = [IO.Path]::GetTempPath()
$archiveName = "renown-src-$short.tar.gz"
$archive = Join-Path $tempDir $archiveName
$remoteArchive = "/tmp/$archiveName"
try {
  & git -C $repoRoot -c core.autocrlf=false -c core.eol=lf archive --format=tar.gz -o $archive $sha
  if ($LASTEXITCODE -ne 0) {
    throw "git archive $short failed"
  }
  Push-Location $tempDir
  try {
    & scp @sshOptions $archiveName "${target}:$remoteArchive"
    if ($LASTEXITCODE -ne 0) {
      throw "Copying the source to the VM failed"
    }
  } finally {
    Pop-Location
  }
} finally {
  if (Test-Path -LiteralPath $archive) {
    Remove-Item -LiteralPath $archive -Force
  }
}

$src = "/srv/renown/src-$short"
$pkg = "/srv/renown/pkg-$short.tgz"
$code = Invoke-Vm "set -e; sudo rm -rf $src; sudo mkdir -p $src; sudo tar -xzf $remoteArchive -C $src; rm -f $remoteArchive"
if ($code -ne 0) {
  throw "Unpacking the source on the VM failed (exit $code)"
}

# The popfiles and nav meshes are not in git (tools/tf-assets/README.md): they
# come from the VM's store before the package is built.
$code = Invoke-Vm "sudo sh $src/tools/tf-assets/fetch.sh /srv/renown-tf-assets game/"
if ($code -ne 0) {
  throw "Putting the popfiles and nav meshes in place on the VM failed (exit $code). Send the VM the objects it lacks: sh tools/tf-assets/sync.sh <store> $target /srv/renown-tf-assets game/"
}

Write-Host "Building the server package for $short on the VM (log /tmp/build-$short.log there)."
$code = Invoke-Vm "cd /srv/renown && sudo ./build-pkg.sh $src $pkg > /tmp/build-$short.log 2>&1 || { tail -n 40 /tmp/build-$short.log; exit 1; }"
if ($code -ne 0) {
  throw "The package build for $short failed. The live servers are unchanged."
}

$forceFlag = ""
if ($Force) {
  $forceFlag = "--force "
}
$code = Invoke-Vm "sudo $ship $forceFlag$pkg $sha"
if ($code -eq 75) {
  Write-Host "Another rollout holds /srv/renown/ship.lock. Try again when it ends."
  exit 75
}
if ($code -ne 0) {
  throw "game-ship.sh failed (exit $code). Check with -Status. Undo with -Rollback missions or -Rollback expeditions."
}

# Wait up to 3 minutes for each restarted instance to load Renown and REST in
# Pawn. --check prints <instance>:ok, :pending (waits for players to leave) or
# :bad per instance.
$result = ""
for ($try = 0; $try -lt 18; $try++) {
  Start-Sleep -Seconds 10
  $result = (& ssh @sshOptions $target "sudo $ship --check") -join " "
  if ($result -and $result -notmatch ":bad") {
    break
  }
}
Write-Host "Check: $result"
if (-not $result -or $result -match ":bad") {
  throw "Renown or REST in Pawn did not load after the install of $short. Undo with -Rollback missions and -Rollback expeditions."
}

# Drop sources and packages of earlier ships, as Infra 3's autoship does. The
# daily rotation reads the live commit's source, which stays.
$null = Invoke-Vm "sudo find /srv/renown -maxdepth 1 -name 'src-*' ! -name 'src-$short' -mmin +60 -exec rm -rf {} +; sudo find /srv/renown -maxdepth 1 -name 'pkg-*.tgz' ! -name 'pkg-$short.tgz' -mmin +60 -delete"
Write-Host "Installed $short on both game servers. An instance shown as pending restarts later: run -RestartPending once it is empty."
