import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const DESKTOP_DIR = path.dirname(__filename);
const ROOT_DIR = path.resolve(DESKTOP_DIR, '..');
const STAGING_DIR = path.join(DESKTOP_DIR, '.win-staging');
const APP_STAGING_DIR = path.join(STAGING_DIR, 'app');
const RELEASE_DIR = path.join(ROOT_DIR, 'release');
const PERSISTENT_RELEASE_DIR = path.join(DESKTOP_DIR, 'win-release');
const OUT_EXE = path.join(RELEASE_DIR, 'YRetro-Messenger-Windows-7-10-11.exe');
const OUT_UNINSTALL_EXE = path.join(RELEASE_DIR, 'YRetro-Messenger-Uninstall.exe');
const PERSISTENT_EXE = path.join(PERSISTENT_RELEASE_DIR, 'YRetro-Messenger-Windows-7-10-11.exe');
const PERSISTENT_UNINSTALL_EXE = path.join(PERSISTENT_RELEASE_DIR, 'YRetro-Messenger-Uninstall.exe');

const NSIS_DIR = '/root/.cache/electron-builder/nsis/nsis-3.0.4.1';
const MAKENSIS_BIN = path.join(NSIS_DIR, 'linux', 'makensis');

function createRetroSmileyIcoBuffer() {
  const size = 32;
  const headerSize = 40;
  const pixelBytes = size * size * 4;
  const maskBytes = size * (size / 8); // 128 bytes
  const imageSize = headerSize + pixelBytes + maskBytes;

  const iconDir = Buffer.alloc(6);
  iconDir.writeUInt16LE(0, 0);
  iconDir.writeUInt16LE(1, 2); // ICO
  iconDir.writeUInt16LE(1, 4); // 1 image

  const entry = Buffer.alloc(16);
  entry[0] = size;
  entry[1] = size;
  entry[2] = 0;
  entry[3] = 0;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(imageSize, 8);
  entry.writeUInt32LE(22, 12);

  const dib = Buffer.alloc(headerSize);
  dib.writeUInt32LE(headerSize, 0);
  dib.writeInt32LE(size, 4);
  dib.writeInt32LE(size * 2, 8); // color + AND mask
  dib.writeUInt16LE(1, 12);
  dib.writeUInt16LE(32, 14);
  dib.writeUInt32LE(0, 16);
  dib.writeUInt32LE(pixelBytes + maskBytes, 20);

  const pixels = Buffer.alloc(pixelBytes);
  for (let y = 0; y < size; y++) {
    // Bottom-up row order for BMP DIB inside ICO
    const dibRow = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const offset = (dibRow * size + x) * 4;
      const dx = x - 15.5;
      const dy = y - 15.5;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Rounded purple badge (#5e1b96), transparent corners
      let r = 94;
      let g = 27;
      let b = 150;
      let a = 255;

      const cornerX = Math.max(0, Math.abs(dx) - 10.5);
      const cornerY = Math.max(0, Math.abs(dy) - 10.5);
      if (Math.hypot(cornerX, cornerY) > 5.0) {
        a = 0;
        r = 0;
        g = 0;
        b = 0;
      } else if (dist <= 10.8 && dist >= 9.2) {
        r = 45;
        g = 10;
        b = 78;
      } else if (dist < 9.2) {
        r = 255;
        g = 212;
        b = 59;
        const leftEye = Math.hypot(x - 12.2, y - 13.0) <= 1.35;
        const rightEye = Math.hypot(x - 18.8, y - 13.0) <= 1.35;
        const smileDist = Math.abs(Math.hypot(dx, dy - 0.8) - 5.2);
        const inSmile = y >= 17 && y <= 22 && smileDist <= 0.95;
        if (leftEye || rightEye || inSmile) {
          r = 45;
          g = 10;
          b = 78;
        }
      }

      pixels[offset] = b;
      pixels[offset + 1] = g;
      pixels[offset + 2] = r;
      pixels[offset + 3] = a;
    }
  }

  const mask = Buffer.alloc(maskBytes, 0);
  return Buffer.concat([iconDir, entry, dib, pixels, mask]);
}

