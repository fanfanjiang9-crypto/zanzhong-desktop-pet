<div align="center">

<img src="build/icon.png" width="120" alt="攒钟 logo" />

# 攒钟 · 金币存钱罐桌面桌宠

**按时薪计时，每分钟一枚金币落入罐中，装满就下班。**

*A cozy coin-bank desktop pet that turns your hourly wage into falling gold coins — fill the jar, clock out.*

[下载 Windows 版](#-下载) · [功能](#-功能) · [从源码运行](#-从源码运行) · [License](#license)

</div>

---

攒钟是一个轻量的 Electron 桌面桌宠：输入你的时薪，它就按分钟把工资「具象化」成金币，
一枚一枚掉进罐子里。罐子装满了，代表今天的钱挣够了——可以心安理得地下班。

无需浏览器，桌宠以**透明置顶小窗**悬浮在桌面右下角，不挡事、随时可见。

## 🖼️ 预览

金币一枚枚落入罐中（动图）：

<p align="center"><img src="screenshots/demo.gif" width="320" alt="攒钟金币掉落演示" /></p>

| 桌宠形态（透明置顶小窗 200×260） | 设置形态（标准窗口） |
|:---:|:---:|
| <img src="screenshots/pet.png" width="240" alt="桌宠形态" /> | <img src="screenshots/settings.png" width="480" alt="设置形态" /> |

## ⬇️ 下载

在 [Releases](../../releases) 页面下载最新版本：

| 平台 | 文件 | 说明 |
|---|---|---|
| Windows | `zanzhong-<版本>-win-x64-portable.zip` | 免安装版：解压后双击 `攒钟.exe` 即可运行 |
| Windows | `攒钟-<版本>-setup.exe` | 安装包（NSIS）：可自定义安装目录，生成桌面/开始菜单快捷方式 |
| Linux | `攒钟-<版本>.AppImage` | `chmod +x` 后直接运行 |
| macOS | 源码自打包 | 见下方「从源码打包」，macOS 签名需在本机完成 |

## ✨ 功能

- **独立桌面窗口**：设置形态为标准带边框窗口；桌宠形态为无边框、透明、置顶、跳过任务栏的小窗，只显示金币罐本体。
- **设置 ↔ 桌宠一键切换**：保存设置后自动切到桌宠小窗；双击罐子 / 按 Esc / 右键罐子 / 点托盘图标均可回到设置。
- **系统托盘常驻**：悬停显示「攒钟 · 正在攒钱 ¥xx.xx（n%）」；右键菜单可切换模式、暂停/继续、重置、开关开机自启与置顶、退出。
- **悬浮交互**：桌宠窗可拖动（位置自动记住，下次启动恢复）；单击罐子暂停/继续，双击打开设置，悬停显示操作提示。
- **开机自启**：Windows 注册表 / macOS 登录项 / Linux autostart，由 Electron `setLoginItemSettings` 实现。
- **进度不丢**：计时状态存于 localStorage 且按绝对时间戳计算，切换窗口、隐藏到托盘都不丢进度。

## 🚀 从源码运行

环境要求：Node.js 18+（推荐 20+）。

```bash
npm install
npm start            # 开发运行
npm run selftest     # 无头自检：创建双形态窗口、截图验证、托盘与快照
```

## 📦 从源码打包

```bash
npm run dist:win     # Windows 安装包 + 便携版（x64）
npm run dist:mac     # macOS DMG/ZIP（x64 + arm64，须在 Mac 上执行）
npm run dist:linux   # Linux AppImage（x64）
```

## 🛠️ 技术栈

- **Electron 33** + **electron-builder 25**，渲染层为原生 HTML/CSS/JS（无前端框架）。
- 安全配置：`contextIsolation` + `sandbox` + 白名单 IPC 通道，渲染进程无 Node 权限。
- 双形态用单窗口重建实现（Electron 无边框/透明只能在创建时指定），主进程销毁旧窗并按新形态重建，通过 `?view=pet` 避免设置页闪烁。
- 开机自启、桌宠位置等桌面偏好单独存于 `desktop-state.json`，与计时状态互不干扰。

## 📁 项目结构

```
├── main.js           # Electron 主进程：窗口/托盘/IPC/自检
├── preload.js        # 渲染层桥接（白名单 IPC）
├── renderer/         # 渲染层
│   ├── index.html    #   页面结构
│   ├── styles.css    #   样式
│   ├── app.js        #   计时逻辑与视图
│   └── desktop.js    #   桌面桥接：拖动/托盘命令/模式上报
├── build/            # 应用图标（ico/icns/png）与托盘图标
├── zanzhong.nsi      # NSIS 安装脚本
├── screenshots/      # README 预览图
└── package.json
```

## 📄 License

[MIT](LICENSE) © 2026 fanfan

欢迎提 issue、PR，一起把这个小桌宠变得更好用。
