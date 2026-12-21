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

function PolyShape($g, [double[]]$a, $dark, $light, $line, $lw) {
  $pts = @(); for ($i = 0; $i -lt $a.Count; $i += 2) { $pts += [System.Drawing.PointF]::new((P $a[$i]), (P $a[$i + 1])) }
  $p = [System.Drawing.Drawing2D.GraphicsPath]::new(); $p.AddPolygon([System.Drawing.PointF[]]$pts)
  FillShape $g $p $dark $light $line $lw; $p.Dispose()
}
function Flat($g, [double[]]$a, $col) {
  $pts = @(); for ($i = 0; $i -lt $a.Count; $i += 2) { $pts += [System.Drawing.PointF]::new((P $a[$i]), (P $a[$i + 1])) }
  $b = [System.Drawing.SolidBrush]::new($col); $g.FillPolygon($b, [System.Drawing.PointF[]]$pts); $b.Dispose()
}
function Stroke($g, $col, $w, [double[]]$a) {
  $pts = @(); for ($i = 0; $i -lt $a.Count; $i += 2) { $pts += [System.Drawing.PointF]::new((P $a[$i]), (P $a[$i + 1])) }
  $pen = [System.Drawing.Pen]::new($col, [single]($S * $w)); $pen.LineJoin = 'Round'; $pen.StartCap = 'Round'; $pen.EndCap = 'Round'
  $g.DrawLines($pen, [System.Drawing.PointF[]]$pts); $pen.Dispose()
}
function RingStroke($g, $cx, $cy, $rx, $ry, $dark, $light, $w) {
  $pd = [System.Drawing.Pen]::new($dark, [single]($S * ($w + 0.9))); $g.DrawEllipse($pd, (P ($cx - $rx)), (P ($cy - $ry)), (P (2 * $rx)), (P (2 * $ry))); $pd.Dispose()
  $pl = [System.Drawing.Pen]::new($light, [single]($S * $w)); $g.DrawEllipse($pl, (P ($cx - $rx)), (P ($cy - $ry)), (P (2 * $rx)), (P (2 * $ry))); $pl.Dispose()
}
$dk = C 14 8 12

