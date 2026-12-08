// Slotly desktop: runs the local server in the background and shows the app in a window.
// The server is the same code as server/src, bundled to one file (see scripts/build.mjs).
const { app, BrowserWindow, Menu, Tray, clipboard, dialog, ipcMain, nativeImage, safeStorage, shell, utilityProcess } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const DEFAULT_PORT = 8788;
const packaged = app.isPackaged;
const serverFile = packaged ? path.join(process.resourcesPath, 'server.mjs') : path.join(__dirname, 'build', 'server.mjs');
const webDir = packaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, 'build', 'web');
const iconPath = path.join(__dirname, 'icon.png');

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

let mainWindow = null;
let settingsWindow = null;
let tray = null;
let server = null;
let serverPort = DEFAULT_PORT;
let quitting = false;
let restarts = 0;
let shownTrayHint = false;

// ---- Settings (the API key is encrypted with Windows' own per-user protection) ----------

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const logFile = () => path.join(app.getPath('userData'), 'logs', 'server.log');

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
  } catch {
    return {};
  }
}

function writeSettings(next) {
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(next, null, 2));
}

function aiKey(settings) {
  if (!settings.aiKeyEnc || !safeStorage.isEncryptionAvailable()) return '';
  try {
    return safeStorage.decryptString(Buffer.from(settings.aiKeyEnc, 'base64'));
  } catch {
    return '';
  }
}

function apiKey(settings) {
  if (!settings.apiKeyEnc || !safeStorage.isEncryptionAvailable()) return '';
  try {
    return safeStorage.decryptString(Buffer.from(settings.apiKeyEnc, 'base64'));
  } catch {
    return '';
  }
}

function mcpToken() {
  const s = readSettings();
  if (s.mcpToken) return s.mcpToken;
  s.mcpToken = crypto.randomBytes(24).toString('hex');
  writeSettings(s);
  return s.mcpToken;
}

// ---- The background server ------------------------------------------------------------

function portFree(port) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(false));
    probe.once('listening', () => probe.close(() => resolve(true)));
    probe.listen(port, '127.0.0.1');
  });
}

// The app uses this port and the next one (the https address for Claude).
async function freePort(start) {
  for (let port = start; port < start + 50; port += 1) {
    if ((await portFree(port)) && (await portFree(port + 1))) return port;
  }
  return start;
}

function log(line) {
  try {
    fs.mkdirSync(path.dirname(logFile()), { recursive: true });
    if (fs.existsSync(logFile()) && fs.statSync(logFile()).size > 2_000_000) fs.renameSync(logFile(), `${logFile()}.old`);
    fs.appendFileSync(logFile(), `${new Date().toISOString()} ${line}\n`);
  } catch {
    /* logging must never break the app */
  }
}

async function waitForServer(port) {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (res.ok) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

async function startServer() {
  const settings = readSettings();
  const key = apiKey(settings);
  if (!key) return false;
  serverPort = await freePort(settings.port || DEFAULT_PORT);
  const dataDir = path.join(app.getPath('userData'), 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const env = {
    ...process.env,
    COMPOSIO_API_KEY: key,
    PORT: String(serverPort),
    FRONTEND_URL: `http://127.0.0.1:${serverPort}`,
    SLOTLY_DATA_DIR: dataDir,
    SLOTLY_STATIC_DIR: webDir,
    YOUTUBE_PRIVACY: settings.youtubePrivacy || 'private',
    SLOTLY_MCP_TOKEN: mcpToken(),
  };
  if (aiKey(settings)) env.FAL_KEY = aiKey(settings);
  if (settings.mediaFolder) env.MEDIA_FOLDER = settings.mediaFolder;
  if (settings.youtubeAuthConfigId) env.YOUTUBE_AUTH_CONFIG_ID = settings.youtubeAuthConfigId;

  server = utilityProcess.fork(serverFile, [], { env, stdio: 'pipe', serviceName: 'Slotly server' });
  server.stdout?.on('data', (d) => log(String(d).trimEnd()));
  server.stderr?.on('data', (d) => log(`ERR ${String(d).trimEnd()}`));
  server.on('exit', (code) => {
    log(`server exited with code ${code}`);
    server = null;
    if (quitting) return;
    // A crash restarts the server so scheduled posts keep going out. Give up after a few quick failures.
    restarts += 1;
    if (restarts <= 5) setTimeout(() => void startServer().then(() => mainWindow?.reload()), 2000 * restarts);
  });
  const ok = await waitForServer(serverPort);
  if (ok) restarts = 0;
  return ok;
}

function stopServer() {
  const child = server;
  server = null;
  if (child) child.kill();
}

// ---- Windows ------------------------------------------------------------------------------

function isInternal(url) {
  try {
    return new URL(url).origin === `http://127.0.0.1:${serverPort}`;
  } catch {
    return false;
  }
}

function openOutside(url) {
  // Sign-in pages and links open in the normal browser, and only web addresses are allowed.
  if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
}

function createMainWindow() {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    return;
  }
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 420,
    minHeight: 600,
    title: 'Slotly',
    icon: iconPath,
    autoHideMenuBar: true,
    backgroundColor: '#FAF9F7',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isInternal(url)) {
      event.preventDefault();
      openOutside(url);
    }
  });
  mainWindow.on('close', (event) => {
    if (quitting) return;
    // Closing the window keeps the server running so scheduled posts still go out.
    event.preventDefault();
    mainWindow.hide();
    if (!shownTrayHint) {
      shownTrayHint = true;
      tray?.displayBalloon?.({ title: 'Slotly is still running', content: 'Scheduled posts keep going out. Right-click the tray icon to quit.', iconType: 'info' });
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  void mainWindow.loadURL(`http://127.0.0.1:${serverPort}/`);
}

function openSettings() {
  if (settingsWindow) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 560,
    height: 820,
    title: 'Slotly settings',
    icon: iconPath,
    autoHideMenuBar: true,
    resizable: false,
    parent: mainWindow && mainWindow.isVisible() ? mainWindow : undefined,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  settingsWindow.setMenu(null);
  settingsWindow.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
  void settingsWindow.loadFile(path.join(__dirname, 'settings.html'));
}

function buildTray() {
  tray = new Tray(nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 }));
  tray.setToolTip('Slotly');
  const refresh = () =>
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open Slotly', click: () => createMainWindow() },
        { label: 'Settings…', click: () => openSettings() },
        { label: 'Connect Claude…', click: () => openSettings() },
        {
          label: 'Start with Windows',
          type: 'checkbox',
          checked: app.getLoginItemSettings().openAtLogin,
          click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked, args: ['--hidden'] }),
        },
        { label: 'Open data folder', click: () => void shell.openPath(app.getPath('userData')) },
        { type: 'separator' },
        { label: 'Quit Slotly', click: () => app.quit() },
      ]),
    );
  refresh();
  tray.on('click', () => createMainWindow());
  tray.on('right-click', refresh);
}

