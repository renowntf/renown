# Crops preview screenshots: first to -Width (when set, for phone shots),
# then the empty page background off the bottom.
#   pwsh -NoProfile -File tools/trim-png.ps1 [-Width 390] <png> [<png> ...]
param(
	[int]$Width = 0,
	[Parameter(ValueFromRemainingArguments = $true)][string[]]$Paths
)
Add-Type -AssemblyName System.Drawing
foreach ($path in $Paths) {
	$bmp = [System.Drawing.Bitmap]::FromFile($path)
	if ($Width -gt 0 -and $Width -lt $bmp.Width) {
		$narrow = $bmp.Clone((New-Object System.Drawing.Rectangle 0, 0, $Width, $bmp.Height), $bmp.PixelFormat)
		$bmp.Dispose()
		$bmp = $narrow
	}
	$rect = New-Object System.Drawing.Rectangle 0, 0, $bmp.Width, $bmp.Height
	$data = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
	$bytes = New-Object byte[] ($data.Stride * $bmp.Height)
	[System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $bytes, 0, $bytes.Length)
	$bmp.UnlockBits($data)
	$stride = $data.Stride
	$last = $bmp.Height - 1
	$bg0 = $bytes[$last * $stride]; $bg1 = $bytes[$last * $stride + 1]; $bg2 = $bytes[$last * $stride + 2]
	$bottom = 0
	for ($y = $last; $y -ge 0 -and $bottom -eq 0; $y--) {
		$row = $y * $stride
		for ($x = 0; $x -lt $bmp.Width; $x += 2) {
			$i = $row + $x * 4
			if ([Math]::Abs($bytes[$i] - $bg0) + [Math]::Abs($bytes[$i + 1] - $bg1) + [Math]::Abs($bytes[$i + 2] - $bg2) -gt 12) { $bottom = $y; break }
		}
	}
	$height = [Math]::Min($bmp.Height, $bottom + 28)
	$crop = $bmp.Clone((New-Object System.Drawing.Rectangle 0, 0, $bmp.Width, $height), $bmp.PixelFormat)
	$bmp.Dispose()
	$crop.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
	$crop.Dispose()
	Write-Output "$path -> $height px"
}