$logos = @(
  @{ n = 28; hue = (C 240 170 40); draw = {   # Gold lattice: nested squares and diamonds, an orb at each point
      param($g)
      PolyShape $g @(12,1.8, 22.2,12, 12,22.2, 1.8,12) (C 150 75 10) (C 255 215 90) $line 0.9
      PolyShape $g @(5.2,5.2, 18.8,5.2, 18.8,18.8, 5.2,18.8) (C 200 120 20) (C 255 236 140) $line 0.9
      Flat $g @(12,6.2, 17.8,12, 12,17.8, 6.2,12) $dk
      PolyShape $g @(12,7.4, 16.6,12, 12,16.6, 7.4,12) (C 170 85 10) (C 255 220 100) $line 0.8
      Flat $g @(9,9, 15,9, 15,15, 9,15) (C 60 25 5)
      foreach ($o in @(@(12,3.4), @(20.6,12), @(12,20.6), @(3.4,12))) { Orb $g $o[0] $o[1] 1.5 (C 150 10 30) (C 255 110 120) $line }
      Orb $g 12 12 2.6 (C 150 10 30) (C 255 110 120) $line } },
  @{ n = 29; hue = (C 110 160 255); draw = {  # Orbit: three tilted rings round a bright core
      param($g)
      foreach ($a in @(0, 60, 120)) {
        $st = $g.Save(); $g.TranslateTransform((P 12), (P 12)); $g.RotateTransform([single]$a)
        RingStroke $g 0 0 10.2 4.4 (C 20 40 130) (C 150 195 255) 1.25
        $g.Restore($st)
      }
      Orb $g 12 12 4.2 (C 40 70 175) (C 215 235 255) $line
      Ring $g 12 12 5.6 (C 245 200 70) 0.5
      foreach ($o in @(@(12,1.6), @(12,22.4))) { Orb $g $o[0] $o[1] 1.2 (C 230 170 40) (C 255 240 160) $line } } },
  @{ n = 30; hue = (C 60 215 235); draw = {   # Triad: three triangles round a dark centre
      param($g)
      PolyShape $g @(12,2, 7,11.2, 17,11.2) (C 30 140 205) (C 210 253 255) $line 0.9
      PolyShape $g @(6.2,12.2, 1.2,21.6, 11.2,21.6) (C 30 130 195) (C 190 250 255) $line 0.9
      PolyShape $g @(17.8,12.2, 12.8,21.6, 22.8,21.6) (C 30 130 195) (C 190 250 255) $line 0.9
      Flat $g @(12,6, 9.6,10.4, 14.4,10.4) (C 8 50 80)
      Flat $g @(6.2,16, 4.6,20, 8.2,20) (C 8 50 80)
      Flat $g @(17.8,16, 16.2,20, 19.8,20) (C 8 50 80)
      Diamond $g 12 16.4 2.6 2.6 (C 230 190 40) (C 255 250 190) $line } },
  @{ n = 31; hue = (C 195 135 255); draw = {  # Horns: two curved horns round a pillar, orbs on the tips
      param($g)
      foreach ($m in @(1, -1)) {
        $st = $g.Save()
        if ($m -eq -1) { $g.TranslateTransform((P 24), 0); $g.ScaleTransform(-1, 1) }
        $p = [System.Drawing.Drawing2D.GraphicsPath]::new()
        $p.AddBezier((P 13.5), (P 21), (P 22), (P 19), (P 23), (P 9), (P 18.5), (P 2.8))
        $p.AddBezier((P 18.5), (P 2.8), (P 17.8), (P 10.5), (P 16), (P 15), (P 13.5), (P 21))
        FillShape $g $p (C 80 40 160) (C 235 215 255) $line 0.9; $p.Dispose()
        Orb $g 18.6 3.4 1.5 (C 230 170 40) (C 255 240 160) $line
        $g.Restore($st)
      }
      PolyShape $g @(12,3, 15,10.5, 12,21.5, 9,10.5) (C 110 50 190) (C 245 230 255) $line 0.9
      Flat $g @(12,6.5, 13.3,10.5, 12,16.5, 10.7,10.5) (C 50 20 110)
      Orb $g 12 10.6 1.6 (C 150 20 70) (C 255 130 170) $line } },
  @{ n = 32; hue = (C 235 60 50); draw = {    # Vortex: five bold arms swirling round a dark eye
      param($g)
      $st = $g.Save(); $g.TranslateTransform((P 12), (P 12))
      for ($i = 0; $i -lt 5; $i++) {
        $g.RotateTransform([single](72 * $i))
        $p = [System.Drawing.Drawing2D.GraphicsPath]::new()
        $p.AddBezier((P 0.5), (P -2.5), (P 10), (P -2), (P 12.5), (P -9), (P 5.5), (P -11))
        $p.AddBezier((P 5.5), (P -11), (P 9.5), (P -6.5), (P 4.5), (P -6), (P 0.5), (P -2.5))
        FillShape $g $p (C 200 35 30) (C 255 185 150) $line 0.9; $p.Dispose()
        $g.RotateTransform([single](-72 * $i))
      }
      $g.Restore($st)
      Orb $g 12 12 3.4 (C 10 4 8) (C 70 10 20) $line
      Ring $g 12 12 3.4 (C 255 215 90) 0.6 } },
  @{ n = 33; hue = (C 205 215 235); draw = {  # Bulwark: a shield of chevrons
      param($g)
      PolyShape $g @(3.5,2.6, 20.5,2.6, 20.5,13.4, 12,22.4, 3.5,13.4) (C 90 105 150) (C 245 250 255) $line 0.9
      Flat $g @(5.6,4.6, 18.4,4.6, 18.4,12.6, 12,19.6, 5.6,12.6) (C 14 22 60)
      Stroke $g $line 2.1 @(6.6,8.4, 12,13, 17.4,8.4)
      Stroke $g (C 245 195 55) 1.3 @(6.6,8.4, 12,13, 17.4,8.4)
      Stroke $g $line 2.1 @(6.6,12, 12,16.6, 17.4,12)
      Stroke $g (C 215 225 250) 1.3 @(6.6,12, 12,16.6, 17.4,12)
      Orb $g 12 6.8 1.7 (C 150 10 30) (C 255 110 120) $line } },
  @{ n = 34; hue = (C 255 150 40); draw = {   # Knot: four linked rings round a diamond
      param($g)
      foreach ($o in @(@(12,7.2), @(16.8,12), @(12,16.8), @(7.2,12))) { RingStroke $g $o[0] $o[1] 5.4 5.4 (C 120 50 8) (C 255 190 80) 1.2 }
      PolyShape $g @(12,6.6, 17.4,12, 12,17.4, 6.6,12) (C 150 60 10) (C 255 220 110) $line 0.9
      Orb $g 12 12 2.6 (C 150 10 30) (C 255 110 120) $line } },
  @{ n = 35; hue = (C 70 215 130); draw = {   # Octagram: an eight-point star, cut and set with a stone
      param($g)
      $pts = @()
      for ($i = 0; $i -lt 16; $i++) { $r = if ($i % 2 -eq 0) { 11.3 } else { 5.8 }; $t = -[math]::PI / 2 + $i * [math]::PI / 8; $pts += (12 + $r * [math]::Cos($t)); $pts += (12 + $r * [math]::Sin($t)) }
      PolyShape $g $pts (C 25 150 80) (C 190 255 215) $line 0.9
      $in = @()
      for ($i = 0; $i -lt 16; $i++) { $r = if ($i % 2 -eq 0) { 6.4 } else { 3.4 }; $t = -[math]::PI / 2 + $i * [math]::PI / 8; $in += (12 + $r * [math]::Cos($t)); $in += (12 + $r * [math]::Sin($t)) }
      Flat $g $in (C 6 40 25)
      Ring $g 12 12 4.6 (C 150 245 190) 0.5
      Orb $g 12 12 2.8 (C 20 120 70) (C 230 255 240) $line } },
  @{ n = 36; hue = (C 255 100 180); draw = {  # Hourglass: two triangles tip to tip, orbs in the corners
      param($g)
      PolyShape $g @(2.2,2.8, 21.8,2.8, 12,12) (C 200 50 130) (C 255 195 232) $line 0.9
      PolyShape $g @(2.2,21.2, 21.8,21.2, 12,12) (C 200 50 130) (C 255 195 232) $line 0.9
      Flat $g @(6,4.8, 18,4.8, 12,10.4) (C 90 15 65)
      Flat $g @(6,19.2, 18,19.2, 12,13.6) (C 90 15 65)
      foreach ($o in @(@(3.4,3.8), @(20.6,3.8), @(3.4,20.2), @(20.6,20.2))) { Orb $g $o[0] $o[1] 1.3 (C 220 160 30) (C 255 240 150) $line }
      Orb $g 12 12 2.8 (C 220 160 30) (C 255 245 170) $line } },
  @{ n = 37; hue = (C 50 215 190); draw = {   # Gem: a cut stone seen from above, eight facets
      param($g)
      for ($i = 0; $i -lt 8; $i++) {
        $t1 = -[math]::PI / 2 - [math]::PI / 8 + $i * [math]::PI / 4; $t2 = $t1 + [math]::PI / 4
        $a = @(12, 12, (12 + 10.8 * [math]::Cos($t1)), (12 + 10.8 * [math]::Sin($t1)), (12 + 10.8 * [math]::Cos($t2)), (12 + 10.8 * [math]::Sin($t2)))
        if ($i % 2 -eq 0) { PolyShape $g $a (C 15 120 120) (C 200 255 245) $line 0.8 } else { PolyShape $g $a (C 10 80 95) (C 100 225 220) $line 0.8 }
      }
      $o = @(); for ($i = 0; $i -lt 8; $i++) { $t = -[math]::PI / 2 - [math]::PI / 8 + $i * [math]::PI / 4; $o += (12 + 4.4 * [math]::Cos($t)); $o += (12 + 4.4 * [math]::Sin($t)) }
      PolyShape $g $o (C 20 140 140) (C 235 255 250) $line 0.8
      Orb $g 12 12 1.6 (C 255 230 120) (C 255 255 255) $line } }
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
  # the frame, solid as the originals': a 1 px line on the edge, a 1 px line two in (dimmer), a bright dot in each corner
  $hue = $l.hue; $dim = (Mix (C 0 0 0) $hue 0.55); $hi = (Mix $hue (C 255 255 255) 0.55)
  for ($k = 0; $k -lt 24; $k++) {
    $bmp.SetPixel($k, 0, $hue); $bmp.SetPixel($k, 23, $hue); $bmp.SetPixel(0, $k, $hue); $bmp.SetPixel(23, $k, $hue)
    if ($k -ge 2 -and $k -le 21) { $bmp.SetPixel($k, 2, $dim); $bmp.SetPixel($k, 21, $dim); $bmp.SetPixel(2, $k, $dim); $bmp.SetPixel(21, $k, $dim) }
    if ($k -eq 1 -or $k -eq 22) { $bmp.SetPixel($k, 1, (C 0 0 0)); $bmp.SetPixel($k, 22, (C 0 0 0)) }
  }
  foreach ($c in @(@(0,0), @(23,0), @(0,23), @(23,23))) { $bmp.SetPixel($c[0], $c[1], $hi) }
  $bmp.Save((Join-Path $OutDir ("logo{0}.png" -f $l.n)), [System.Drawing.Imaging.ImageFormat]::Png)
  $sg.DrawImage($bmp, [int](8 + $i * 104), 8, 96, 96)
  $bmp.Dispose(); $i++
}
$sheetBmp.Save($Sheet, [System.Drawing.Imaging.ImageFormat]::Png)
$sg.Dispose(); $sheetBmp.Dispose()
"done $i"
