# 叠境 · Diejing

叠境是一款离线目标画布。把目标拆成必要条件，按权重追踪完成进度。文字、待办、图片、表格、进度卡和批注可以自由排布、连线和收纳。你可以在平面上编辑，也可以切到 3D 环绕查看。首次打开时画布为空。

## 下载安装

[叠境 1.0.4 发布页](https://github.com/Zhuxuanyi1222/Diejing/releases/tag/v1.0.4)

- [Android 8.0 及以上](https://github.com/Zhuxuanyi1222/Diejing/releases/download/v1.0.4/Diejing-1.0.4.apk)
- [Windows 10 / 11 x64](https://github.com/Zhuxuanyi1222/Diejing/releases/download/v1.0.4/Diejing-1.0.4-windows-x64.exe)

**升级前请先导出画布。** 画布保存在设备本地。

- Android 1.0.1 正式版与 1.0.4 使用不同的包名和签名，两个版本可以并存。先在原版打开“设置 → 数据 → 导出全部画布”，安装新版后在“设置 → 数据 → 导入备份”中选择刚导出的文件。确认画布、图片和备注完整后再决定是否卸载旧版。
- Android 1.0.3、1.0.2 和 1.0.1 测试版与本版使用相同的 `studio.diejing.tryout` 包名和签名，可以直接覆盖升级。新版名称为“叠境”，版本号为 1.0.4，内部构建号为 45。安装后可在设置底部确认版本。
- Windows 沿用原数据目录。请先关闭旧程序，再启动新版 EXE。

## 1.0.4 更新

- 在「设置 → 画布 → 图片加载」里可以切换「启动时载入所有图片」，默认开启。每次启动时，软件会按距离从近到远依次载入当前画布的图片，包括视野外和收纳中的图片。切换画布或从后台返回不会重复执行。关闭后按需载入。
- 「图像占位」默认关闭。启用后默认显示前 20 张，启动时载入全部图片或点击「一键载入所有图片」会临时跳过此限制。已手动暂停或检测到上次异常中断时，请用「一键载入所有图片」恢复。
- 2D 和 3D 缩放低于 5% 时暂停载入卡片内容。放大到 5% 后恢复。3D 长文可直接阅读和编辑。
- 鼠标悬停在未选中的卡片上时，滚轮缩放整个视图。选中该卡片后，滚轮才滚动内部内容。按住 Ctrl 或 Command 可继续缩放。
- 优化密集关系线、3D 环绕暂停和切换画布时的图片复用。全局性能模式可在「设置 → 外观」中关闭。液态玻璃移至「实验性功能」。
- Board 支持直接删除。重置所有设置前会再次确认。

## 1.0.3 更新

- 优化大量卡片的框选。拖动时按帧更新选框和选中轮廓，复用已投影的卡片边界。仅改变选区时无需重新绘制整个 3D 场景或写入画布。
- 在卡片密集的 3D 远景中，投影误差上限小于等于四分之一个设备像素时，使用更轻量的平面变换。放大或转动后自动重新判断，保留原始卡片和精确的三维选取范围。
- 按住 Shift 框选可追加到现有选区。拖动时按 Esc 可取消本次框选，保留之前的选择。触屏可长按空白处后拖动框选。

## 1.0.2 更新

- 关系线支持独立选色和六位十六进制色值。线条与箭头一起变色，选择“跟随主题”可恢复自动配色。颜色随画布备份保存。
- 3D 视图使用二维关系线，端点跟随卡片在屏幕上的轮廓。单选一张卡片才显示右上角的拉线圆点。
- 连续滚轮输入按帧合并。滚动时复用卡片尺寸和缩放下限，2D 视图整体移动画布图层，3D 视图复用关系线节点。
- 大卡片在 3D 视图中按可见区域绘制。大幅静态图片优先显示当前视野内的部分，限制临时图像缓冲区尺寸。原始图片、文本、卡片尺寸和导出数据不受影响。
- “3D 性能模式”和“3D 液态玻璃”移到“设置 → 外观”。3D 性能模式默认关闭。开启后会暂时关闭 3D 玻璃并简化转动时的网格和侧面。
- 可在“设置 → 画布”中调整长文本阈值、分档缩放步长、卡片尺寸上限及背景网格吸附。批注支持形状、跟随卡片、解除和重新绑定。3D 中绑定的笔画跟随卡片正反面旋转。

## Windows 运行

运行 `Diejing-1.0.4-windows-x64.exe`。目标平台为 Windows 10 / 11 x64，需要 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。如果缺少运行时，应用会询问是否打开微软的下载页面。安装好运行时后，画布可离线使用。应用没有数字签名。

首次启动会把程序资源解包到当前用户的 `%LOCALAPPDATA%\Diejing\App-*` 目录。WebView2 的用户数据保存在同级的 `Profile` 目录。移动 EXE 不会转移画布数据。通过窗口系统菜单可查看开源许可。

## 画布操作

- 双击空白处添加文本。单击卡片选中，再次点击文字即可编辑。按住中键平移，左键拖动空白处框选，滚轮缩放。
- 右键或长按卡片，添加备注或调整样式与层级。选中卡片，拖动右上角圆点连线。在 3D 模式下，右键拖动空白处环绕观察。
- 将文本、清单和进度卡拖入目标。拖动条件手柄排序或取出为独立卡片。目标进度按权重自动计算，所有必要条件满足后才算达成。
- 独立进度条可拖动，旧画布中的图表关联保留。图片和一般卡片可以放入收纳模块。
- 撤销和重做位于左下角，与右侧缩放键同高。设置面板从右上角打开，可拖动标题栏移动。在“设置 → 外观”中可关闭过渡动画。
- 触屏任务栏默认点两次执行，在“设置 → 布局”内可关闭防误触。使用鼠标时单击执行。

## 数据迁移

在原设备打开“设置 → 数据 → 导出全部画布”。在新设备打开“设置 → 数据 → 导入备份”，选择导出的 JSON 文件。导入会新增画布，保留原有内容。设备间不会自动同步。

备份包含画布、卡片、备注、关系线和内嵌文件。全局偏好与导入的字体需要在新设备单独设置。请妥善保存备份，避免将个人内容提交到公开仓库。

## 构建 Android 安装包

仓库包含共享界面、Android 专用界面和重新打包脚本。原生 Android 外壳来自 [1.0.1 的 APK](https://github.com/Zhuxuanyi1222/Diejing/releases/download/v1.0.1/Diejing-1.0.1.apk)。当前仓库未包含原生外壳的 Java 工程。打包脚本会校验原始 APK 的 SHA-256，复用原生代码和资源，更新包名与版本，并替换应用界面。

1.0.4 还会从 [DisplayPacing.java](native/DisplayPacing.java) 编译屏幕刷新率适配代码。使用 Python 3.10 或更高版本和 Java 17。在仓库的上一级目录准备 `nativekit`，供 [原生构建脚本](native/build_native.py) 调用。

- `nativekit/tools/` 下放置 Android SDK 的 `android.jar`、Eclipse Java 编译器 `ecj.jar` 和包含 D8 的 `r8.jar`。
- `nativekit/` 下放置 smali、baksmali、dexlib2 和 util 2.5.2 的 JAR 及其运行依赖。

从仓库根目录执行以下命令。

```sh
python build_android.py Diejing-1.0.1.apk
```

输出文件为 `out/Diejing-1.0.4-unsigned.apk`。安装前请使用 Android SDK 的 `apksigner` 及自己的密钥签名。发布签名密钥未包含在仓库中。自行签名的安装包不能覆盖具有不同签名的安装包。

## 构建 Windows 程序

需要 Python 3.10 或更高版本和 Zig 0.13.0。可使用 Windows、Linux 或 macOS 构建 Windows x64 程序。在项目根目录运行

```sh
python -m pip install ziglang==0.13.0
python build.py
```

已安装 Zig 0.13.0 时可省略第一条命令。脚本优先使用环境变量 `ZIG` 指定的可执行文件，其次使用 PATH 中的 Zig，最后查找 Python 包。首次构建会从 NuGet 获取固定版本的 WebView2 SDK，并校验 SHA-256。编译结果和校验文件位于 `out/`。

仅运行前端时，可在项目根目录执行 `python -m http.server 8000 --bind 127.0.0.1 --directory web`，然后访问 [本地画布](http://127.0.0.1:8000/)。浏览器与 Windows 桌面版使用独立的存储空间。

## 测试

界面测试使用 Python、Playwright、Chromium 和 Pillow。可通过环境变量 `CHROMIUM` 指定浏览器可执行文件。测试使用临时离线环境。以下命令默认检查 `web/`，每个脚本也接受一个目录参数，可用于检查 APK 解压后的 `assets/`。

```sh
python -m pip install playwright pillow
python -m playwright install chromium
python tests/startup_wheel.py
python tests/preview26.py
python tests/preview25.py
python tests/preview24.py
python tests/boards.py
python tests/wheel.py
python tests/vault.py
```

使用 Node.js 20 或更高版本运行 `node --test tests/model.test.cjs`。测试使用内存数据，覆盖备份、重复导入、层级引用、进度计算和异常数据。

可选的浮窗回归测试需要 Node.js 24.15 或更新的 24.x 版本。在项目根目录运行 `npm install --no-save --package-lock=false jsdom@31.3.0` 和 `node tests/panels.cjs`，可模拟检查开关配色、窗口位置、切页、动画开关和快速重开。

发布前可运行 `python -m pip install pefile==2024.8.26` 和 `python tests/check_exe.py`，检查程序架构、内嵌资源和 Windows 清单。完整的桌面测试还需在 Windows 上验证启动、重开、输入法、拖放、文件导入导出和 3D 视图。

## 目录与许可

- [web](web/) 包含画布界面、数据模型和交互。
- [android-web](android-web/) 包含覆盖共享界面的 Android 专用文件。[build_android.py](build_android.py) 生成待签名的 APK。
- [windows](windows/) 包含 Win32 窗口、WebView2 承载代码、资源和清单。
- [build.py](build.py) 将指定的静态资源和微软加载器打包成单个 EXE。
- [tests](tests/) 包含离线测试和二进制资源校验。

叠境原创代码采用 [MIT 许可](LICENSE)。微软 WebView2 SDK 组件保留其[原始许可](windows/WebView2-LICENSE.txt)及[第三方声明](windows/WebView2-NOTICE.txt)。系统 WebView2 Runtime 由微软单独提供。
