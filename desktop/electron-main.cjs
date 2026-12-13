const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  dialog,
  desktopCapturer,
  session,
  nativeImage,
  Notification,
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const zlib = require('zlib');
const http = require('http');
const { spawn } = require('child_process');

function appendLog(line) {
  try {
    const logDir = app.isReady() ? app.getPath('userData') : os.tmpdir();
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(
      path.join(logDir, 'yretro-desktop.log'),
      `[${new Date().toISOString()}] ${line}\n`,
    );
  } catch {
    // ignore logging failure
  }
}

process.on('uncaughtException', (err) => {
  appendLog(`uncaughtException: ${err && err.stack ? err.stack : String(err)}`);
  if (app.isReady()) {
    dialog.showErrorBox('Eroare Y!Retro Messenger', String(err && err.message ? err.message : err));
  }
});

process.on('unhandledRejection', (reason) => {
  appendLog(`unhandledRejection: ${String(reason)}`);
});

function validateSupportedOs() {
  const platform = process.platform;
  const release = os.release();

  if (platform === 'linux') {
    return { ok: true, id: 'linux', label: `Linux (${os.arch()})` };
  }

  if (platform === 'win32') {
    const [major = 0, minor = 0, build = 0] = release
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0);

    if (major === 6 && minor === 1) {
      return { ok: true, id: 'win7', label: 'Windows 7' };
    }
    if (major === 10 && build >= 22000) {
      return { ok: true, id: 'win11', label: 'Windows 11' };
    }
    if (major === 10) {
      return { ok: true, id: 'win10', label: 'Windows 10' };
    }
  }

  return {
    ok: false,
    id: platform,
    label: `Sistem nesuportat (${platform} ${release}). Y!Retro Messenger rulează strict pe Windows 7, Windows 10, Windows 11 și Linux.`,
  };
}

const osCheck = validateSupportedOs();

// Allow startup & notification retro sounds without requiring a prior click
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// Windows 7 SP1 compatibility: prevent GPU/DWM crashes on older drivers
if (osCheck.id === 'win7') {
  app.commandLine.appendSwitch('disable-gpu-sandbox');
  app.disableHardwareAcceleration();
}

// Pure Node 32x32 RGBA PNG generator (Windows Tray & Window icons require PNG/ICO, never SVG)
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createRetroSmileyPngBuffer() {
  const size = 32;
  const raw = Buffer.alloc(size * (1 + size * 4));

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      const dx = x - 15.5;
      const dy = y - 15.5;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Purple rounded background (#5e1b96)
      let r = 94;
      let g = 27;
      let b = 150;
      const a = 255;

      // Smiley yellow circle (#ffd43b) with dark purple outline
      if (dist <= 10.8 && dist >= 9.2) {
        r = 45;
        g = 10;
        b = 78;
      } else if (dist < 9.2) {
        r = 255;
        g = 212;
        b = 59;
        // Eyes
        const leftEye = Math.hypot(x - 12.2, y - 13.0) <= 1.35;
        const rightEye = Math.hypot(x - 18.8, y - 13.0) <= 1.35;
        // Smile arc
        const smileDist = Math.abs(Math.hypot(dx, dy - 0.8) - 5.2);
        const inSmile = y >= 17 && y <= 22 && smileDist <= 0.95;
        if (leftEye || rightEye || inSmile) {
          r = 45;
          g = 10;
          b = 78;
        }
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', idat),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

let APP_URL = process.env.YRETRO_URL || '';
let mainWindow = null;
let tray = null;
let embeddedServer = null;
let isQuitting = false;
let appIcon = null;

function waitForExternalServer(url, retries = 30) {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    const ping = () => {
      attempts += 1;
      const req = http.get(`${url}/api/health`, (res) => {
        res.resume();
        if (res.statusCode === 200) {
          resolve();
        } else if (attempts < retries) {
          setTimeout(ping, 300);
        } else {
          reject(new Error('Server health check failed'));
        }
      });
      req.on('error', () => {
        if (attempts < retries) {
          setTimeout(ping, 300);
        } else {
          reject(new Error('External server did not respond in time'));
        }
      });
    };
    ping();
  });
}

function resolveAppRoot() {
  const candidates = [
    __dirname,
    process.resourcesPath ? path.join(process.resourcesPath, 'app') : '',
    path.resolve(__dirname, '..'),
  ].filter(Boolean);

  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'dist-server', 'server.cjs'))) {
      return dir;
    }
  }

  return app.isPackaged
    ? path.join(process.resourcesPath, 'app')
    : path.resolve(__dirname, '..');
}

