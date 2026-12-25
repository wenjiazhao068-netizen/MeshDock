# 从源码构建 MeshDock 0.3.1

使用 Windows x64、.NET Framework 4.8、WebView2 Runtime、Node.js 24 和 Python 3.10 或更高版本。使用本机可写的路径，先关闭**该副本**正在运行的程序。运行以下命令时从仓库根目录进入 Source。

~~~powershell
Set-Location Source
npm ci
npm test
npm run build
.\host\build.ps1 -FetchSDK
python tests\fixtures.py
$start = Get-Date
Start-Process -FilePath ..\Application\MeshDock.exe -WorkingDirectory (Resolve-Path ..\Application).Path -ArgumentList '--qa' -WindowStyle Hidden -Wait
if ((Get-Item ..\Temp\qa.json).LastWriteTime -lt $start) { throw 'No fresh QA result' }
python tests\verify.py
~~~

首次安装 npm 依赖与获取 WebView2 SDK 需要网络。构建脚本从 NuGet 获取固定版本、校验 SHA-256 后解包。Cache 中已有对应 SDK 包时可省略 -FetchSDK。执行脚本须遵守本机策略。Python 只用于生成示例或验证桌面测试。日常运行无需 Node.js 或 Python。

`python tests/demo.py` 使用标准库重新生成 Examples/DockKit.glb。它带有独立部件与标准 glTF 动画。桌面自测使用 Temp 内的测试收件夹、批注和导出目录，验证脚本会读取本轮报告。请勿把这些缓存或本机项目提交到仓库。

可选命令行参数为模型路径、`--print-review` 和 `--print-up=X`、`--print-up=Y`、`--print-up=Z` 中的一个。它们用于当前文件的打印试算。Sculta 入口按当前用户的 %LOCALAPPDATA% 下 sculta\bin\sculta.exe 查找命令行工具。

[工作流](../Documents/WORKFLOW.md) · [依赖声明](../Documents/SOURCES.md)
