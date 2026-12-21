param([string]$OutDir, [string]$Sheet)
Add-Type -AssemblyName System.Drawing
$null = New-Item -ItemType Directory -Force $OutDir

function C($r, $g, $b) { [System.Drawing.Color]::FromArgb(255, $r, $g, $b) }
function Pts($arr) { $l = @(); for ($i = 0; $i -lt $arr.Count; $i += 2) { $l += [System.Drawing.PointF]::new([single]$arr[$i], [single]$arr[$i + 1]) }; return ,$l }
function Poly($g, $col, $arr) { $b = [System.Drawing.SolidBrush]::new($col); $g.FillPolygon($b, [System.Drawing.PointF[]](Pts $arr)); $b.Dispose() }
function Mir($arr) { $o = @(); for ($i = 0; $i -lt $arr.Count; $i += 2) { $o += (24 - $arr[$i]); $o += $arr[$i + 1] }; return ,$o }
function Sym($g, $col, $arr) { Poly $g $col $arr; Poly $g $col (Mir $arr) }
function Rect($g, $col, $x, $y, $w, $h) { $b = [System.Drawing.SolidBrush]::new($col); $g.FillRectangle($b, [single]$x, [single]$y, [single]$w, [single]$h); $b.Dispose() }
function Ell($g, $col, $x, $y, $w, $h) { $b = [System.Drawing.SolidBrush]::new($col); $g.FillEllipse($b, [single]$x, [single]$y, [single]$w, [single]$h); $b.Dispose() }
function Line($g, $col, $w, $x1, $y1, $x2, $y2) { $p = [System.Drawing.Pen]::new($col, [single]$w); $g.DrawLine($p, [single]$x1, [single]$y1, [single]$x2, [single]$y2); $p.Dispose() }
function Star($g, $col, $cx, $cy, $ro, $ri, $n) {
  $a = @()
  for ($i = 0; $i -lt $n * 2; $i++) {
    $r = if ($i % 2 -eq 0) { $ro } else { $ri }
    $t = -[math]::PI / 2 + $i * [math]::PI / $n
    $a += ($cx + $r * [math]::Cos($t)); $a += ($cy + $r * [math]::Sin($t))
  }
  Poly $g $col $a
}

