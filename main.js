'use strict';

/*
 * 攒钟 · 金币存钱罐桌宠（Electron 主进程）
 *
 * 窗口模型：
 *  - 单窗口、两种形态。Electron 的无边框/透明只能在创建窗口时指定，
 *    因此切换形态时销毁并重建窗口（设置形态：带边框标准窗口；
 *    桌宠形态：无边框、透明、置顶、跳过任务栏的小窗）。
 *  - 计时状态保存在 localStorage，且运行中的计时以绝对时间戳计算，
 *    因此窗口重建不会丢失或跳变进度。
 *  - 渲染层通过 IPC 上报模式变化（mode-changed），主进程负责重建窗口；
 *    系统托盘提供随时切换、暂停/继续、重置、开机自启、置顶与退出。
 */

const path = require('node:path');
const fs = require('node:fs');
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  nativeImage,
  screen,
  ipcMain,
} = require('electron');

const APP_NAME = '攒钟';
const SETTINGS_SIZE = { width: 1098, height: 820 };
const PET_SIZE = { width: 200, height: 260 };
const STORE_FILE = 'desktop-state.json';

const SELF_TEST = process.argv.includes('--self-test');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let switching = false;
let selfTestStarted = false;
let currentMode = 'settings'; // 'settings' | 'pet'
let alwaysOnTop = true;
let launchAtLogin = false;
let petBounds = null;
let lastSnapshot = null;

// ---------------------------------------------------------------------------
// Persistent desktop preferences
// ---------------------------------------------------------------------------

function storePath() {
  return path.join(app.getPath('userData'), STORE_FILE);
}

function loadDesktopPrefs() {
  try {
    const parsed = JSON.parse(fs.readFileSync(storePath(), 'utf8'));
    if (parsed && typeof parsed === 'object') {
      if (Number.isFinite(parsed.petX) && Number.isFinite(parsed.petY)) {
        petBounds = { x: Math.round(parsed.petX), y: Math.round(parsed.petY) };
      }
      if (typeof parsed.alwaysOnTop === 'boolean') alwaysOnTop = parsed.alwaysOnTop;
      if (typeof parsed.launchAtLogin === 'boolean') launchAtLogin = parsed.launchAtLogin;
    }
  } catch {
    /* first run */
  }
}

