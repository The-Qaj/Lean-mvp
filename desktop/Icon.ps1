# Rasterize the Lean mark for the native launchers.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$brush = [Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Point]::new(120,0),[Drawing.Point]::new(880,1024),[Drawing.Color]::FromArgb(137,94,252),[Drawing.Color]::FromArgb(63,35,169))
$pen = [Drawing.Pen]::new([Drawing.Color]::White,76)
$pen.StartCap = $pen.EndCap = [Drawing.Drawing2D.LineCap]::Round
foreach ($edge in @(1024,256)) {
    $bmp=[Drawing.Bitmap]::new($edge,$edge)
    $g=[Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode=[Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.ScaleTransform($edge/1024,$edge/1024)
    $g.FillRectangle($brush,0,0,1024,1024)
    $g.DrawArc($pen,193,193,638,638,-10,290)
    $g.DrawArc($pen,358,358,308,308,40,216)
    $g.DrawLine($pen,512,512,808,216)
    $g.Dispose()
    if ($edge -eq 1024) {
        $bmp.Save((Join-Path $PSScriptRoot '../mobile/icon.png'),[Drawing.Imaging.ImageFormat]::Png)
    } else {
        $ms=[IO.MemoryStream]::new()
        $bmp.Save($ms,[Drawing.Imaging.ImageFormat]::Png)
        $writer=[IO.BinaryWriter]::new([IO.File]::Create((Join-Path $PSScriptRoot 'Lean.ico')))
        $writer.Write([byte[]]@(0,0,1,0,1,0,0,0,0,0,1,0,32,0))
        $writer.Write([int]$ms.Length)
        $writer.Write([int]22)
        $writer.Write($ms.ToArray())
        $writer.Dispose()
        $ms.Dispose()
    }
    $bmp.Dispose()
}
$pen.Dispose()
$brush.Dispose()