$logos = @(
  @{ n = 28; frame = (C 240 190 40); draw = {
      param($g)
      Poly $g (C 245 190 40) @(5,16, 4,7, 8,11, 12,4, 16,11, 20,7, 19,16)
      Poly $g (C 255 236 130) @(7,15, 7,11, 9,13, 12,8, 15,13, 17,11, 17,15)
      Rect $g (C 200 135 20) 5 16 14 3
      Rect $g (C 230 40 50) 11 17 2 1
      Rect $g (C 80 180 255) 7 17 1 1
      Rect $g (C 80 180 255) 16 17 1 1
      Rect $g (C 255 80 90) 3 6 2 2
      Rect $g (C 255 80 90) 19 6 2 2
      Rect $g (C 255 80 90) 11 3 2 2 } },
  @{ n = 29; frame = (C 255 160 40); draw = {
      param($g)
      Star $g (C 255 170 30) 12 12.5 9.5 4.2 5
      Star $g (C 255 232 110) 12 12.5 6.2 2.8 5
      Ell $g (C 230 60 40) 10.5 11 3 3 } },
  @{ n = 30; frame = (C 60 200 255); draw = {
      param($g)
      Poly $g (C 80 200 255) @(6,9, 9,5, 15,5, 18,9, 12,20)
      Poly $g (C 150 230 255) @(6,9, 9,5, 12,9)
      Poly $g (C 230 252 255) @(9,5, 15,5, 12,9)
      Poly $g (C 120 215 250) @(12,9, 15,5, 18,9)
      Poly $g (C 40 140 225) @(6,9, 12,9, 12,20)
      Poly $g (C 25 100 195) @(12,9, 18,9, 12,20)
      Rect $g (C 255 255 255) 17 3 1 3
      Rect $g (C 255 255 255) 16 4 3 1 } },
  @{ n = 31; frame = (C 205 215 235); draw = {
      param($g)
      Poly $g (C 235 240 255) @(11,11, 2,3, 6,10)
      Poly $g (C 205 220 250) @(11,13, 1,9, 5,14)
      Poly $g (C 175 195 240) @(11,15, 3,15, 8,20)
      Poly $g (C 235 240 255) (Mir @(11,11, 2,3, 6,10))
      Poly $g (C 205 220 250) (Mir @(11,13, 1,9, 5,14))
      Poly $g (C 175 195 240) (Mir @(11,15, 3,15, 8,20))
      Poly $g (C 255 205 50) @(12,8, 15,12, 12,16, 9,12)
      Poly $g (C 255 245 170) @(12,9.5, 13.5,12, 12,14.5, 10.5,12) } },
  @{ n = 32; frame = (C 235 60 40); draw = {
      param($g)
      Poly $g (C 235 55 30) @(12,3, 16,8, 18,13, 17,18, 12,21, 7,18, 6,13, 8,9, 9,12, 10,7)
      Poly $g (C 255 150 30) @(12,9, 15,14, 14,18, 12,19, 10,18, 9,14)
      Poly $g (C 255 235 100) @(12,13, 13.5,16, 12,18, 10.5,16) } },
  @{ n = 33; frame = (C 100 150 235); draw = {
      param($g)
      Line $g (C 215 225 245) 2.6 5 5 16 16
      Line $g (C 215 225 245) 2.6 19 5 8 16
      Line $g (C 255 255 255) 1 5 5 15 15
      Line $g (C 255 255 255) 1 19 5 9 15
      Line $g (C 245 190 40) 2 13.5 18.5 18.5 13.5
      Line $g (C 245 190 40) 2 10.5 18.5 5.5 13.5
      Line $g (C 150 90 40) 2.2 17 17 20 20
      Line $g (C 150 90 40) 2.2 7 17 4 20 } },
  @{ n = 34; frame = (C 175 95 255); draw = {
      param($g)
      Poly $g (C 255 215 40) @(14,3, 7,13, 11,13, 9,21, 17,10, 13,10)
      Poly $g (C 255 250 190) @(13.5,6, 9.5,12, 12.5,12, 11.5,17, 15,11.2, 12,11.2)
      Rect $g (C 190 130 255) 4 5 1 1
      Rect $g (C 190 130 255) 19 17 1 1
      Rect $g (C 190 130 255) 18 5 1 1
      Rect $g (C 190 130 255) 5 17 1 1 } },
  @{ n = 35; frame = (C 120 170 255); draw = {
      param($g)
      Ell $g (C 170 210 255) 3 3 17 17
      Ell $g (C 0 0 0) 8 1.5 16 16
      Star $g (C 255 230 90) 16.5 15 3.6 1.4 4
      Rect $g (C 255 255 255) 6 17 1 1
      Rect $g (C 255 255 255) 18 5 1 1 } },
  @{ n = 36; frame = (C 255 110 180); draw = {
      param($g)
      Poly $g (C 40 170 90) @(11,20, 4,17, 3,13, 9,16)
      Poly $g (C 40 170 90) (Mir @(11,20, 4,17, 3,13, 9,16))
      Poly $g (C 245 100 170) @(11,19, 3,11, 7,8, 11,14)
      Poly $g (C 245 100 170) (Mir @(11,19, 3,11, 7,8, 11,14))
      Poly $g (C 255 140 200) @(12,4, 16,11, 12,19, 8,11)
      Poly $g (C 255 215 235) @(12,7, 14,11, 12,15, 10,11)
      Rect $g (C 255 220 60) 11 10 2 2 } },
  @{ n = 37; frame = (C 40 220 200); draw = {
      param($g)
      Line $g (C 70 235 215) 2 12 7 12 21
      Rect $g (C 70 235 215) 7 12 10 2
      Line $g (C 70 235 215) 2 7.5 12 7.5 6
      Line $g (C 70 235 215) 2 16.5 12 16.5 6
      Poly $g (C 200 255 245) @(12,2, 15,7, 9,7)
      Poly $g (C 200 255 245) @(7.5,3, 10,7, 5,7)
      Poly $g (C 200 255 245) @(16.5,3, 19,7, 14,7)
      Rect $g (C 245 190 40) 10 18 4 2 } }
)

$sheetBmp = [System.Drawing.Bitmap]::new(10 * 104 + 8, 112)
$sg = [System.Drawing.Graphics]::FromImage($sheetBmp)
$sg.Clear([System.Drawing.Color]::FromArgb(90, 90, 90))
$sg.InterpolationMode = 'NearestNeighbor'; $sg.PixelOffsetMode = 'Half'
$i = 0
foreach ($l in $logos) {
  $bmp = [System.Drawing.Bitmap]::new(24, 24)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'None'; $g.PixelOffsetMode = 'Half'
  $g.Clear([System.Drawing.Color]::Black)
  & $l.draw $g
  # the frame: 1 px, drawn last
  $fb = [System.Drawing.SolidBrush]::new($l.frame)
  $g.FillRectangle($fb, 0, 0, 24, 1); $g.FillRectangle($fb, 0, 23, 24, 1); $g.FillRectangle($fb, 0, 0, 1, 24); $g.FillRectangle($fb, 23, 0, 1, 24)
  $fb.Dispose(); $g.Dispose()
  $bmp.Save((Join-Path $OutDir ("logo{0}.png" -f $l.n)), [System.Drawing.Imaging.ImageFormat]::Png)
  $sg.DrawImage($bmp, [int](8 + $i * 104), 8, 96, 96)
  $bmp.Dispose(); $i++
}
$sheetBmp.Save($Sheet, [System.Drawing.Imaging.ImageFormat]::Png)
$sg.Dispose(); $sheetBmp.Dispose()
"done $i"