function saveDesktopPrefs() {
  try {
    fs.writeFileSync(storePath(), JSON.stringify({
      petX: petBounds ? petBounds.x : undefined,
      petY: petBounds ? petBounds.y : undefined,
      alwaysOnTop,
      launchAtLogin,
    }, null, 2), 'utf8');
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// Icons
// ---------------------------------------------------------------------------

function iconPath(name) {
  const candidates = [
    path.join(__dirname, 'build', name),
    path.join(process.resourcesPath || '', 'app', 'build', name),
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

function loadIcon(name, size) {
  const img = nativeImage.createFromPath(iconPath(name));
  if (img.isEmpty()) return img;
  return size ? img.resize({ width: size, height: size }) : img;
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------

function defaultPetPosition() {
  const { workArea } = screen.getPrimaryDisplay();
  const margin = 24;
  return {
    x: workArea.x + workArea.width - PET_SIZE.width - margin,
    y: workArea.y + workArea.height - PET_SIZE.height - margin,
  };
}

function clampPetPosition(x, y) {
  const display = screen.getDisplayNearestPoint({ x, y });
  const area = display.workArea;
  return {
    x: Math.min(Math.max(Math.round(x), area.x - PET_SIZE.width + 120), area.x + area.width - 80),
    y: Math.min(Math.max(Math.round(y), area.y), area.y + area.height - 60),
  };
}

function commonWebPreferences() {
  return {
    preload: path.join(__dirname, 'preload.js'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    spellcheck: false,
  };
}

function createWindow(mode) {
  const isPet = mode === 'pet';
  const pos = isPet ? clampPetPosition((petBounds || defaultPetPosition()).x, (petBounds || defaultPetPosition()).y) : null;
  if (isPet) petBounds = pos;

  const options = isPet
    ? {
        width: PET_SIZE.width,
        height: PET_SIZE.height,
        x: pos.x,
        y: pos.y,
        show: false,
        frame: false,
        transparent: true,
        hasShadow: false,
        resizable: false,
        movable: true,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        alwaysOnTop,
        backgroundColor: '#00000000',
      }
    : {
        width: SETTINGS_SIZE.width,
        height: SETTINGS_SIZE.height,
        minWidth: 880,
        minHeight: 640,
        show: false,
        backgroundColor: '#f7f7f0',
      };

  const win = new BrowserWindow({
    ...options,
    title: APP_NAME,
    icon: loadIcon('icon.png', 256),
    autoHideMenuBar: true,
    webPreferences: commonWebPreferences(),
  });

  if (isPet && alwaysOnTop) win.setAlwaysOnTop(true, 'floating');

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) event.preventDefault();
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'), {
    query: { view: mode },
  });

  win.once('ready-to-show', () => {
    if (SELF_TEST && mode === 'settings' && !selfTestStarted) {
      runSelfTest();
      return;
    }
    if (win.isDestroyed()) return;
    if (isPet) win.showInactive();
    else { win.show(); win.focus(); }
  });

  win.on('close', (event) => {
    // Settings window close hides to tray (pet keeps running);
    // explicit quit from tray sets isQuitting.
    if (!isQuitting && !switching && !isPet && tray) {
      event.preventDefault();
      win.hide();
    }
  });

  win.on('move', () => {
    if (!isPet || win.isDestroyed()) return;
    const b = win.getBounds();
    petBounds = { x: b.x, y: b.y };
  });

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  mainWindow = win;
  return win;
}

function switchMode(mode) {
  if (mode === currentMode && mainWindow && !mainWindow.isDestroyed()) {
    refreshTray();
    return;
  }
  if (switching) return;
  switching = true;
  if (currentMode === 'pet' && mainWindow && !mainWindow.isDestroyed()) {
    const b = mainWindow.getBounds();
    petBounds = { x: b.x, y: b.y };
  }
  const finish = () => {
    currentMode = mode;
    createWindow(mode);
    if (mode === 'pet') saveDesktopPrefs();
    switching = false;
    refreshTray();
  };
  if (mainWindow && !mainWindow.isDestroyed()) {
    const old = mainWindow;
    mainWindow = null;
    old.once('closed', finish);
    old.destroy();
    // Safety: if 'closed' never fires (already destroyed), proceed anyway.
  } else {
    finish();
  }
}

function sendCommand(command) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('desktop-command', command);
  }
}

function showSettings() {
  if (currentMode === 'settings') {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
    sendCommand('show-settings');
    return;
  }
  sendCommand('show-settings');
  setTimeout(() => { if (currentMode !== 'settings') switchMode('settings'); }, 1200);
}

function showPet() {
  if (currentMode === 'pet') { sendCommand('show-pet'); return; }
  sendCommand('show-pet');
  setTimeout(() => { if (currentMode !== 'pet') switchMode('pet'); }, 1200);
}

function toggleMode() {
  if (currentMode === 'pet') showSettings();
  else showPet();
}

// ---------------------------------------------------------------------------
// Tray
// ---------------------------------------------------------------------------

function trayStatusLabel() {
  if (!lastSnapshot) return APP_NAME;
  const { status, earnedText, percent } = lastSnapshot;
  if (status === 'running') return `${APP_NAME} · 正在攒钱 ${earnedText}（${percent}%）`;
  if (status === 'paused') return `${APP_NAME} · 已暂停 ${earnedText}`;
  if (status === 'done') return `${APP_NAME} · 已装满，下班啦`;
  return `${APP_NAME} · 准备开工`;
}

function buildTrayMenu() {
  const snap = lastSnapshot || {};
  const running = snap.status === 'running';
  const paused = snap.status === 'paused';
  return Menu.buildFromTemplate([
    { label: trayStatusLabel(), enabled: false },
    { type: 'separator' },
    { label: currentMode === 'pet' ? '打开设置' : '切换到桌宠', click: toggleMode },
    {
      label: running ? '暂停计时' : paused ? '继续计时' : '开始 / 继续计时',
      enabled: snap.status !== 'done' && snap.status !== 'idle',
      click: () => sendCommand(running ? 'pause' : 'resume'),
    },
    { label: '重置本罐', click: () => sendCommand('reset') },
    { type: 'separator' },
    {
      label: '开机自启',
      type: 'checkbox',
      checked: launchAtLogin,
      click: (item) => setLaunchAtLogin(item.checked),
    },
    {
      label: '桌宠窗口置顶',
      type: 'checkbox',
      checked: alwaysOnTop,
      click: (item) => {
        alwaysOnTop = item.checked;
        saveDesktopPrefs();
        if (mainWindow && !mainWindow.isDestroyed() && currentMode === 'pet') {
          mainWindow.setAlwaysOnTop(alwaysOnTop, 'floating');
        }
      },
    },
    { type: 'separator' },
    { label: '退出攒钟', click: quitApp },
  ]);
}

function refreshTray() {
  if (!tray) return;
  tray.setToolTip(trayStatusLabel());
  tray.setContextMenu(buildTrayMenu());
}

function createTray() {
  const trayIconName = process.platform === 'darwin' ? 'trayTemplate.png' : 'tray.png';
  let icon = loadIcon(trayIconName, 20);
  if (icon.isEmpty()) icon = loadIcon('icon.png', 20);
  if (icon.isEmpty()) return;
  tray = new Tray(icon);
  if (process.platform === 'darwin') tray.setTemplateImage(true);
  tray.setToolTip(APP_NAME);
  tray.setContextMenu(buildTrayMenu());
  tray.on('click', toggleMode);
  tray.on('double-click', showSettings);
}

function setLaunchAtLogin(enabled) {
  launchAtLogin = enabled;
  try {
    app.setLoginItemSettings({ openAtLogin: enabled, path: app.getPath('exe'), args: [] });
  } catch {
    /* unsupported */
  }
  saveDesktopPrefs();
  refreshTray();
}

function syncLoginItemFromPrefs() {
  try {
    const settings = app.getLoginItemSettings();
    if (settings) launchAtLogin = Boolean(settings.openAtLogin);
  } catch {
    /* keep stored */
  }
}

function quitApp() {
  isQuitting = true;
  saveDesktopPrefs();
  app.quit();
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

function registerIpc() {
  ipcMain.on('mode-changed', (_event, mode) => {
    if (mode === 'pet' || mode === 'settings') switchMode(mode);
  });

  ipcMain.on('state-snapshot', (_event, snapshot) => {
    if (snapshot && typeof snapshot === 'object') {
      lastSnapshot = {
        status: String(snapshot.status || 'idle'),
        earnedText: String(snapshot.earnedText || ''),
        percent: Number(snapshot.percent) || 0,
      };
      refreshTray();
    }
  });

  ipcMain.on('pet-drag-move', (_event, payload) => {
    if (!mainWindow || mainWindow.isDestroyed() || currentMode !== 'pet') return;
    if (!payload || !Number.isFinite(payload.dx) || !Number.isFinite(payload.dy)) return;
    const b = mainWindow.getBounds();
    const pos = clampPetPosition(b.x + Math.round(payload.dx), b.y + Math.round(payload.dy));
    mainWindow.setPosition(pos.x, pos.y, false);
    petBounds = pos;
  });

  ipcMain.on('window-minimize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
  });

  ipcMain.on('window-close', () => {
    if (currentMode === 'pet') quitApp();
    else if (mainWindow && !mainWindow.isDestroyed() && tray) mainWindow.hide();
    else quitApp();
  });
}

// ---------------------------------------------------------------------------
// Self-test
// ---------------------------------------------------------------------------

async function runSelfTest() {
  if (selfTestStarted) return;
  selfTestStarted = true;
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok: Boolean(ok), detail: detail || '' });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shotDir = path.join(__dirname, 'dist');

  try {
    await sleep(1500);
    check('settings-window-created', Boolean(mainWindow && !mainWindow.isDestroyed()));
    check('settings-title', mainWindow.getTitle().includes(APP_NAME), mainWindow.getTitle());
    check('settings-mode', currentMode === 'settings', currentMode);

    fs.mkdirSync(shotDir, { recursive: true });
    const sImg = await mainWindow.webContents.capturePage();
    fs.writeFileSync(path.join(shotDir, 'selftest-settings.png'), sImg.toPNG());
    check('settings-screenshot', fs.existsSync(path.join(shotDir, 'selftest-settings.png')));

    // Simulate starting the timer (same path as the main button), then
    // switch to pet mode via the renderer -> IPC -> window recreation path.
    await mainWindow.webContents.executeJavaScript(
      "document.getElementById('mainButton').click(); true"
    );
    await sleep(800);
    check('pet-mode-after-start', currentMode === 'pet', currentMode);

    await sleep(1800);
    check('pet-window-created', Boolean(mainWindow && !mainWindow.isDestroyed()));
    check('pet-always-on-top', mainWindow ? mainWindow.isAlwaysOnTop() : false);
    if (mainWindow) {
      const size = mainWindow.getSize();
      check('pet-size', size[0] === 200 && size[1] === 260, size.join('x'));
      const pImg = await mainWindow.webContents.capturePage();
      fs.writeFileSync(path.join(shotDir, 'selftest-pet.png'), pImg.toPNG());
      check('pet-screenshot', fs.existsSync(path.join(shotDir, 'selftest-pet.png')));
      const view = await mainWindow.webContents.executeJavaScript('document.body.dataset.view');
      check('pet-view', view === 'widget', String(view));
    }

    // Back to settings via tray-equivalent toggle.
    showSettings();
    await sleep(1800);
    check('back-to-settings', currentMode === 'settings' && Boolean(mainWindow && mainWindow.isVisible()));

    // Decimal input regression: typing '85.5' / '500.25' must survive render cycles.
    {
      const rateEl = await mainWindow.webContents.executeJavaScript(`
        (() => {
          const r = document.getElementById('hourlyRate');
          const t = document.getElementById('targetAmount');
          r.focus();
          r.value = '85.5';
          r.dispatchEvent(new Event('input', { bubbles: true }));
          t.value = '500.25';
          t.dispatchEvent(new Event('input', { bubbles: true }));
          return { rate: r.value, target: t.value };
        })()
      `);
      await sleep(700); // > 250ms render interval: value must not be clobbered
      const after = await mainWindow.webContents.executeJavaScript(`
        (() => {
          const r = document.getElementById('hourlyRate');
          const t = document.getElementById('targetAmount');
          const mid = { rate: r.value, target: t.value };
          r.blur(); t.blur();
          return { mid, rateAfterBlur: r.value, targetAfterBlur: t.value,
                   perMinute: document.getElementById('perMinuteAmount').textContent };
        })()
      `);
      check('decimal-input-kept', after.mid.rate === '85.5' && after.mid.target === '500.25', JSON.stringify(after.mid));
      check('decimal-input-committed', after.rateAfterBlur === '85.5' && after.targetAfterBlur === '500.25', JSON.stringify(after));
      check('decimal-per-minute', String(after.perMinute).includes('1.43'), String(after.perMinute));
    }
    check('snapshot-received', Boolean(lastSnapshot), JSON.stringify(lastSnapshot || {}));
    check('tray-created', Boolean(tray));
  } catch (error) {
    results.push({ name: 'exception', ok: false, detail: String((error && error.stack) || error) });
  }

  const passed = results.filter((r) => r.ok).length;
  const summary = { passed, total: results.length, results };
  console.log('SELFTEST_RESULT ' + JSON.stringify(summary));
  try {
    fs.mkdirSync(shotDir, { recursive: true });
    fs.writeFileSync(path.join(shotDir, 'selftest-result.json'), JSON.stringify(summary, null, 2));
  } catch {
    /* ignore */
  }
  app.exit(passed === results.length ? 0 : 1);
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', showSettings);

  app.whenReady().then(() => {
    app.setName(APP_NAME);
    if (process.platform === 'win32') app.setAppUserModelId('com.zanzhong.piggytime');
    loadDesktopPrefs();
    syncLoginItemFromPrefs();
    registerIpc();
    createWindow('settings');
    createTray();
    refreshTray();

    app.on('activate', () => {
      if (!mainWindow || mainWindow.isDestroyed()) createWindow(currentMode);
      else showSettings();
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    saveDesktopPrefs();
  });

  app.on('window-all-closed', () => {
    if (switching) return;
    if (!tray || SELF_TEST) app.quit();
  });
}
