param([string]$OutDir, [string]$Sheet)
# The 10 VIP guild logos (28-37): ornate, symmetric crests in the look of V15's first 20 (24 x 24, a tinted dark tile, a thin
# coloured frame, a shaded motif with dark cut-outs). Drawn at 8x and scaled down, so the edges soften as the originals' do.
Add-Type -AssemblyName System.Drawing
$null = New-Item -ItemType Directory -Force $OutDir
$S = 8
$W = 24 * $S

function C($r, $g, $b) { [System.Drawing.Color]::FromArgb(255, [int]$r, [int]$g, [int]$b) }
function Mix($a, $b, $t) { C ($a.R + ($b.R - $a.R) * $t) ($a.G + ($b.G - $a.G) * $t) ($a.B + ($b.B - $a.B) * $t) }
function P([double]$x) { [single]($x * $S) }

# A petal from the origin up to (0, -len): a pointed leaf `wid` wide at `belly` (0..1) of its length; lit from base dark to tip light.
function PetalPath($len, $wid, $belly) {
  $p = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $p.AddBezier((P 0), (P 0), (P (-$wid * 1.6)), (P (-$len * $belly * 0.55)), (P (-$wid * 1.1)), (P (-$len * ($belly + 0.3))), (P 0), (P (-$len)))
  $p.AddBezier((P 0), (P (-$len)), (P ($wid * 1.1)), (P (-$len * ($belly + 0.3))), (P ($wid * 1.6)), (P (-$len * $belly * 0.55)), (P 0), (P 0))
  $p.CloseFigure()
  return $p
}
function FillShape($g, $p, $dark, $light, $line, $lw) {
  $br = [System.Drawing.Drawing2D.PathGradientBrush]::new($p)
  $bb = $p.GetBounds()
  $br.CenterPoint = [System.Drawing.PointF]::new($bb.X + $bb.Width * 0.5, $bb.Y + $bb.Height * 0.32)
  $br.CenterColor = $light
  $br.SurroundColors = [System.Drawing.Color[]]@($dark)
  $g.FillPath($br, $p)
  $pen = [System.Drawing.Pen]::new($line, [single]($S * $lw)); $g.DrawPath($pen, $p); $pen.Dispose(); $br.Dispose()
}
function Petal($g, $ang, $off, $len, $wid, $belly, $dark, $light, $line) {
  $wid = $wid * 1.5
  $st = $g.Save()
  $g.RotateTransform([single]$ang)
  $g.TranslateTransform(0, (P (-$off)))
  $p = PetalPath $len $wid $belly
  FillShape $g $p $dark $light $line 0.9
  # the inner leaf: a darker one in the middle, lit again by a thin line, as the originals' cut-outs
  $q = PetalPath ($len * 0.62) ($wid * 0.42) $belly
  $st2 = $g.Save(); $g.TranslateTransform(0, (P (-$len * 0.12)))
  $bq = [System.Drawing.SolidBrush]::new((Mix $dark (C 0 0 0) 0.35)); $g.FillPath($bq, $q); $bq.Dispose()
  $pq = [System.Drawing.Pen]::new((Mix $light (C 255 255 255) 0.5), [single]($S * 0.45)); $g.DrawPath($pq, $q); $pq.Dispose()
  $g.Restore($st2)
  $p.Dispose(); $q.Dispose()
  $g.Restore($st)
}
function Orb($g, $cx, $cy, $r, $dark, $light, $line) {
  $p = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $p.AddEllipse((P ($cx - $r)), (P ($cy - $r)), (P (2 * $r)), (P (2 * $r)))
  $br = [System.Drawing.Drawing2D.PathGradientBrush]::new($p)
  $br.CenterPoint = [System.Drawing.PointF]::new((P ($cx - $r * 0.3)), (P ($cy - $r * 0.3)))
  $br.CenterColor = $light
  $br.SurroundColors = [System.Drawing.Color[]]@($dark)
  $g.FillPath($br, $p)
  $pen = [System.Drawing.Pen]::new($line, [single]($S * 0.75))
  $g.DrawPath($pen, $p)
  $pen.Dispose(); $br.Dispose(); $p.Dispose()
}
function Ring($g, $cx, $cy, $r, $col, $w) {
  $pen = [System.Drawing.Pen]::new($col, [single]($S * $w))
  $g.DrawEllipse($pen, (P ($cx - $r)), (P ($cy - $r)), (P (2 * $r)), (P (2 * $r)))
  $pen.Dispose()
}
function Diamond($g, $cx, $cy, $rx, $ry, $dark, $light, $line) {
  $pts = [System.Drawing.PointF[]]@([System.Drawing.PointF]::new((P $cx), (P ($cy - $ry))), [System.Drawing.PointF]::new((P ($cx + $rx)), (P $cy)),
    [System.Drawing.PointF]::new((P $cx), (P ($cy + $ry))), [System.Drawing.PointF]::new((P ($cx - $rx)), (P $cy)))
  $r = [System.Drawing.RectangleF]::new((P ($cx - $rx)), (P ($cy - $ry)), (P (2 * $rx)), (P (2 * $ry)))
  $br = [System.Drawing.Drawing2D.LinearGradientBrush]::new($r, $light, $dark, [single]45)
  $g.FillPolygon($br, $pts)
  $pen = [System.Drawing.Pen]::new($line, [single]($S * 0.75)); $g.DrawPolygon($pen, $pts); $pen.Dispose(); $br.Dispose()
}
# n petals round the centre (12, 12)
function Ring-Petals($g, $n, $start, $off, $len, $wid, $belly, $dark, $light, $line) {
  $st = $g.Save()
  $g.TranslateTransform((P 12), (P 12))
  for ($i = 0; $i -lt $n; $i++) { Petal $g ($start + 360.0 * $i / $n) $off $len $wid $belly $dark $light $line }
  $g.Restore($st)
}

