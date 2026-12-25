param(
    [Parameter(Mandatory=$true,Position=0)][string] $Model,
    [switch] $CheckOnly
)
# Send a self-contained model as a new version, never replace a review file.
$ErrorActionPreference='Stop'
$homeDock=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$temp=Join-Path $homeDock 'Temp'
$inbox=Join-Path $homeDock 'Projects\Inbox'
$app=Join-Path $homeDock 'Application\MeshDock.exe'
$source=Get-Item -LiteralPath $Model
if ($source.PSIsContainer -or $source.Extension -notin @('.sculta','.glb')) {throw 'Choose a self-contained .sculta or .glb file.'}
if ($source.FullName -notmatch '^[A-Za-z]:\\' -or $source.Length -gt 96MB) {throw 'Use a local model of up to 96 MiB.'}
$env:TEMP=$temp
$env:TMP=$temp
[void][IO.Directory]::CreateDirectory($temp)
[void][IO.Directory]::CreateDirectory($inbox)
$stem=$source.BaseName+'-'+(Get-Date -Format 'yyyyMMdd-HHmmss-fff')+'-'+[guid]::NewGuid().ToString('N').Substring(0,6)
$staged=Join-Path $temp ($stem+'.glb')
if ($source.Extension -eq '.sculta') {
    $tool=Join-Path $env:USERPROFILE 'AppData\Local\sculta\bin\sculta.exe'
    if (!(Test-Path -LiteralPath $tool -PathType Leaf)) {throw 'Sculta CLI was not found.'}
    Push-Location -LiteralPath $temp
    try {
        & $tool eval --strict --no-fs --scene --out $staged $source.FullName
        if ($LASTEXITCODE) { throw 'Sculta could not prepare the local scene.' }
    } finally { Pop-Location }
} else { Copy-Item -LiteralPath $source.FullName -Destination $staged }
$inputFile=[IO.File]::OpenRead($staged)
try {
    $reader=[IO.BinaryReader]::new($inputFile)
    if ($reader.ReadUInt32() -ne 0x46546c67 -or $reader.ReadUInt32() -ne 2 -or $reader.ReadUInt32() -ne $inputFile.Length -or $inputFile.Length -gt 96MB) {
        throw 'Invalid or oversized GLB.'
    }
} finally { $inputFile.Dispose() }
if ($CheckOnly) { Write-Output $staged; return }
$delivered=Join-Path $inbox ($stem+'.glb')
[IO.File]::Move($staged,$delivered)
Write-Output $delivered
$windows=Get-Process -Name 'MeshDock' -ErrorAction SilentlyContinue | Where-Object {$_.Path -eq $app -and $_.MainWindowHandle -ne 0}
if (!$windows) {Start-Process -FilePath $app -ArgumentList ('"'+$delivered+'"') -WorkingDirectory (Split-Path $app)}
Write-Output 'Review this version in MeshDock. Stop here for model approval.'
