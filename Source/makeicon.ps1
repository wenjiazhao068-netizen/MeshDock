$ErrorActionPreference="Stop"
Add-Type -AssemblyName System.Drawing
$bitmap=[System.Drawing.Bitmap]::new(256,256)
$g=[Drawing.Graphics]::FromImage($bitmap)
$g.SmoothingMode="AntiAlias"
function Paint-MeshPolygon($hexcolor,$coords){
 $poly=for($i=0;$i -lt $coords.Count;$i+=2){[System.Drawing.Point]::new($coords[$i],$coords[$i+1])}
 $brush=[System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($hexcolor))
 $g.FillPolygon($brush,[System.Drawing.Point[]]$poly)
 $brush.Dispose()
}
Paint-MeshPolygon '#13232f' @(0,26,26,0,230,0,256,26,256,230,230,256,26,256,0,230)
Paint-MeshPolygon '#89F4DA' @(128,24,218,73,128,121,38,73)
Paint-MeshPolygon '#30B498' @(34,85,121,133,121,233,34,184)
Paint-MeshPolygon '#F1FFFB' @(135,133,222,85,222,133,176,158,176,187,222,162,222,184,135,233)
$png=[IO.MemoryStream]::new()
$bitmap.Save($png,[Drawing.Imaging.ImageFormat]::Png)
$icon=[IO.BinaryWriter]::new([IO.File]::Open([IO.Path]::Combine($PSScriptRoot,"host","mesh.ico"),'Create'))
$icon.Write([byte[]]@(0,0,1,0,1,0,0,0,0,0,1,0,32,0))
$icon.Write([int]$png.Length)
$icon.Write([int]22)
$icon.Write($png.ToArray())
$icon.Close()
$png.Dispose()
$g.Dispose()
$bitmap.Dispose()