async function ensureLocalServerRunning() {
  if (process.env.YRETRO_EXTERNAL_SERVER === 'true' && APP_URL) {
    await waitForExternalServer(APP_URL, 30);
    return;
  }

  const rootDir = resolveAppRoot();
  const bundledServer = path.join(rootDir, 'dist-server', 'server.cjs');
  appendLog(`Starting embedded server from: ${bundledServer} (exists=${fs.existsSync(bundledServer)})`);

  if (!fs.existsSync(bundledServer)) {
    throw new Error(`Serverul integrat lipsește: ${bundledServer}`);
  }

  process.env.YRETRO_EMBEDDED = '1';
  process.env.NODE_ENV = 'production';
  process.env.YRETRO_DATA_DIR = app.getPath('userData');

  const { startServer } = require(bundledServer);
  const started = await startServer({
    port: Number(process.env.YRETRO_PORT || 3000),
    host: '127.0.0.1',
    dataDir: app.getPath('userData'),
    forceProduction: true,
  });

  embeddedServer = started.server;
  APP_URL = `http://127.0.0.1:${started.port}`;
  appendLog(`Embedded server listening at ${APP_URL}`);
}

function getAppIcon() {
  if (!appIcon) {
    appIcon = nativeImage.createFromBuffer(createRetroSmileyPngBuffer());
  }
  return appIcon;
}

async function performAppUninstall() {
  const result = await dialog.showMessageBox(mainWindow || undefined, {
    type: 'question',
    buttons: ['Dezinstalează', 'Anulează'],
    defaultId: 1,
    cancelId: 1,
    title: 'Dezinstalare Y!Retro Messenger',
    message: 'Sigur dorești să dezinstalezi Y!Retro Messenger?',
    detail: 'Vor fi eliminate aplicația, scurtăturile și datele locale de pe acest calculator.',
  });

  if (result.response !== 0) {
    return false;
  }

  isQuitting = true;

  if (process.platform === 'win32') {
    const execDir = path.dirname(process.execPath);
    const uninstallExe = path.join(execDir, 'Uninstall.exe');
    if (fs.existsSync(uninstallExe)) {
      spawn(uninstallExe, [], { detached: true, stdio: 'ignore' }).unref();
    } else {
      const localAppData = process.env.LOCALAPPDATA || '';
      const appData = process.env.APPDATA || '';
      const desktopLnk = path.join(os.homedir(), 'Desktop', 'Y!Retro Messenger.lnk');
      const startMenuDir = path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Y!Retro Messenger');
      const installDir = path.join(localAppData, 'YRetroMessenger');
      const cmdScript = [
        'ping -n 2 127.0.0.1 >nul',
        `if exist "${desktopLnk}" del /f /q "${desktopLnk}"`,
        `if exist "${startMenuDir}" rmdir /s /q "${startMenuDir}"`,
        `if exist "${installDir}" rmdir /s /q "${installDir}"`,
      ].join(' & ');
      spawn('cmd.exe', ['/c', cmdScript], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }).unref();
    }
    app.quit();
    return true;
  }

  if (process.platform === 'linux') {
    try {
      const desktopEntry = path.join(os.homedir(), '.local', 'share', 'applications', 'yretro-messenger.desktop');
      if (fs.existsSync(desktopEntry)) {
        fs.rmSync(desktopEntry, { force: true });
      }
      const userDataDir = app.getPath('userData');
      if (userDataDir && fs.existsSync(userDataDir)) {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      }
    } catch {
      // ignore cleanup failures on Linux
    }
    app.quit();
    return true;
  }

  return false;
}

