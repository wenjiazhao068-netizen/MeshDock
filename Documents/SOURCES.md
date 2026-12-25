# 项目来源与依赖

MeshDock 是独立的本地桌面工作台。下列链接区分随包的运行组件、可选工具和设计参考。对外服务遵循各自的账号、区域和服务规则。

## 运行与构建

| 组件 | 版本及用途 | 许可与来源 |
| --- | --- | --- |
| [Three.js](https://github.com/mrdoob/three.js) | 0.180.0，场景、交互、导入。构建阶段为 3MF 加载逻辑补充模型单位传递 | MIT，见 [许可](../notices/Three-LICENSE.txt) |
| [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) | 0.9.2，加速近邻和射线检查 | MIT，见 [许可](../notices/three-mesh-bvh-LICENSE.txt) |
| [Manifold](https://github.com/elalish/manifold) | manifold-3d 4.0.0，实体相交与体积核对 | Apache-2.0，见 [许可](../notices/manifold-3d-LICENSE.txt) |
| [Microsoft WebView2](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2903.40) | SDK 1.0.2903.40，Windows 宿主桥接。系统另需 WebView2 Runtime | [许可](../notices/WebView2-LICENSE.txt) · [声明](../notices/WebView2-NOTICE.txt) |
| [esbuild](https://github.com/evanw/esbuild) | 0.25.11，打包前端和本地计算 Worker | 开发依赖，MIT |

为方便离线核对，Windows 包也保留了许可和声明。截图由随附的程序化示例生成。

## 工作流提及的工具与设计参考

- [Sculta 源码](https://github.com/wrong-nebula/sculta) 用于参数建模和可选的本机源文件转换。[Sculta Studio 中文站](https://sculta.org/zh/) 是模型多视图和打印检查的界面参考。网页和命令行能力分别核实。
- [Point Edit 3D](https://github.com/xpiqiu-gg/point-edit-3d) 是三维选择、问题定位和批注交接的设计参考。工作台内点选、框选、视角恢复和检查逻辑在本仓库实现。
- [Blender](https://www.blender.org/) 和 [Blender MCP](https://github.com/ahujasid/blender-mcp) 可用于工程编辑和本机协作。
- [Tripo 国内开发者平台](https://developers.tripo3d.com/) 与 [CLI 文档](https://developers.tripo3d.com/zh/docs/cli) 是可选的云端贴图路径。MeshDock 不代为提交任务。
- [PrusaSlicer](https://github.com/prusa3d/PrusaSlicer) 用于独立切片复核。[Open CASCADE](https://dev.opencascade.org/) 曾作为 CAD 交换的候选技术讨论，当前没有直接集成。

这些工具与站点未随包分发。链接用于追溯来源，不代表相关项目参与开发或为本项目背书。
