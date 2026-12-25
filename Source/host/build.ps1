param([switch]$FetchSDK, [switch]$Preview)
$binary=if ($Preview) {'MeshDock-0.3.1.exe'} else {'MeshDock.exe'}
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$app = Join-Path $root 'Application'
$cache = Join-Path $root 'Cache'
$env:TEMP = Join-Path $root 'Temp'
$env:TMP = $env:TEMP
foreach ($folder in @($cache,$app,$env:TEMP)) { [void][IO.Directory]::CreateDirectory($folder) }
$version = '1.0.2903.40'
$sdk = Join-Path $cache "WebView2-$version"
$zip = "$sdk.zip"
if (!(Test-Path -LiteralPath $zip)) {
    if (!$FetchSDK) { throw "SDK missing. Use .\build.ps1 -FetchSDK to download the pinned Microsoft WebView2 SDK from NuGet." }
    $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg"
    & curl.exe --fail --retry 1 --silent --show-error --location $url -o $zip
    if ($LASTEXITCODE) { throw 'SDK download failed' }
}
if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74') { throw 'Mismatched SDK digest' }
Expand-Archive -LiteralPath $zip -DestinationPath $sdk -Force
$sdkFiles = @('lib\net462\Microsoft.Web.WebView2.Core.dll','lib\net462\Microsoft.Web.WebView2.WinForms.dll','runtimes\win-x64\native\WebView2Loader.dll')
foreach ($lib in $sdkFiles) {
    $src = Join-Path $sdk $lib
    $dst = Join-Path $app ([IO.Path]::GetFileName($src))
    if (!(Test-Path -LiteralPath $dst) -or ((Get-FileHash $src).Hash -ne (Get-FileHash $dst).Hash)) {
        Copy-Item -LiteralPath $src -Destination $dst -Force
    }
}
foreach ($doc in 'LICENSE.txt','NOTICE.txt') { Copy-Item -LiteralPath (Join-Path $sdk $doc) -Destination (Join-Path $app "WebView2-$doc") -Force }
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$flags = @('/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001','/r:System.Web.Extensions.dll','/r:System.Windows.Forms.dll','/r:System.Drawing.dll',
    "/r:$app\Microsoft.Web.WebView2.Core.dll","/r:$app\Microsoft.Web.WebView2.WinForms.dll","/out:$app\$binary")
if (Test-Path -LiteralPath "$PSScriptRoot\mesh.ico") { $flags += "/win32icon:$PSScriptRoot\mesh.ico" }
& $csc @flags "$PSScriptRoot\Host.cs" "$PSScriptRoot\Models.cs"
if ($LASTEXITCODE) { throw "MeshDock compile failed ($LASTEXITCODE)" }
Get-Item -LiteralPath "$app\$binary" | Select-Object FullName,Length,LastWriteTime
