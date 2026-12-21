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
,
  @{ n = 38; hue = (C 235 40 50); draw = {   # Crimson Eye: a red iris, a dark pupil, three tomoe
      param($g)
      Orb $g 12 12 10 (C 130 5 15) (C 255 90 70) $line
      Ring $g 12 12 5.6 (C 20 0 5) 0.6
      for ($i = 0; $i -lt 3; $i++) {
        $st = $g.Save(); $g.TranslateTransform((P 12), (P 12)); $g.RotateTransform([single](120 * $i))
        $p = [System.Drawing.Drawing2D.GraphicsPath]::new()
        $p.AddBezier((P 1.6), (P -6.3), (P 3.6), (P -7.4), (P 6.6), (P -6), (P 6.2), (P -3))
        $p.AddBezier((P 6.2), (P -3), (P 5), (P -5), (P 3), (P -5), (P 1.2), (P -4.6))
        $b = [System.Drawing.SolidBrush]::new((C 14 0 6)); $g.FillPath($b, $p); $b.Dispose(); $p.Dispose()
        Orb $g 0 -5.6 1.9 (C 5 0 2) (C 45 0 12) (C 5 0 2)
        $g.Restore($st)
      }
      Orb $g 12 12 2.3 (C 4 0 2) (C 40 0 10) (C 4 0 2) } },
  @{ n = 39; hue = (C 120 205 70); draw = {  # Leaf Spiral: a swirl ending in a leaf
      param($g)
      $pts = @()
      for ($k = 0; $k -le 60; $k++) { $t = $k / 60.0 * 3.1 * [math]::PI; $r = 1.0 + 8.2 * ($k / 60.0); $pts += (12 + $r * [math]::Cos($t - 1.2)); $pts += (12 + $r * [math]::Sin($t - 1.2)) }
      Stroke $g $line 2.9 $pts
      Stroke $g (C 245 150 40) 1.9 $pts
      Stroke $g (C 255 215 120) 0.7 $pts
      $st = $g.Save(); $g.TranslateTransform((P $pts[120]), (P $pts[121])); $g.RotateTransform(35)
      Petal $g 0 0 6 1.7 0.55 (C 30 120 40) (C 190 255 140) $line
      $g.Restore($st)
      Orb $g 12 12 1.7 (C 200 90 10) (C 255 210 110) $line } },
  @{ n = 40; hue = (C 235 40 50); draw = {   # Red Clouds: a cloud outlined in white on black
      param($g)
      $cl = @(@(7.2,15.2,4.2), @(11.6,12,5.4), @(16.6,14.2,4.6), @(12,17.4,4.6), @(6,10,2.6), @(18.5,9.5,2.2))
      foreach ($c in $cl) { $pd = [System.Drawing.SolidBrush]::new((C 245 245 250)); $g.FillEllipse($pd, (P ($c[0] - $c[2] - 0.55)), (P ($c[1] - $c[2] - 0.55)), (P (2 * $c[2] + 1.1)), (P (2 * $c[2] + 1.1))); $pd.Dispose() }
      foreach ($c in $cl) { $p = [System.Drawing.Drawing2D.GraphicsPath]::new(); $p.AddEllipse((P ($c[0] - $c[2])), (P ($c[1] - $c[2])), (P (2 * $c[2])), (P (2 * $c[2])))
        $br = [System.Drawing.Drawing2D.PathGradientBrush]::new($p); $br.CenterColor = (C 255 80 70); $br.SurroundColors = [System.Drawing.Color[]]@((C 190 15 30)); $g.FillPath($br, $p); $br.Dispose(); $p.Dispose() }
      Stroke $g (C 255 235 235) 0.7 @(8.5,16, 11,14.2, 13.5,16.2)
      Stroke $g (C 255 235 235) 0.7 @(14,10.4, 16.8,12.2) } },
  @{ n = 41; hue = (C 255 150 30); draw = {  # Dragon Orb: an amber sphere with four red stars
      param($g)
      Orb $g 12 12 10 (C 190 75 5) (C 255 225 110) $line
      foreach ($o in @(@(12,7.4), @(7.2,12), @(16.8,12), @(12,16.6))) {
        $a = @(); for ($i = 0; $i -lt 10; $i++) { $r = if ($i % 2 -eq 0) { 2.5 } else { 1.05 }; $t = -[math]::PI / 2 + $i * [math]::PI / 5; $a += ($o[0] + $r * [math]::Cos($t)); $a += ($o[1] + $r * [math]::Sin($t)) }
        PolyShape $g $a (C 160 15 20) (C 255 90 60) $line 0.5
      }
      Orb $g 7.6 7 1.8 (C 255 240 190) (C 255 255 255) (C 255 230 160) } },
  @{ n = 42; hue = (C 100 150 230); draw = {  # Wings of Freedom: a white wing and a blue wing crossed
      param($g)
      foreach ($w in @(@(1, (C 30 70 170), (C 140 185 250)), @(-1, (C 150 160 185), (C 255 255 255)))) {
        $st = $g.Save(); $g.TranslateTransform((P 12), (P 20)); if ($w[0] -eq -1) { $g.ScaleTransform(-1, 1) }
        foreach ($f in @(@(10, 17, 0.95), @(32, 16, 0.95), @(54, 14.5, 0.95), @(76, 12, 0.95))) { Petal $g $f[0] 0 $f[1] $f[2] 0.45 $w[1] $w[2] $line }
        $g.Restore($st)
      }
      Orb $g 12 20 2.0 (C 150 100 20) (C 255 225 120) $line } },
  @{ n = 43; hue = (C 235 100 40); draw = {  # Transmutation circle: rings, a hexagram, a heart
      param($g)
      RingStroke $g 12 12 10 10 $dk (C 255 190 80) 0.8
      RingStroke $g 12 12 8.2 8.2 $dk (C 245 130 40) 0.5
      Stroke $g $dk 1.9 @(12,3.4, 20.2,17.6, 3.8,17.6, 12,3.4)
      Stroke $g (C 255 215 110) 0.9 @(12,3.4, 20.2,17.6, 3.8,17.6, 12,3.4)
      Stroke $g $dk 1.9 @(12,20.6, 3.8,6.4, 20.2,6.4, 12,20.6)
      Stroke $g (C 255 215 110) 0.9 @(12,20.6, 3.8,6.4, 20.2,6.4, 12,20.6)
      RingStroke $g 12 12 3.4 3.4 $dk (C 255 160 60) 0.7
      Orb $g 12 12 1.7 (C 150 10 30) (C 255 110 100) $line } },
  @{ n = 44; hue = (C 245 205 80); draw = {  # Pirate Flag: a straw hat over a skull and crossed bones
      param($g)
      Stroke $g $line 3.2 @(3,16, 21,23)
      Stroke $g (C 250 240 210) 2.0 @(3,16, 21,23)
      Stroke $g $line 3.2 @(21,16, 3,23)
      Stroke $g (C 250 240 210) 2.0 @(21,16, 3,23)
      $q = [System.Drawing.Drawing2D.GraphicsPath]::new(); $q.AddEllipse((P 6.2), (P 8.6), (P 11.6), (P 9.6))
      FillShape $g $q (C 190 180 150) (C 255 255 240) $line 0.8; $q.Dispose()
      PolyShape $g @(8.8,16, 15.2,16, 14.6,20.2, 9.4,20.2) (C 200 190 160) (C 255 255 240) $line 0.8
      Orb $g 9.3 13.2 1.8 (C 5 3 5) (C 40 20 20) $line
      Orb $g 14.7 13.2 1.8 (C 5 3 5) (C 40 20 20) $line
      Flat $g @(12,14.6, 11.2,16, 12.8,16) (C 20 10 10)
      Stroke $g $line 0.6 @(10.6,17.6, 10.6,20); Stroke $g $line 0.6 @(12,17.6, 12,20.2); Stroke $g $line 0.6 @(13.4,17.6, 13.4,20)
      $h = [System.Drawing.Drawing2D.GraphicsPath]::new(); $h.AddBezier((P 7.4), (P 8), (P 7.8), (P 2), (P 16.2), (P 2), (P 16.6), (P 8)); $h.CloseFigure()
      FillShape $g $h (C 200 140 20) (C 255 235 120) $line 0.8; $h.Dispose()
      $e = [System.Drawing.Drawing2D.GraphicsPath]::new(); $e.AddEllipse((P 2.4), (P 6.6), (P 19.2), (P 4.2))
      FillShape $g $e (C 210 150 30) (C 255 240 140) $line 0.8; $e.Dispose()
      Flat $g @(7.6,6.8, 16.4,6.8, 16.5,5.4, 7.5,5.4) (C 200 25 30) } },
  @{ n = 45; hue = (C 175 90 255); draw = {  # Spider: a violet body marked in gold, eight legs
      param($g)
      foreach ($m in @(1, -1)) {
        $st = $g.Save(); if ($m -eq -1) { $g.TranslateTransform((P 24), 0); $g.ScaleTransform(-1, 1) }
        foreach ($leg in @(@(13,9.6, 18.4,4, 21.2,8.4), @(13.4,11.4, 20,8.6, 22,14), @(13.4,13.4, 20.4,13.6, 21.6,19), @(12.8,15.6, 17.8,18.6, 18,22.4))) {
          Stroke $g $line 2.1 $leg
          Stroke $g (C 235 190 70) 1.1 $leg
        }
        $g.Restore($st)
      }
      $a = [System.Drawing.Drawing2D.GraphicsPath]::new(); $a.AddEllipse((P 8.4), (P 9.4), (P 7.2), (P 11.4))
      FillShape $g $a (C 60 20 130) (C 190 130 255) $line 0.9; $a.Dispose()
      PolyShape $g @(12,12.4, 13.5,15, 12,17.6, 10.5,15) (C 190 120 10) (C 255 235 120) $line 0.6
      Orb $g 12 8.6 2.3 (C 60 20 130) (C 190 130 255) $line
      Orb $g 11.1 8.2 0.55 (C 255 80 80) (C 255 160 160) (C 255 80 80)
      Orb $g 12.9 8.2 0.55 (C 255 80 80) (C 255 160 160) (C 255 80 80) } },
  @{ n = 46; hue = (C 255 120 180); draw = {  # Comet: a star trailing a swirling tail
      param($g)
      $t = [System.Drawing.Drawing2D.GraphicsPath]::new()
      $t.AddBezier((P 15.5), (P 8.5), (P 14), (P 14), (P 8), (P 15.5), (P 2.5), (P 20.5))
      $t.AddBezier((P 2.5), (P 20.5), (P 8), (P 19.5), (P 14.5), (P 17), (P 18.5), (P 10.5))
      FillShape $g $t (C 150 30 110) (C 255 200 230) $line 0.9; $t.Dispose()
      $t2 = [System.Drawing.Drawing2D.GraphicsPath]::new()
      $t2.AddBezier((P 14.4), (P 9.6), (P 11.5), (P 13), (P 8), (P 14.5), (P 5.5), (P 17.5))
      $t2.AddBezier((P 5.5), (P 17.5), (P 9), (P 15.6), (P 13), (P 13.6), (P 16.4), (P 10.2))
      $b2 = [System.Drawing.SolidBrush]::new((C 255 235 245)); $g.FillPath($b2, $t2); $b2.Dispose(); $t2.Dispose()
      $a = @(); for ($i = 0; $i -lt 10; $i++) { $r = if ($i % 2 -eq 0) { 6.6 } else { 2.7 }; $th = -[math]::PI / 2 + $i * [math]::PI / 5; $a += (16 + $r * [math]::Cos($th)); $a += (8 + $r * [math]::Sin($th)) }
      PolyShape $g $a (C 220 150 20) (C 255 250 190) $line 0.9
      Orb $g 16 8 1.6 (C 255 230 140) (C 255 255 255) $line
      foreach ($o in @(@(4.5,6), @(20,18.5), @(3.5,12.5))) { Orb $g $o[0] $o[1] 0.9 (C 255 210 90) (C 255 255 230) $line } } },
  @{ n = 47; hue = (C 60 190 100); draw = {  # Checker Sun: a green checkered field with a flaming sun
      param($g)
      for ($i = 0; $i -lt 5; $i++) { for ($j = 0; $j -lt 5; $j++) {
        if ((($i + $j) % 2) -eq 0) { Flat $g @((2.5 + $i * 3.8), (2.5 + $j * 3.8), (2.5 + $i * 3.8 + 3.8), (2.5 + $j * 3.8), (2.5 + $i * 3.8 + 3.8), (2.5 + $j * 3.8 + 3.8), (2.5 + $i * 3.8), (2.5 + $j * 3.8 + 3.8)) (C 40 150 80) }
        else { Flat $g @((2.5 + $i * 3.8), (2.5 + $j * 3.8), (2.5 + $i * 3.8 + 3.8), (2.5 + $j * 3.8), (2.5 + $i * 3.8 + 3.8), (2.5 + $j * 3.8 + 3.8), (2.5 + $i * 3.8), (2.5 + $j * 3.8 + 3.8)) (C 8 24 14) } } }
      for ($i = 0; $i -lt 8; $i++) {
        $st = $g.Save(); $g.TranslateTransform((P 12), (P 12)); $g.RotateTransform([single](45 * $i))
        Petal $g 0 3.4 5.6 1.0 0.5 (C 200 50 10) (C 255 200 70) $line
        $g.Restore($st)
      }
      Orb $g 12 12 4.6 (C 210 70 10) (C 255 235 120) $line
      Ring $g 12 12 3 (C 255 250 200) 0.4 } }
)

$sheetBmp = [System.Drawing.Bitmap]::new(20 * 104 + 8, 112)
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
