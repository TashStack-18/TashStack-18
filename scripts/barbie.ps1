# Cuts the pink silhouette out of assets/raw/barbie-source.png (black background becomes see-through).
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Bitmap]::FromFile((Join-Path (Get-Location) "assets\raw\barbie-source.png"))
$w = $src.Width; $h = $src.Height
$full = New-Object System.Drawing.Bitmap $w, $h
$minX = $w; $minY = $h; $maxX = 0; $maxY = 0
$limit = [math]::Floor($h * 0.965)   # skip the stray mark along the bottom edge
for ($y = 0; $y -lt $limit; $y++) { for ($x = 0; $x -lt $w; $x++) {
  $c = $src.GetPixel($x, $y)
  $a = [math]::Min(255, [math]::Max(0, [int](($c.R - 40) * 255 / 200)))
  if ($c.R - $c.G -lt 40) { $a = 0 }
  if ($a -gt 0) { $full.SetPixel($x, $y, [System.Drawing.Color]::FromArgb($a, 255, 86, 158)) }
  if ($a -gt 120) { if ($x -lt $minX) { $minX = $x }; if ($x -gt $maxX) { $maxX = $x }; if ($y -lt $minY) { $minY = $y }; if ($y -gt $maxY) { $maxY = $y } }
} }
$cw = $maxX - $minX + 1; $ch = $maxY - $minY + 1
$out = New-Object System.Drawing.Bitmap $cw, $ch
$g = [System.Drawing.Graphics]::FromImage($out)
$g.DrawImage($full, (New-Object System.Drawing.Rectangle 0, 0, $cw, $ch), (New-Object System.Drawing.Rectangle $minX, $minY, $cw, $ch), 'Pixel')
$out.Save((Join-Path (Get-Location) "assets\avatars\barbie.png"), [System.Drawing.Imaging.ImageFormat]::Png)
"cut ${cw}x${ch} from ${w}x${h}"
$g.Dispose(); $out.Dispose(); $full.Dispose(); $src.Dispose()