# The tile: a dark tint of the hue fading to black at the edge, a 1 px frame, a fainter one 2 px in, four corner dots.
function Tile($g, $hue) {
  $g.Clear((Mix (C 0 0 0) $hue 0.14))
  $p = [System.Drawing.Drawing2D.GraphicsPath]::new(); $p.AddRectangle([System.Drawing.RectangleF]::new(0, 0, $W, $W))
  $br = [System.Drawing.Drawing2D.PathGradientBrush]::new($p)
  $br.CenterColor = (Mix (C 0 0 0) $hue 0.34); $br.SurroundColors = [System.Drawing.Color[]]@((C 4 4 6))
  $g.FillPath($br, $p); $br.Dispose(); $p.Dispose()
}
function Frame($g, $hue) {
  $pen = [System.Drawing.Pen]::new($hue, [single]($S * 1.1)); $g.DrawRectangle($pen, [single]($S * 0.55), [single]($S * 0.55), [single]($W - $S * 1.1), [single]($W - $S * 1.1)); $pen.Dispose()
  $pen2 = [System.Drawing.Pen]::new((Mix (C 0 0 0) $hue 0.55), [single]($S * 0.8)); $g.DrawRectangle($pen2, [single]($S * 2.0), [single]($S * 2.0), [single]($W - $S * 4.0), [single]($W - $S * 4.0)); $pen2.Dispose()
  foreach ($c in @(@(1.5,1.5), @(22.5,1.5), @(1.5,22.5), @(22.5,22.5))) {
    $b = [System.Drawing.SolidBrush]::new((Mix $hue (C 255 255 255) 0.5)); $g.FillRectangle($b, (P ($c[0] - 0.6)), (P ($c[1] - 0.6)), (P 1.2), (P 1.2)); $b.Dispose()
  }
}

$line = C 12 6 10

