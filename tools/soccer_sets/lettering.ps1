# The letters and crests of the soccer sets, drawn with Windows fonts into white-on-black masks (make.cjs reads them).
param([Parameter(Mandatory)][string]$Out)
Add-Type -AssemblyName System.Drawing
function New-Mask($name, $text, $font, $style, $pen, $spacing) {
  $bmp = New-Object System.Drawing.Bitmap 2400, 500, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.SmoothingMode = 'AntiAlias'; $g.Clear([System.Drawing.Color]::Black)
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $fam = New-Object System.Drawing.FontFamily $font
  $fmt = [System.Drawing.StringFormat]::GenericTypographic
  if ($spacing -gt 0) {
    $x = 60.0
    foreach ($ch in $text.ToCharArray()) {
      if ($ch -eq ' ') { $x += 90; continue }
      $p = New-Object System.Drawing.Drawing2D.GraphicsPath
      $p.AddString([string]$ch, $fam, $style, 260, (New-Object System.Drawing.PointF 0,60), $fmt)
      $b = $p.GetBounds(); $m = New-Object System.Drawing.Drawing2D.Matrix; $m.Translate($x - $b.X, 0); $p.Transform($m)
      $path.AddPath($p, $false); $x += $b.Width + $spacing
    }
  } else { $path.AddString($text, $fam, $style, 260, (New-Object System.Drawing.PointF 60,60), $fmt) }
  $path.FillMode = 'Winding'
  $g.FillPath([System.Drawing.Brushes]::White, $path)
  if ($pen -gt 0) { $pn = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), $pen; $pn.LineJoin = 'Round'; $g.DrawPath($pn, $path) }
  $bmp.Save((Join-Path $Out "mask_$name.bmp"), [System.Drawing.Imaging.ImageFormat]::Bmp); $g.Dispose(); $bmp.Dispose()
}
New-Mask 'RONALDO' 'RONALDO' 'Bahnschrift SemiBold Condensed' 1 5 30
New-Mask 'MESSI' 'MESSI' 'Bahnschrift SemiBold Condensed' 1 5 34
New-Mask 'n7' '7' 'Bahnschrift SemiBold Condensed' 1 12 0
New-Mask 'n10' '10' 'Bahnschrift SemiBold Condensed' 1 12 0
New-Mask 'miami' 'INTER MIAMI' 'Bahnschrift SemiBold Condensed' 1 6 26
New-Mask 'emirates' 'Fly Emirates' 'Georgia' 1 9 0
New-Mask 'ring' ([string][char]0x25C9) 'Segoe UI Symbol' 0 0 0
New-Mask 'stars' ([string][char]0x2605 * 3) 'Segoe UI Symbol' 0 0 0
# a plain shield, the same either way round (the female shirt's front mirrors its halves)
$bmp = New-Object System.Drawing.Bitmap 1600, 500, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
$g = [System.Drawing.Graphics]::FromImage($bmp); $g.SmoothingMode = 'AntiAlias'; $g.Clear([System.Drawing.Color]::Black)
$pts = [System.Drawing.Point[]]@((New-Object System.Drawing.Point 600,40), (New-Object System.Drawing.Point 1000,40), (New-Object System.Drawing.Point 1000,270), (New-Object System.Drawing.Point 800,460), (New-Object System.Drawing.Point 600,270))
$g.FillPolygon([System.Drawing.Brushes]::White, $pts); $bmp.Save((Join-Path $Out 'mask_shield.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp); $g.Dispose(); $bmp.Dispose()
