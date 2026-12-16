# 叠境 · Diejing

一款本地保存的 2D / 3D 目标画布。可以把文字、图片、清单、进度和图表放在同一张画布上，用必要条件追踪目标的完成情况。

本仓库包含 1.0.1 的画布前端和 Windows x64 桌面程序。界面使用简体中文，首次启动时画布为空。

## 下载

[叠境 1.0.1 发布页](https://github.com/Zhuxuanyi1222/Diejing/releases/tag/v1.0.1) 提供两个平台的程序。画布数据保存在设备上，换设备前请先导出备份。

- [Android 安装包](https://github.com/Zhuxuanyi1222/Diejing/releases/download/v1.0.1/Diejing-1.0.1.apk) 适用于 Android 8.0 及以上版本。使用旧版的用户可直接安装更新。
- [Windows x64 程序](https://github.com/Zhuxuanyi1222/Diejing/releases/download/v1.0.1/Diejing-1.0.1-windows-x64.exe) 适用于 Windows 10 和 Windows 11。

本仓库的构建脚本用于 Windows 版。Android 版以签名 APK 形式提供，源码包中不含 Android 原生外壳。

## Windows 运行

运行 `Diejing-1.0.1-windows-x64.exe`。目标平台为 Windows 10 / 11 x64，需要 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。如果缺少运行时，应用会询问是否打开微软的下载页面。安装好运行时后，画布可离线使用。应用没有数字签名。

首次启动会把程序资源解包到当前用户的 `%LOCALAPPDATA%\Diejing\App-*` 目录。WebView2 的用户数据保存在同级的 `Profile` 目录。移动 EXE 不会转移画布数据。通过窗口系统菜单可查看开源许可。

## 画布操作

- 双击空白处添加文本。单击卡片选中，再次点击文字即可编辑。按住中键平移，左键拖动空白处框选，滚轮缩放。
- 右键或长按卡片，添加备注、配置关系线或调整样式与层级。在 3D 模式下，右键拖动空白处环绕观察。
- 将文本、清单和进度卡拖入目标。拖动条件手柄排序或取出为独立卡片。目标进度按权重自动计算，所有必要条件满足后才算达成。
- 独立进度条可拖动，能关联饼状图或柱状图。图片和一般卡片可以放入收纳模块。
- 撤销和重做位于左下角，与右侧缩放键同高。设置面板从右上角打开，可拖动标题栏移动。在“设置 → 外观”中可关闭过渡动画。
- 触屏任务栏默认点两次执行，在“设置 → 布局”内可关闭防误触。使用鼠标时单击执行。

## 数据迁移

在原设备打开“设置 → 数据 → 导出全部画布”。在新设备打开“设置 → 数据 → 导入备份”，选择导出的 JSON 文件。导入会新增画布，保留原有内容。设备间不会自动同步。

备份包含画布、卡片、备注、关系线和内嵌文件。全局偏好与导入的字体需要在新设备单独设置。请妥善保存备份，避免将个人内容提交到公开仓库。

## 从源码构建

需要 Python 3.10 或更高版本和 Zig 0.13.0。可使用 Windows、Linux 或 macOS 构建 Windows x64 程序。在项目根目录运行

```sh
python -m pip install ziglang==0.13.0
python build.py
```

已安装 Zig 0.13.0 时可省略第一条命令。脚本优先使用环境变量 `ZIG` 指定的可执行文件，其次使用 PATH 中的 Zig，最后查找 Python 包。首次构建会从 NuGet 获取固定版本的 WebView2 SDK，并校验 SHA-256。编译结果和校验文件位于 `out/`。

仅运行前端时，可在项目根目录执行 `python -m http.server 8000 --bind 127.0.0.1 --directory web`，然后访问 [本地画布](http://127.0.0.1:8000/)。浏览器与 Windows 桌面版使用独立的存储空间。

## 测试

使用 Node.js 20 或更高版本运行 `node --test tests/model.test.cjs`。测试使用内存数据，覆盖备份、重复导入、层级引用、进度计算和异常数据。

可选的浮窗回归测试需要 Node.js 24.15 或更新的 24.x 版本。在项目根目录运行 `npm install --no-save --package-lock=false jsdom@31.3.0` 和 `node tests/panels.cjs`，可模拟检查开关配色、窗口位置、切页、动画开关和快速重开。

发布前可运行 `python -m pip install pefile==2024.8.26` 和 `python tests/check_exe.py`，检查程序架构、内嵌资源和 Windows 清单。完整的桌面测试还需在 Windows 上验证启动、重开、输入法、拖放、文件导入导出和 3D 视图。

## 目录与许可

- [web](web/) 包含画布界面、数据模型和交互。
- [windows](windows/) 包含 Win32 窗口、WebView2 承载代码、资源和清单。
- [build.py](build.py) 将指定的静态资源和微软加载器打包成单个 EXE。
- [tests](tests/) 包含离线测试和二进制资源校验。

叠境原创代码采用 [MIT 许可](LICENSE)。微软 WebView2 SDK 组件保留其[原始许可](windows/WebView2-LICENSE.txt)及[第三方声明](windows/WebView2-NOTICE.txt)。系统 WebView2 Runtime 由微软单独提供。