$logos = @(
  @{ n = 28; hue = (C 240 170 40); draw = {   # Royal Sun: long rays, short rays, a red gem
      param($g)
      Ring-Petals $g 8 22.5 2 9.8 1.9 0.55 (C 150 70 10) (C 255 215 90) $line
      Ring-Petals $g 8 0 2 10.6 1.9 0.5 (C 190 100 15) (C 255 235 140) $line
      Orb $g 12 12 5.2 (C 130 60 10) (C 255 205 80) $line
      Ring $g 12 12 3.4 (C 255 240 170) 0.5
      Orb $g 12 12 2.2 (C 150 10 30) (C 255 90 100) $line } },
  @{ n = 29; hue = (C 120 170 255); draw = {  # Polaris: a four-point compass star over eight
      param($g)
      Ring-Petals $g 4 45 1 8.2 1.7 0.4 (C 40 70 160) (C 190 215 255) $line
      Ring-Petals $g 4 0 1 10.8 2.3 0.35 (C 50 90 200) (C 235 245 255) $line
      Ring $g 12 12 4.6 (C 150 190 255) 0.6
      Orb $g 12 12 3.0 (C 30 60 150) (C 200 225 255) $line } },
  @{ n = 30; hue = (C 60 215 235); draw = {   # Frost: six long thin spikes with short barbs
      param($g)
      Ring-Petals $g 6 0 1.5 10.6 1.5 0.5 (C 20 110 170) (C 190 250 255) $line
      Ring-Petals $g 6 30 2 6.2 1.4 0.55 (C 30 140 190) (C 220 255 255) $line
      Ring $g 12 12 4.2 (C 140 235 250) 0.6
      Diamond $g 12 12 3.0 3.0 (C 20 120 190) (C 230 255 255) $line } },
  @{ n = 31; hue = (C 200 140 255); draw = {  # Wings: three feathers a side, bilateral, a gem between
      param($g)
      foreach ($side in @(-1, 1)) {
        $a = @(@(62, 1.5, 10.6, 1.7), @(84, 3.0, 9.6, 1.6), @(106, 4.5, 8.2, 1.5), @(128, 5.5, 6.6, 1.3))
        foreach ($f in $a) {
          $st = $g.Save(); $g.TranslateTransform((P 12), (P 13)); $g.RotateTransform([single]($side * ($f[0] - 90 + 90 - 90)))
          $g.Restore($st)
        }
      }
      $st = $g.Save(); $g.TranslateTransform((P 12), (P 13.5))
      foreach ($side in @(-1, 1)) {
        foreach ($f in @(@(48, 11.2, 2.0), @(72, 10.2, 1.9), @(96, 8.8, 1.8), @(120, 7.0, 1.6))) {
          Petal $g ($side * $f[0]) 1.2 $f[1] $f[2] 0.5 (C 95 50 175) (C 235 215 255) $line
        }
      }
      $g.Restore($st)
      Diamond $g 12 12.5 2.6 3.6 (C 150 20 70) (C 255 130 170) $line } },
  @{ n = 32; hue = (C 235 70 40); draw = {    # Fire bloom: five red petals round a golden core
      param($g)
      Ring-Petals $g 5 36 1.5 9.0 2.4 0.5 (C 140 20 10) (C 255 130 40) $line
      Ring-Petals $g 5 0 1.5 10.6 2.2 0.5 (C 180 30 15) (C 255 200 70) $line
      Orb $g 12 12 3.6 (C 190 80 10) (C 255 240 140) $line
      Orb $g 12 12 1.5 (C 255 250 220) (C 255 255 255) $line } },
  @{ n = 33; hue = (C 110 160 240); draw = {  # Blade wheel: four broad curved blades round a steel hub
      param($g)
      $st = $g.Save(); $g.TranslateTransform((P 12), (P 12))
      for ($i = 0; $i -lt 4; $i++) {
        $g.RotateTransform([single](90 * $i))
        $p = [System.Drawing.Drawing2D.GraphicsPath]::new()
        $p.AddBezier((P 1), (P -2.5), (P 10.5), (P -2.5), (P 12), (P -9), (P 5.5), (P -11))
        $p.AddBezier((P 5.5), (P -11), (P 9), (P -7), (P 4), (P -6), (P 1), (P -2.5))
        FillShape $g $p (C 40 80 185) (C 235 245 255) $line 0.9
        $p.Dispose()
        $g.RotateTransform([single](-90 * $i))
      }
      $g.Restore($st)
      Ring $g 12 12 4.4 (C 245 190 50) 0.8
      Orb $g 12 12 3.2 (C 30 60 150) (C 200 225 255) $line } },
  @{ n = 34; hue = (C 175 100 255); draw = {  # Storm: four broad lightning bolts round a violet core
      param($g)
      $st = $g.Save(); $g.TranslateTransform((P 12), (P 12)); $g.ScaleTransform(1.25, 1.25)
      for ($i = 0; $i -lt 4; $i++) {
        $g.RotateTransform([single](90 * $i))
        $p = [System.Drawing.Drawing2D.GraphicsPath]::new()
        $p.AddPolygon([System.Drawing.PointF[]]@([System.Drawing.PointF]::new((P -0.5), (P -2.5)), [System.Drawing.PointF]::new((P 3.6), (P -5)), [System.Drawing.PointF]::new((P 1.8), (P -6.2)),
          [System.Drawing.PointF]::new((P 4.4), (P -9.6)), [System.Drawing.PointF]::new((P -2.4), (P -6.6)), [System.Drawing.PointF]::new((P -0.4), (P -5.4)), [System.Drawing.PointF]::new((P -3.2), (P -3.8))))
        FillShape $g $p (C 235 140 15) (C 255 250 190) $line 0.8
        $p.Dispose()
        $g.RotateTransform([single](-90 * $i))
      }
      $g.Restore($st)
      Ring $g 12 12 3.4 (C 215 160 255) 0.7
      Orb $g 12 12 2.6 (C 90 30 170) (C 230 190 255) $line } },
  @{ n = 35; hue = (C 140 180 255); draw = {  # Moons: four fat crescents round a pearl
      param($g)
      $st = $g.Save(); $g.TranslateTransform((P 12), (P 12))
      for ($i = 0; $i -lt 4; $i++) {
        $g.RotateTransform([single](90 * $i))
        $p = [System.Drawing.Drawing2D.GraphicsPath]::new()
        $p.AddBezier((P -6), (P -3.5), (P -6.5), (P -12.5), (P 6.5), (P -12.5), (P 6), (P -3.5))
        $p.AddBezier((P 6), (P -3.5), (P 3.5), (P -8.4), (P -3.5), (P -8.4), (P -6), (P -3.5))
        FillShape $g $p (C 60 95 200) (C 245 250 255) $line 0.9
        $p.Dispose()
        $g.RotateTransform([single](-90 * $i))
      }
      $g.Restore($st)
      Ring-Petals $g 4 45 2.2 4.4 0.9 0.5 (C 90 120 220) (C 220 235 255) $line
      Orb $g 12 12 2.7 (C 120 140 210) (C 255 255 255) $line } },
  @{ n = 36; hue = (C 255 110 185); draw = {  # Lotus: two rings of pink petals round a golden heart
      param($g)
      Ring-Petals $g 8 22.5 1.5 9.4 2.5 0.5 (C 150 30 95) (C 255 165 215) $line
      Ring-Petals $g 8 0 1.5 7.2 2.0 0.5 (C 190 50 125) (C 255 215 240) $line
      Orb $g 12 12 3.4 (C 200 120 20) (C 255 235 120) $line
      Orb $g 12 12 1.3 (C 255 250 210) (C 255 255 255) $line } },
  @{ n = 37; hue = (C 50 215 150); draw = {   # Laurel: twelve leaves round an emerald
      param($g)
      Ring-Petals $g 12 15 5.2 5.4 1.5 0.5 (C 15 110 70) (C 140 245 190) $line
      Ring-Petals $g 6 0 1.0 4.6 1.2 0.5 (C 20 130 90) (C 200 255 225) $line
      Diamond $g 12 12 3.4 3.4 (C 10 120 80) (C 210 255 230) $line
      Orb $g 12 12 1.2 (C 255 240 150) (C 255 255 255) $line } }
)