function main() {
  const distDir = path.join(ROOT_DIR, 'dist');
  const distServerDir = path.join(ROOT_DIR, 'dist-server');

  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error('Missing dist/index.html. Run `npm run build` first.');
  }
  if (!fs.existsSync(path.join(distServerDir, 'server.cjs'))) {
    throw new Error('Missing dist-server/server.cjs. Run `npm run build` first.');
  }
  if (!fs.existsSync(MAKENSIS_BIN)) {
    throw new Error(`NSIS compiler not found at ${MAKENSIS_BIN}`);
  }

  fs.rmSync(STAGING_DIR, { recursive: true, force: true });
  fs.mkdirSync(APP_STAGING_DIR, { recursive: true });
  fs.mkdirSync(RELEASE_DIR, { recursive: true });

  const icoBuffer = createRetroSmileyIcoBuffer();
  fs.writeFileSync(path.join(STAGING_DIR, 'yretro.ico'), icoBuffer);
  fs.writeFileSync(path.join(APP_STAGING_DIR, 'yretro.ico'), icoBuffer);

  fs.writeFileSync(
    path.join(APP_STAGING_DIR, 'package.json'),
    JSON.stringify(
      {
        name: 'yretro-messenger',
        version: '1.0.0',
        private: true,
        main: 'electron-main.cjs',
      },
      null,
      2,
    ),
  );

  fs.copyFileSync(
    path.join(DESKTOP_DIR, 'electron-main.cjs'),
    path.join(APP_STAGING_DIR, 'electron-main.cjs'),
  );
  fs.copyFileSync(
    path.join(DESKTOP_DIR, 'preload.cjs'),
    path.join(APP_STAGING_DIR, 'preload.cjs'),
  );
  fs.cpSync(distDir, path.join(APP_STAGING_DIR, 'dist'), { recursive: true });
  fs.cpSync(distServerDir, path.join(APP_STAGING_DIR, 'dist-server'), { recursive: true });

  const oldExe = path.join(RELEASE_DIR, 'YRetro-Messenger-Windows-7-10-11-x64.exe');
  if (fs.existsSync(oldExe)) {
    fs.rmSync(oldExe, { force: true });
  }

  execFileSync(MAKENSIS_BIN, ['-V2', path.join(DESKTOP_DIR, 'installer-win.nsi')], {
    cwd: DESKTOP_DIR,
    stdio: 'inherit',
    env: {
      ...process.env,
      NSISDIR: NSIS_DIR,
    },
  });

  execFileSync(MAKENSIS_BIN, ['-V2', path.join(DESKTOP_DIR, 'uninstaller-win.nsi')], {
    cwd: DESKTOP_DIR,
    stdio: 'inherit',
    env: {
      ...process.env,
      NSISDIR: NSIS_DIR,
    },
  });

  fs.rmSync(STAGING_DIR, { recursive: true, force: true });
  fs.mkdirSync(PERSISTENT_RELEASE_DIR, { recursive: true });
  fs.copyFileSync(OUT_EXE, PERSISTENT_EXE);
  fs.copyFileSync(OUT_UNINSTALL_EXE, PERSISTENT_UNINSTALL_EXE);

  for (const [label, exeFile] of [
    ['setup', PERSISTENT_EXE],
    ['uninstall', PERSISTENT_UNINSTALL_EXE],
  ]) {
    const buf = fs.readFileSync(exeFile);
    const magic = buf.subarray(0, 2).toString('ascii');
    const peOff = buf.readUInt32LE(0x3c);
    const peSig = buf.subarray(peOff, peOff + 4).toString('ascii');
    if (magic !== 'MZ' || !peSig.startsWith('PE')) {
      throw new Error(`Invalid PE output (${label}): magic=${magic}, peSig=${peSig}`);
    }
    console.log(
      `Built ${exeFile} (${(buf.length / (1024 * 1024)).toFixed(2)} MB, ${buf.length} bytes, header=${magic}/${peSig.slice(0, 2)})`,
    );
  }
}

main();
