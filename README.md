# Liquid Glass New Tab — iOS 27 液态玻璃 Chrome 新标签页

一款基于 **真实 WebGL2 光学折射引擎** 打造的开源 Chrome（Manifest V3）新标签页扩展：无需后端、100% 本地离线运行，首次安装自动读取并智能归类你的 Chrome 书签，支持 106 款实时动态 Shader 壁纸、本地图片/GIF/MP4 视频壁纸、iOS 27 锁屏纯享时钟与零空载高性能渲染。

![主界面预览](docs/showcase-main.png)

## ✨ 核心特性

- **真实 WebGL2 液态玻璃光学引擎**：并非普通 CSS `backdrop-filter`，而是单上下文 WebGL2 实时渲染的斯涅尔折射、边缘弯月高光、棱镜色散与阻尼弹簧悬停/按压形变；支持 `晶透 ↔ 柔雾`、折射强度、棱镜色散与单站品牌色卡连续调节。
- **106 款 Paper Shaders 动态壁纸 + 本地图片/视频壁纸**：内置 25 款官方引擎共 106 个预设（附 106 张实拍 WebGL2 缩略图），支持动态流速调节、一键「随机一张」壁纸，也可直接把电脑里的 PNG / JPG / WebP / GIF / MP4 / WebM 拖进窗口设为永久壁纸（IndexedDB 本地存储）。
- **iOS 27 可定制液态玻璃时钟 + 纯享锁屏模式**：
  - 支持 `顶栏紧凑` / `锁屏大时钟`、`液态玻璃` / `纯色清晰`、4 款字形（`圆润经典` / `修长拉伸` / `极简纤细` / `典雅衬线`）、数字粗细、通透度、12/24 小时制与秒数切换。
  - **单击空白处**秒进超大锁屏纯享模式（支持鼠标滚轮 / 底部悬停条 / 设置滑块 `60% ~ 180%` 自由缩放）；**鼠标中键点击空白处**或点顶栏「全屏」一键全屏/退出全屏。
- **纯鼠标高频工作流 + 长按置顶**：
  - 左键/中键打开自动计次排序，高频展示数量支持 **0 ~ 36 自由定制**。
  - **长按任意卡片 0.5 秒**（或右键菜单）即可置顶/取消置顶到高频首位。
- **自动读取 Chrome 书签 + 智能归类 + 实时图标取色**：
  - 首次安装自动读取你的 Chrome 书签替换默认示例站点，并自动监听后续地址栏 `☆` 新收藏，也支持页面内直接 **`Ctrl+V` 粘贴网址**快速收录。
  - 默认内置零延迟本地分类器，并自动通过浏览器原生 `48×48 Canvas` 36 色相 HSV 聚类实时提取网站真实图标主色（单色黑白 Logo 自动配高级石板灰）；可选在设置中接入任意 OpenAI 兼容 LLM 进一步精修中文短名（API Key 仅存本机浏览器，导出备份自动脱敏）。
- **更多顺手细节**：iPadOS 磁吸灵动光标、零遮罩实时预览控制中心、全部浮窗隐藏滚动条 + Apple 弹簧进出场动画、顶栏「液态玻璃轻便签」、首次 6 步聚光灯新手引导。

| 零遮罩控制中心与 106 款动态壁纸 | 单击空白进入 iOS 27 锁屏纯享模式 |
| :---: | :---: |
| ![设置控制中心](docs/showcase-settings.png) | ![纯享锁屏时钟](docs/showcase-zen.png) |

## ⚡ 性能与防闪白优化

面向高刷 2K / 4K 桌面与多屏用户深度调优：

- **零空载功耗（0% CPU / 0% GPU）**：静态壁纸下空载 `requestAnimationFrame` 为 **0 次/秒**；事件驱动版 iPadOS 光标在鼠标静止时零开销。
- **单 RAF 统一帧调度 + 失焦自动暂停**：Paper Shaders 与 Liquid Glass 合并为单循环同步渲染，切后台标签页或切到其他应用/游戏窗口（失焦）自动暂停动态壁纸至 0% GPU，回到页面瞬间恢复。
- **三档性能模式**：设置中支持 `省电`（30fps / 1.0x DPR）、`平衡`（智能 45fps 空载 + 交互瞬时解锁原生高刷，默认）、`极致`（原生刷新率 + 最高分辨率）。
- **零 Layout Thrashing**：视口剔除 + 缓存节点列表 + 严格分阶段 Read→Write 批处理，悬停动画期间零 `getComputedStyle` 强制回流；WebGL2 开启零拷贝 swapchain (`preserveDrawingBuffer: false`)。
- **防新标签页首帧闪白**：`<head>` 内联底色 + 同步预涂脚本 `early-paint.js`（`<0.5ms` 读取约 5KB 壁纸快照预涂首帧）+ `#lg-canvas` 仅在首个真实壁纸帧绘制完成后平滑显现。

## 🚀 安装方式（Chrome / Edge / Brave）

1. 前往右侧 **[Releases](../../releases)** 下载最新压缩包并解压（或直接 `git clone` 本仓库）。
2. 打开浏览器扩展管理页：`chrome://extensions/`（Edge 为 `edge://extensions/`）。
3. 打开右上角 **开发者模式** → 点击 **加载已解压的扩展程序** → 选择解压后的文件夹即可。
4. 新建标签页会自动导入并智能归类你的 Chrome 书签；若当前浏览器暂无书签，将展示精选公开示例站。

## 🔒 隐私与权限说明

- 扩展 **100% 本地运行**，无任何统计上报、埋点或云端同步服务器。
- `bookmarks` 权限仅用于本地读取与自动归类你的书签；`favicon` 与站点权限仅用于本地抓取真实网站图标并提取配色，以及在你主动启用可选 LLM 时请求你自行填写的 API 接口。
- 所有书签、点击统计、自定义壁纸（IndexedDB）、便签与可选 API Key 均仅保存在你的本地浏览器中，导出 JSON 备份会自动清除 API Key。

## 🙏 开源致谢

本项目集成并基于以下优秀开源项目（均完整保留原始协议与署名）：

- [Oliverrr2424/webgl-apple-liquid-glass](https://github.com/Oliverrr2424/webgl-apple-liquid-glass) (MIT) — WebGL2 Apple Liquid Glass 光学渲染引擎
- [paper-design/shaders](https://github.com/paper-design/shaders) (Apache-2.0) — 25 款官方 GLSL 动态壁纸 Shader
- [CatsJuice/ipad-cursor](https://github.com/CatsJuice/ipad-cursor) (MIT) — iPadOS 磁吸光标交互

## 📄 License

本项目基于 [MIT License](LICENSE) 开源。