function createTray() {
  try {
    const img = getAppIcon();
    tray = new Tray(img);
    tray.setToolTip(`Y!Retro Messenger (${osCheck.label})`);

    const buildMenu = (statusLabel = 'Disponibil') =>
      Menu.buildFromTemplate([
        {
          label: `Y!Retro Messenger — ${statusLabel}`,
          enabled: false,
        },
        { type: 'separator' },
        {
          label: 'Deschide fereastra',
          click: () => {
            if (mainWindow) {
              mainWindow.show();
              mainWindow.focus();
            }
          },
        },
        {
          label: 'Dezinstalează aplicația...',
          click: () => {
            void performAppUninstall();
          },
        },
        {
          label: 'Ieșire completă',
          click: () => {
            isQuitting = true;
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('yretro:app-exit');
              setTimeout(() => app.quit(), 480);
            } else {
              app.quit();
            }
          },
        },
      ]);

    tray.setContextMenu(buildMenu());
    tray.on('double-click', () => {
      if (mainWindow) {
        mainWindow.show();
        mainWindow.focus();
      }
    });

    ipcMain.on('yretro:presence', (_event, statusLabel) => {
      if (tray && typeof statusLabel === 'string') {
        tray.setToolTip(`Y!Retro Messenger — ${statusLabel}`);
        tray.setContextMenu(buildMenu(statusLabel));
      }
    });
  } catch (err) {
    appendLog(`Tray init warning: ${String(err)}`);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 920,
    minHeight: 620,
    show: true,
    title: `Y!Retro Messenger (${osCheck.label})`,
    icon: getAppIcon(),
    autoHideMenuBar: true,
    backgroundColor: '#1d1631',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  // Enable native desktop screen capture for Partajare Ecran on Windows 7/10/11 & Linux
  session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => {
    desktopCapturer
      .getSources({ types: ['screen', 'window'] })
      .then((sources) => {
        callback({ video: sources[0] });
      })
      .catch(() => callback({}));
  });

  mainWindow.webContents.on('did-fail-load', (_e, code, desc) => {
    appendLog(`did-fail-load (${code}): ${desc}`);
    dialog.showErrorBox(
      'Eroare încărcare interfață',
      `Nu s-a putut încărca aplicația (${code}: ${desc}).`,
    );
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  void mainWindow.loadURL(APP_URL);
}

if (process.platform === 'win32') {
  app.setAppUserModelId('ro.yretro.messenger');
}

app.whenReady().then(async () => {
  appendLog(`App ready on ${process.platform} ${os.release()} (${os.arch()})`);
  if (!osCheck.ok) {
    dialog.showErrorBox('Sistem de operare incompatibil', osCheck.label);
    app.quit();
    return;
  }

  // Native BUZZ! window shake on Windows 7, 10, 11 & Linux
  ipcMain.on('yretro:buzz', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.flashFrame(true);

    const [origX, origY] = mainWindow.getPosition();
    const offsets = [
      [-10, -6],
      [10, 6],
      [-10, 5],
      [10, -5],
      [-7, -4],
      [7, 4],
      [-4, 2],
      [0, 0],
    ];
    offsets.forEach(([dx, dy], idx) => {
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setPosition(origX + dx, origY + dy);
        }
      }, idx * 45);
    });
  });

  ipcMain.on('yretro:flash', (_event, payload) => {
    if (!mainWindow) return;
    if (!mainWindow.isFocused()) {
      mainWindow.flashFrame(true);
      if (Notification.isSupported() && payload && payload.title) {
        new Notification({
          title: String(payload.title).slice(0, 80),
          body: String(payload.body || '').slice(0, 160),
        }).show();
      }
    }
  });

  ipcMain.handle('yretro:uninstall', () => performAppUninstall());

  ipcMain.handle('yretro:os-info', () => ({
    isDesktop: true,
    platform: osCheck.id,
    osLabel: osCheck.label,
    arch: os.arch(),
    release: os.release(),
  }));

  try {
    await session.defaultSession.clearCache();
    await ensureLocalServerRunning();
    createTray();
    createWindow();
  } catch (err) {
    appendLog(`Startup failed: ${err && err.stack ? err.stack : String(err)}`);
    dialog.showErrorBox(
      'Eroare pornire Y!Retro Messenger',
      err instanceof Error ? err.message : 'Nu s-a putut porni serverul local.',
    );
    app.quit();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  if (embeddedServer) {
    try {
      embeddedServer.close();
    } catch {
      // ignore close errors
    }
    embeddedServer = null;
  }
});

app.on('window-all-closed', () => {
  if (isQuitting) {
    app.quit();
  }
});