// ---- Settings window messages (only the settings window may send them) ---------------------

const fromSettings = (event) => settingsWindow && event.sender === settingsWindow.webContents;

ipcMain.handle('settings:get', (event) => {
  if (!fromSettings(event)) return null;
  const s = readSettings();
  return {
    hasKey: Boolean(apiKey(s)),
    hasAiKey: Boolean(aiKey(s)),
    mediaFolder: s.mediaFolder || '',
    youtubePrivacy: s.youtubePrivacy || 'private',
    youtubeAuthConfigId: s.youtubeAuthConfigId || '',
    startWithWindows: app.getLoginItemSettings().openAtLogin,
    encryptionAvailable: safeStorage.isEncryptionAvailable(),
    dataFolder: app.getPath('userData'),
  };
});

ipcMain.handle('settings:mcp', async (event) => {
  if (!fromSettings(event)) return null;
  // The server builds the setup text, so the app and the web Settings tab always agree.
  try {
    const res = await fetch(`http://127.0.0.1:${serverPort}/api/claude`);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
});

ipcMain.handle('settings:mcp-reset', (event) => {
  if (!fromSettings(event)) return false;
  const s = readSettings();
  s.mcpToken = crypto.randomBytes(24).toString('hex');
  writeSettings(s);
  // The running server still has the old token, so restart it with the new one.
  stopServer();
  void startServer();
  return true;
});

ipcMain.handle('settings:copy', (event, text) => {
  if (!fromSettings(event) || typeof text !== 'string') return false;
  clipboard.writeText(text);
  return true;
});

ipcMain.handle('settings:pick-folder', async (event) => {
  if (!fromSettings(event)) return null;
  const result = await dialog.showOpenDialog(settingsWindow, { properties: ['openDirectory'] });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle('settings:save', async (event, input) => {
  if (!fromSettings(event)) return { ok: false, message: 'Not allowed.' };
  const current = readSettings();
  const next = { ...current };
  const key = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
  if (key) {
    if (!safeStorage.isEncryptionAvailable()) return { ok: false, message: "Windows can't encrypt the key on this account, so it was not saved." };
    next.apiKeyEnc = safeStorage.encryptString(key).toString('base64');
  }
  const ai = typeof input.aiKey === 'string' ? input.aiKey.trim() : '';
  if (ai && safeStorage.isEncryptionAvailable()) next.aiKeyEnc = safeStorage.encryptString(ai).toString('base64');
  if (!apiKey(next)) return { ok: false, message: 'Enter your Composio API key to continue.' };
  next.mediaFolder = typeof input.mediaFolder === 'string' ? input.mediaFolder.trim() : '';
  next.youtubePrivacy = ['public', 'unlisted'].includes(input.youtubePrivacy) ? input.youtubePrivacy : 'private';
  next.youtubeAuthConfigId = typeof input.youtubeAuthConfigId === 'string' ? input.youtubeAuthConfigId.trim() : '';
  writeSettings(next);
  app.setLoginItemSettings({ openAtLogin: Boolean(input.startWithWindows), args: ['--hidden'] });

  stopServer();
  restarts = 0;
  const ok = await startServer();
  if (!ok) return { ok: false, message: "Saved, but the server didn't start. Check the API key, then look at logs/server.log in the data folder." };
  if (mainWindow) void mainWindow.loadURL(`http://127.0.0.1:${serverPort}/`);
  else createMainWindow();
  setTimeout(() => settingsWindow?.close(), 400);
  return { ok: true };
});

// ---- Start-up ----------------------------------------------------------------------------------

app.on('second-instance', () => createMainWindow());

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  buildTray();
  const started = await startServer();
  if (!started) {
    // First run, or the key stopped working: ask for it.
    openSettings();
    return;
  }
  if (!process.argv.includes('--hidden')) createMainWindow();
});

app.on('window-all-closed', () => {
  /* the tray keeps the app alive */
});

app.on('before-quit', () => {
  quitting = true;
  stopServer();
});
