# The letters of the Dodger blue set, drawn with Windows fonts into white-on-black masks (make.cjs reads them).
param([Parameter(Mandatory)][string]$Out)
Add-Type -AssemblyName System.Drawing
function New-Mask($name, $text, $font, $style, $pen, $spacing) {
  $bmp = New-Object System.Drawing.Bitmap 1600, 500, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.SmoothingMode = 'AntiAlias'; $g.Clear([System.Drawing.Color]::Black)
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $fam = New-Object System.Drawing.FontFamily $font
  $fmt = [System.Drawing.StringFormat]::GenericTypographic
  if ($spacing -gt 0) {
    $x = 60.0
    foreach ($ch in $text.ToCharArray()) {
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
New-Mask 'script' 'Dodgers' 'Segoe Script' 1 15 0
New-Mask 'name' 'OHTANI' 'Bahnschrift SemiBold Condensed' 1 5 34
New-Mask 'L' 'L' 'Impact' 0 0 0
New-Mask 'A' 'A' 'Impact' 0 0 0
