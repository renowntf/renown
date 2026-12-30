# The Windows half of push-check-desktop.ts: takes a picture of the screen
# while the notification shows, clicks the notification with the mouse and says
# what Windows did with the click. For a Windows runner only: it moves the
# mouse. Runs on Windows PowerShell 5.1, which has UI Automation.
#
# Prints "ready", waits for a line on its input, then prints one line each:
#   clicked        the mouse was pressed on the notification
#   launch <id>    Windows started Chrome with this id for the click
#   note <text>    something the report should say
param(
  [Parameter(Mandatory = $true)][string]$Title,
  [Parameter(Mandatory = $true)][string]$Picture,
  [ValidateSet("chrome", "system")][string]$Popup = "system"
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing
Add-Type -Namespace Renown -Name Desk -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint x, uint y, uint data, UIntPtr extra);
[DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
'@
[Renown.Desk]::SetProcessDPIAware() | Out-Null

function Send-Line([string]$text) {
  [Console]::Out.WriteLine($text)
  [Console]::Out.Flush()
}

# The middle of the notification's title on the screen, or nothing.
$root = [System.Windows.Automation.AutomationElement]::RootElement
$named = New-Object System.Windows.Automation.PropertyCondition(
  [System.Windows.Automation.AutomationElement]::NameProperty, $Title)
function Find-Spot {
  try {
    $found = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $named)
    if (-not $found) { return $null }
    $box = $found.Current.BoundingRectangle
    if ($box.IsEmpty -or $box.Width -lt 1) { return $null }
    return New-Object System.Drawing.Point(
      [int]($box.X + $box.Width / 2), [int]($box.Y + $box.Height / 2))
  } catch {
    # It went away while it was read.
    return $null
  }
}

function Wait-Spot([int]$seconds) {
  $end = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $end) {
    if (Find-Spot) {
      # It slides in: read the place again once it holds still.
      Start-Sleep -Milliseconds 700
      return Find-Spot
    }
    Start-Sleep -Milliseconds 150
  }
  return $null
}

function Save-Screen {
  try {
    $screen = [System.Windows.Forms.SystemInformation]::VirtualScreen
    $image = New-Object System.Drawing.Bitmap($screen.Width, $screen.Height)
    $canvas = [System.Drawing.Graphics]::FromImage($image)
    $canvas.CopyFromScreen($screen.Location, [System.Drawing.Point]::Empty, $screen.Size)
    $image.Save($Picture, [System.Drawing.Imaging.ImageFormat]::Png)
  } catch {
    Send-Line "note Windows gave no picture of its screen"
  }
}

function Open-NotificationCentre {
  $windowsKey = 0x5B
  $n = 0x4E
  $up = 2
  [Renown.Desk]::keybd_event($windowsKey, 0, 0, [UIntPtr]::Zero)
  [Renown.Desk]::keybd_event($n, 0, 0, [UIntPtr]::Zero)
  [Renown.Desk]::keybd_event($n, 0, $up, [UIntPtr]::Zero)
  [Renown.Desk]::keybd_event($windowsKey, 0, $up, [UIntPtr]::Zero)
}

Send-Line "ready"
[Console]::In.ReadLine() | Out-Null

if ($Popup -eq "chrome") {
  # Chrome's own popup: the lower right corner (CORNER in push-check-desktop.ts).
  Start-Sleep -Seconds 1
  $area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
  $spot = New-Object System.Drawing.Point(($area.Right - 200), ($area.Bottom - 45))
} else {
  $spot = Wait-Spot 6
  if (-not $spot) {
    Send-Line "note Windows showed no banner, so its notification centre was opened"
    Open-NotificationCentre
    $spot = Wait-Spot 5
  }
}
Save-Screen
if (-not $spot) {
  Send-Line "note The notification was not found on the Windows screen"
  exit 0
}

[Renown.Desk]::SetCursorPos($spot.X, $spot.Y) | Out-Null
Start-Sleep -Milliseconds 300
[Renown.Desk]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)
[Renown.Desk]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
Send-Line "clicked"
if ($Popup -eq "chrome") { exit 0 }

# Windows starts Chrome for the click, but with the merc's usual profile and
# not the temporary one of the check. Read the id it was started with, for the
# check to hand on, and stop that second Chrome.
$end = (Get-Date).AddSeconds(10)
while ((Get-Date) -lt $end) {
  $started = Get-CimInstance Win32_Process -Filter "Name = 'chrome.exe'" |
    Where-Object { $_.CommandLine -match '--notification-launch-id="?([^"\s]+)' } |
    Select-Object -First 1
  if ($started) {
    $started.CommandLine -match '--notification-launch-id="?([^"\s]+)' | Out-Null
    Send-Line "launch $($Matches[1])"
    Stop-Process -Id $started.ProcessId -Force -ErrorAction SilentlyContinue
    exit 0
  }
  Start-Sleep -Milliseconds 100
}
Send-Line "note Windows started no Chrome for the click"
