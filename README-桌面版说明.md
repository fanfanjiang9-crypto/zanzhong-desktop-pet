# 攒钟 · 金币存钱罐桌面桌宠（Electron 版）

把原浏览器原型（设置页 + 纯罐子桌宠视图）封装为真正的原生桌面应用，
无需浏览器即可运行，桌宠会以透明置顶小窗悬浮在桌面上。

## 交付文件（dist/）

| 文件 | 说明 |
|---|---|
| `攒钟-1.0.0-setup.exe` | Windows 安装包（NSIS，x64）。安装到 `%LOCALAPPDATA%\Programs\Zanzhong`，创建桌面与开始菜单快捷方式，控制面板可卸载。 |
| `攒钟-1.0.0-win-x64-portable.zip` | Windows 免安装版：解压后双击 `攒钟.exe` 即可运行。 |
| `攒钟-1.0.0.AppImage` | Linux 版（x64）：`chmod +x` 后直接运行。 |
| `win-unpacked/`、`linux-unpacked/` | 打包中间目录（也可直接运行里面的可执行文件）。 |

macOS 版：源码已配好打包配置（图标、DMG/ZIP、x64+arm64），在 Mac 上执行
`npm install && npm run dist:mac` 即可生成；未在 Mac 上预构建是因为
macOS 签名/公证必须在 Mac 本机完成，Linux 无法交叉打出可用的 DMG。

## 功能对照

1. **独立桌面窗口**：设置形态为带边框的标准窗口（可最小化/缩放）；
   桌宠形态为无边框、透明背景、窗口置顶、跳过任务栏的小窗（200×260），
   只显示金币罐本身，背景完全透明。
2. **设置 ↔ 桌宠切换**：保存设置后自动切换到桌宠小窗；双击罐子、按 Esc、
   右键罐子或点击系统托盘图标都可回到设置；托盘菜单还可暂停/继续、重置、
   开关开机自启与置顶、退出。计时状态保存在 localStorage 且按绝对时间戳
   计算，切换窗口不会丢失进度。
3. **悬浮交互**：桌宠窗可拖动移动（位置自动记住，下次启动恢复）；
   单击罐子暂停/继续，双击打开设置；悬停时底部显示操作提示。
4. **开机自启**：托盘菜单「开机自启」开关（Windows 注册表 Run 项 /
   macOS 登录项 / Linux autostart，由 Electron 的 setLoginItemSettings 实现）。
5. **系统托盘**：常驻托盘图标，悬停显示「攒钟 · 正在攒钱 ¥xx.xx（n%）」，
   左键切换模式、右键打开菜单；设置窗口点关闭会隐藏到托盘而不是退出。

## 从源码运行 / 重新打包

```bash
npm install
npm start            # 开发运行
npm run selftest     # 无头自检：创建双形态窗口、截图验证、托盘与快照
npm run dist:win     # Windows 安装包 + 便携版（需 Wine，Linux 上可交叉打包）
npm run dist:mac     # macOS DMG/ZIP（须在 Mac 上执行）
npm run dist:linux   # Linux AppImage
```

## 技术要点

- Electron 33 + electron-builder 25；渲染层完全复用原型 `index.html / styles.css / app.js`，
  仅新增 `renderer/desktop.js`（模式桥接、拖动、托盘命令）与少量桌面样式。
- 安全配置：`contextIsolation` + `sandbox` + 白名单 IPC 通道，渲染进程无 Node 权限。
- 双形态用单窗口重建实现（Electron 无边框/透明只能在创建时指定）：
  主进程销毁旧窗并以新形态创建，通过 `?view=pet` 避免设置页闪烁。
- 开机自启与桌宠位置等桌面偏好单独存放在 `desktop-state.json`，
  与原型计时状态（localStorage）互不干扰。
