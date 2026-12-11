const { app, BrowserWindow, Menu, shell, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const configPath = path.join(app.getPath('userData'), 'config.json');

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch {
    return {};
  }
}

function writeConfig(cfg) {
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2));
}

let mainWindow;

function openSetup() {
  mainWindow.loadFile(path.join(__dirname, 'setup.html'));
}

function loadServer(url) {
  mainWindow.loadURL(url).catch(() => {
    openSetup();
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'jBeauty — نظام كاشير العيادة',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      if (url.includes('wa.me') || url.includes('whatsapp.com')) {
        shell.openExternal(url);
        return { action: 'deny' };
      }
      return { action: 'allow' };
    }
    return { action: 'allow' };
  });

  const menu = Menu.buildFromTemplate([
    {
      label: 'jBeauty',
      submenu: [
        { label: 'إعدادات السيرفر / Server URL', accelerator: 'CmdOrCtrl+,', click: () => openSetup() },
        { label: 'إعادة تحميل / Reload', accelerator: 'CmdOrCtrl+R', click: () => mainWindow.reload() },
        { label: 'طباعة / Print', accelerator: 'CmdOrCtrl+P', click: () => mainWindow.webContents.print() },
        { type: 'separator' },
        { label: 'إغلاق / Quit', role: 'quit' },
      ],
    },
    { role: 'editMenu' },
  ]);
  Menu.setApplicationMenu(menu);

  const cfg = readConfig();
  const targetUrl = cfg.serverUrl || 'https://jbeauty-pos.vercel.app';
  loadServer(targetUrl);
}

ipcMain.handle('get-server-url', () => readConfig().serverUrl || '');
ipcMain.handle('set-server-url', (_e, url) => {
  const clean = String(url || '').trim().replace(/\/$/, '');
  writeConfig({ serverUrl: clean });
  loadServer(clean);
  return true;
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