$sheetBmp = [System.Drawing.Bitmap]::new(10 * 104 + 8, 112)
$sg = [System.Drawing.Graphics]::FromImage($sheetBmp)
$sg.Clear([System.Drawing.Color]::FromArgb(90, 90, 90))
$sg.InterpolationMode = 'NearestNeighbor'; $sg.PixelOffsetMode = 'Half'
$i = 0
foreach ($l in $logos) {
  $big = [System.Drawing.Bitmap]::new($W, $W)
  $g = [System.Drawing.Graphics]::FromImage($big)
  $g.SmoothingMode = 'AntiAlias'; $g.PixelOffsetMode = 'Half'
  Tile $g $l.hue
  & $l.draw $g
  Frame $g $l.hue
  $g.Dispose()
  $bmp = [System.Drawing.Bitmap]::new(24, 24)
  $g2 = [System.Drawing.Graphics]::FromImage($bmp)
  $g2.InterpolationMode = 'HighQualityBicubic'; $g2.PixelOffsetMode = 'Half'; $g2.SmoothingMode = 'HighQuality'
  $g2.DrawImage($big, 0, 0, 24, 24)
  $g2.Dispose(); $big.Dispose()
  # pixel-art tones: every channel in 7 steps, a little more contrast, as the originals' banded colours
  for ($y = 0; $y -lt 24; $y++) { for ($x = 0; $x -lt 24; $x++) {
    $c = $bmp.GetPixel($x, $y)
    $q = { param($v) $w = [math]::Min(255, [math]::Max(0, ($v - 128) * 1.12 + 128)); [int]([math]::Round($w / 42.5) * 42.5) }
    $bmp.SetPixel($x, $y, [System.Drawing.Color]::FromArgb(255, [math]::Min(255, (& $q $c.R)), [math]::Min(255, (& $q $c.G)), [math]::Min(255, (& $q $c.B))))
  } }
  $bmp.Save((Join-Path $OutDir ("logo{0}.png" -f $l.n)), [System.Drawing.Imaging.ImageFormat]::Png)
  $sg.DrawImage($bmp, [int](8 + $i * 104), 8, 96, 96)
  $bmp.Dispose(); $i++
}
$sheetBmp.Save($Sheet, [System.Drawing.Imaging.ImageFormat]::Png)
$sg.Dispose(); $sheetBmp.Dispose()
"done $i"
