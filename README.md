# MeshDock

**在一个本地窗口里看清模型、标出问题、把修改意见交给下一轮。**

MeshDock 是面向游戏资产和 3D 打印的 Windows x64 桌面审阅工具。可以直接打开文件，也可以把新版本放进收件夹。日常查看、测量、批注和几何检查在本机完成，无需登录 AI 服务。界面为简体中文。

[下载 Windows 便携版](https://github.com/wenjiazhao068-netizen/MeshDock/releases/latest) · [协作工作流](Documents/WORKFLOW.md) · [Codex Skill](skills/meshdock-workflow/SKILL.md) · [源码构建与测试](Source/BUILD.md) · [项目来源](Documents/SOURCES.md)

![MeshDock 材质视图中的 DockKit 动画示例](Documents/workbench.webp)

## 第一次使用

1. 在 Releases 下载 **MeshDock-0.3.1-Windows-x64.zip**，将整个目录解压到有写入权限的位置。保留 Application、Examples、Documents 的相对位置。
2. 双击 `Application\MeshDock.exe`。系统需要 .NET Framework 4.8 和 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。程序未作商业代码签名。源代码 ZIP 需要自行构建。
3. 首次启动时可以查看自带的 DockKit 工具箱。拖动底部动画，切换白模和线框，按 **B** 框选一处并写下意见。在「批注」中点选记录可以回到问题视角。
4. 打开自己的模型，或复制一个完整的 GLB 到 `Projects\Inbox`。请保留可编辑的原工程和每一版的独立文件名。

## 可用功能

| 想检查什么 | 操作 |
| --- | --- |
| 轮廓、材质和网格 | 实体、白模、线框、顶点、材质、分件隔离、四视图与工程投影 |
| 局部问题 | 左键旋转、右键平移、滚轮缩放、F 聚焦、H 复位、G 切换网格 |
| 尺寸与批注 | M 测量，Shift 吸附到所选三角面的最近顶点，N 点选，B 框选，Esc 取消 |
| 游戏资产 | 检查部件层级、顶点与面数、材质、首个可用动画片段的姿态。目标引擎中另行验收 |
| 3D 打印 | 按姿势和试算尺寸检查边界、自交、部件穿插、间隙、支撑方向、平台范围和短距分类 |
| 交接 | 导出 PNG、SVG 工程投影和审阅 JSON。原有 GLB 可另存，批注不会写入模型 |

**读取格式**　GLB、glTF、OBJ、FBX、STL、带面的 PLY、3MF。可另装 Sculta 打开能独立求值的 .sculta 文件。优先使用内嵌贴图的 GLB，glTF 外部文件放在同目录，OBJ 可配同名 MTL 基础色。复杂材质、外部依赖及动画兼容性取决于文件，.blend、STEP 等工程请用原软件导出预览副本。

**限制**　模型与外部资源合计上限 96 MiB，Sculta 源文件上限 2 MiB。打印精查限制为 18 万个三角面或 50 万个顶点，复杂模型还可能触发单项计算预算。无标色无法证明气密性、强度或可打印性。工程图仅供复核。请在切片器检查实际尺寸和走线。示例是供交互与检查使用的装配体，未作打印适配。

## 可选的 AI 协作

在 Codex 里说明用途、目标尺寸和必须保持的结构。先用 Sculta 或 Blender 做一版结构，进入 MeshDock 看过再决定是否改模或贴图。模型反馈通过审阅 JSON 交接。在线生成、付费和发布需单独授权，软件本身不调用 Tripo。详细步骤及一份可复用的提问示例见[协作工作流](Documents/WORKFLOW.md)。

本机文件包括 `Library/Reviews` 的批注、`Settings` 的最近路径、`Projects` 的模型和 `Temp`、`Cache` 的临时数据。分享前只选需要的文件，检查 JSON、文件名、模型内容与使用权限。请只打开你信任的模型和脚本。

## 版本与来源

0.3.1 是便携发布版。它使用标准 glTF 动画、自带可再生成的演示模型和不依赖私人项目的测试。可查阅[版本验证与边界](Documents/TESTS.md)及[第三方依赖与参考项目](Documents/SOURCES.md)。第三方组件保留各自许可。项目自身尚未指定开源许可证。
