# Removes the flat background from assets/raw/*.png into assets/avatars/*.png
Add-Type -AssemblyName System.Drawing
foreach ($file in Get-ChildItem assets\raw\* -Include *.png -Exclude barbie-source.png, main.png) {
  $src = [System.Drawing.Bitmap]::FromFile($file.FullName)
  $w = $src.Width; $h = $src.Height
  $out = New-Object System.Drawing.Bitmap $w, $h
  $bg = $src.GetPixel(2, 2)
  $green = $bg.G -gt 180 -and $bg.R -lt 120
  $tol = if ($green) { 110 } else { 34 }
  $seen = New-Object 'bool[]' ($w * $h)
  $gone = New-Object 'bool[]' ($w * $h)
  $stack = New-Object System.Collections.Generic.Stack[int]
  for ($x = 0; $x -lt $w; $x++) { $stack.Push($x) }
  for ($y = 0; $y -lt $h; $y++) { $stack.Push($y * $w); $stack.Push($y * $w + $w - 1) }
  while ($stack.Count) {
    $i = $stack.Pop(); if ($seen[$i]) { continue }; $seen[$i] = $true
    $x = $i % $w; $y = [math]::Floor($i / $w)
    $c = $src.GetPixel($x, $y)
    if (([math]::Abs($c.R - $bg.R) + [math]::Abs($c.G - $bg.G) + [math]::Abs($c.B - $bg.B)) -gt $tol) { continue }
    $gone[$i] = $true
    if ($x -gt 0) { $stack.Push($i - 1) }; if ($x -lt $w - 1) { $stack.Push($i + 1) }
    if ($y -gt 0) { $stack.Push($i - $w) }; if ($y -lt $h - 1) { $stack.Push($i + $w) }
  }
  if (-not $green) {   # peel the coloured fringe left around the outline
    foreach ($pass in 1..2) {
      $peel = New-Object System.Collections.Generic.List[int]
      for ($y = 1; $y -lt $h - 1; $y++) { for ($x = 1; $x -lt $w - 1; $x++) {
        $i = $y * $w + $x
        if ($gone[$i] -or -not ($gone[$i-1] -or $gone[$i+1] -or $gone[$i-$w] -or $gone[$i+$w])) { continue }
        $c = $src.GetPixel($x, $y)
        if ($c.B -gt $c.R -and ([math]::Abs($c.R - $bg.R) + [math]::Abs($c.G - $bg.G) + [math]::Abs($c.B - $bg.B)) -lt 200) { $peel.Add($i) }
      } }
      foreach ($i in $peel) { $gone[$i] = $true }
    }
  }
  for ($y = 0; $y -lt $h; $y++) { for ($x = 0; $x -lt $w; $x++) {
    $i = $y * $w + $x
    if ($gone[$i]) { continue }
    $c = $src.GetPixel($x, $y)
    if ($green) {
      $max = [math]::Max($c.R, $c.B)
      if ($c.G - $max -gt 70) { continue }                                   # enclosed green
      if ($c.G -gt $max) { $c = [System.Drawing.Color]::FromArgb($c.A, $c.R, $max, $c.B) }  # green fringe
    }
    if (-not $green -and ($c.B - $c.R) -gt 24 -and ($c.B - $c.G) -gt 34) { continue }
    $out.SetPixel($x, $y, $c)
  } }
  $out.Save((Join-Path (Get-Location) "assets\avatars\$($file.Name)"), [System.Drawing.Imaging.ImageFormat]::Png)
  $src.Dispose(); $out.Dispose()
  "$($file.Name) done"
}
