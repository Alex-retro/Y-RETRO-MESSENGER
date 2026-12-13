import express, { Request, Response } from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import zlib from 'zlib';
import { WebSocketServer, WebSocket } from 'ws';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';
import { isValidYahooEmail, normalizeYahooEmail } from './src/utils/yahooValidation';

function resolveRootDir(): string {
  const currentFile =
    typeof __filename !== 'undefined' ? __filename : fileURLToPath(import.meta.url);
  const baseDir = path.dirname(currentFile);
  if (
    fs.existsSync(path.join(baseDir, 'package.json')) ||
    fs.existsSync(path.join(baseDir, 'index.html'))
  ) {
    return baseDir;
  }
  return path.resolve(baseDir, '..');
}

const ROOT_DIR = resolveRootDir();
const DEFAULT_PORT = Number(process.env.PORT || 3000);

function resolveDataDir(preferredDir?: string): string {
  const fallbackTmp = path.join(os.tmpdir(), 'yretro-data');
  const candidates = [
    preferredDir,
    process.env.YRETRO_DATA_DIR,
    path.join(ROOT_DIR, '.yretro-data'),
    fallbackTmp,
  ].filter((p): p is string => Boolean(p));

  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      return dir;
    } catch {
      // try next fallback directory
    }
  }
  fs.mkdirSync(fallbackTmp, { recursive: true });
  return fallbackTmp;
}

let DATA_DIR = resolveDataDir();
let SHARE_DIR = path.join(DATA_DIR, 'shares');
let STORE_FILE = path.join(DATA_DIR, 'store.json');
fs.mkdirSync(SHARE_DIR, { recursive: true });

interface StoredShareMeta {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  filePath: string;
  createdAt: number;
}

interface StoredUser {
  uid: string;
  yahooId: string;
  displayName: string;
  avatarId: string;
  presence: string;
  customStatus: string;
  customStatusEmoji: string;
  listeningTo: string;
  soundEnabled: boolean;
  yahooEmail?: string;
  passwordHash?: string;
  createdAt: number;
  updatedAt: number;
}

interface PublicUserProfile {
  uid: string;
  yahooId: string;
  displayName: string;
  avatarId: string;
  presence: string;
  customStatus: string;
  customStatusEmoji: string;
  listeningTo: string;
}

interface StoredContact {
  ownerId: string;
  contactUid: string;
  yahooId: string;
  nickname: string;
  group: 'Favoriți' | 'Prieteni' | 'Familie' | 'Colegi';
  favorite: boolean;
  createdAt: number;
  updatedAt: number;
}

interface StoredMessage {
  id: string;
  senderId: string;
  senderName: string;
  type: 'text' | 'buzz' | 'share_file' | 'share_link' | 'call_log';
  text: string;
  shareUrl?: string;
  shareName?: string;
  shareMime?: string;
  shareSize?: number;
  createdAt: { seconds: number; nanoseconds: number };
}

interface StoredSharedItem {
  id: string;
  ownerId: string;
  participants: string[];
  title: string;
  kind: 'file' | 'image' | 'link' | 'screen_snapshot';
  url: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: { seconds: number; nanoseconds: number };
}

interface PasswordResetEntry {
  uid: string;
  yahooEmail: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
  requestedAt: number;
}

interface StoreState {
  users: Record<string, StoredUser>;
  handles: Record<string, string>;
  emailIndex: Record<string, string>;
  contacts: Record<string, StoredContact[]>;
  conversations: Record<string, StoredMessage[]>;
  sharedItems: StoredSharedItem[];
  sessions: Record<string, string>;
  shareFiles: Record<string, StoredShareMeta>;
  passwordResets: Record<string, PasswordResetEntry>;
}

interface ClientSession {
  uid: string;
  user: PublicUserProfile;
}

const DEFAULT_STORE: StoreState = {
  users: {},
  handles: {},
  emailIndex: {},
  contacts: {},
  conversations: {},
  sharedItems: [],
  sessions: {},
  shareFiles: {},
  passwordResets: {},
};

function loadStore(): StoreState {
  try {
    if (!fs.existsSync(STORE_FILE)) {
      return { ...DEFAULT_STORE };
    }
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreState>;
    const users = parsed.users || {};
    const emailIndex: Record<string, string> = { ...(parsed.emailIndex || {}) };
    for (const u of Object.values(users)) {
      if (u?.yahooEmail && !emailIndex[u.yahooEmail]) {
        emailIndex[u.yahooEmail] = u.uid;
      }
    }
    return {
      users,
      handles: parsed.handles || {},
      emailIndex,
      contacts: parsed.contacts || {},
      conversations: parsed.conversations || {},
      sharedItems: Array.isArray(parsed.sharedItems) ? parsed.sharedItems : [],
      sessions: parsed.sessions || {},
      shareFiles: parsed.shareFiles || {},
      passwordResets: parsed.passwordResets || {},
    };
  } catch (err) {
    console.error('Failed to load persistent store, starting fresh:', err);
    return { ...DEFAULT_STORE };
  }
}

let store: StoreState = loadStore();

function initStoreAt(preferredDir?: string): void {
  DATA_DIR = resolveDataDir(preferredDir);
  SHARE_DIR = path.join(DATA_DIR, 'shares');
  STORE_FILE = path.join(DATA_DIR, 'store.json');
  fs.mkdirSync(SHARE_DIR, { recursive: true });
  store = loadStore();
}

function persistStore(): void {
  try {
    const tmpFile = `${STORE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpFile, STORE_FILE);
  } catch (err) {
    console.error('Failed to persist store:', err);
  }
}

function toPublicProfile(u: StoredUser, onlineOverride?: string): PublicUserProfile {
  return {
    uid: u.uid,
    yahooId: u.yahooId,
    displayName: u.displayName,
    avatarId: u.avatarId,
    presence: onlineOverride ?? u.presence,
    customStatus: u.customStatus,
    customStatusEmoji: u.customStatusEmoji,
    listeningTo: u.listeningTo,
  };
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 32);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

function nowTimestamp(): { seconds: number; nanoseconds: number } {
  const ms = Date.now();
  return {
    seconds: Math.floor(ms / 1000),
    nanoseconds: (ms % 1000) * 1_000_000,
  };
}

function conversationIdFor(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('__');
}

const SAFE_INLINE_IMAGES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const ALLOWED_GROUPS = new Set(['Favoriți', 'Prieteni', 'Familie', 'Colegi']);
const ALLOWED_PRESENCES = new Set(['available', 'brb', 'busy', 'phone', 'invisible', 'offline']);

function sanitizeFileName(raw: string): string {
  const base = path.basename(raw || 'fisier').replace(/[^a-zA-Z0-9._\-\s]/g, '_').trim();
  return base.slice(0, 120) || 'fisier';
}

function normalizeHandle(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9._-]/g, '');
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSmtpTransporter() {
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  if (!user || !pass) return null;
  const host = (process.env.SMTP_HOST || 'smtp.mail.yahoo.com').trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465;
  return {
    from: (process.env.SMTP_FROM || user).trim(),
    transporter: nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
      connectionTimeout: 12000,
      greetingTimeout: 12000,
      socketTimeout: 15000,
    }),
  };
}

// --- Pure Node.js ZIP Archive Builder (no external deps) ---
interface ZipEntryInput {
  name: string;
  data: Buffer;
  mode?: number;
}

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

function computeCrc32(buf: Buffer): number {
  const zlibAny = zlib as unknown as { crc32?: (data: Buffer) => number };
  if (typeof zlibAny.crc32 === 'function') {
    return zlibAny.crc32(buf) >>> 0;
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipBuffer(entries: ZipEntryInput[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    const cleanName = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    const nameBuf = Buffer.from(cleanName, 'utf8');
    const crc = computeCrc32(entry.data);
    const compressed = zlib.deflateRawSync(entry.data, { level: 6 });
    const useDeflate = compressed.length < entry.data.length;
    const payload = useDeflate ? compressed : entry.data;
    const method = useDeflate ? 8 : 0;

    // Local file header (30 bytes)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    // Central directory header (46 bytes)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE((3 << 8) | 20, 4); // Unix creator + v2.0
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(entry.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    const unixMode = entry.mode ?? (cleanName.endsWith('.sh') ? 0o100755 : 0o100644);
    centralHeader.writeUInt32LE((((unixMode & 0xffff) << 16) >>> 0), 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirSize = centralParts.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

function collectDirectoryEntries(
  absDir: string,
  zipPrefix: string,
  skipNames: Set<string>,
): ZipEntryInput[] {
  if (!fs.existsSync(absDir)) return [];
  const results: ZipEntryInput[] = [];
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    if (skipNames.has(entry.name)) continue;
    const fullPath = path.join(absDir, entry.name);
    const relName = `${zipPrefix}/${entry.name}`;
    if (entry.isDirectory()) {
      results.push(...collectDirectoryEntries(fullPath, relName, skipNames));
    } else if (entry.isFile()) {
      results.push({
        name: relName,
        data: fs.readFileSync(fullPath),
      });
    }
  }
  return results;
}

const userSockets = new Map<string, Set<WebSocket>>();
const socketSessions = new Map<WebSocket, ClientSession>();

function getVisibleOnlineUsers(): PublicUserProfile[] {
  const result: PublicUserProfile[] = [];
  const seen = new Set<string>();
  for (const session of socketSessions.values()) {
    if (!seen.has(session.uid) && session.user.presence !== 'invisible' && session.user.presence !== 'offline') {
      seen.add(session.uid);
      result.push(session.user);
    }
  }
  return result;
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastAll(payload: Record<string, unknown>, excludeUid?: string): void {
  const encoded = JSON.stringify(payload);
  for (const [ws, session] of socketSessions.entries()) {
    if (excludeUid && session.uid === excludeUid) continue;
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(encoded);
    }
  }
}

function sendToUser(uid: string, payload: Record<string, unknown>): void {
  const sockets = userSockets.get(uid);
  if (!sockets) return;
  const encoded = JSON.stringify(payload);
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(encoded);
    }
  }
}

function extractAuthUser(req: Request): StoredUser | null {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return null;
  const uid = store.sessions[token];
  if (!uid) return null;
  return store.users[uid] || null;
}

function requireAuth(req: Request, res: Response): StoredUser | null {
  const user = extractAuthUser(req);
  if (!user) {
    res.status(401).json({ error: 'Sesiune expirată sau neautentificată.' });
    return null;
  }
  return user;
}

export interface StartServerOptions {
  port?: number;
  host?: string;
  dataDir?: string;
  forceProduction?: boolean;
}

export async function startServer(
  options: StartServerOptions = {},
): Promise<{ server: http.Server; port: number }> {
  if (options.dataDir) {
    initStoreAt(options.dataDir);
  }

  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      onlineCount: getVisibleOnlineUsers().length,
      mode: 'standalone',
    });
  });

  // --- Standalone Local/Server Accounts with Valid Yahoo Recovery Email ---
  app.post('/api/auth/enter', (req, res) => {
    try {
      const body = req.body as {
        handle?: unknown;
        displayName?: unknown;
        yahooEmail?: unknown;
        password?: unknown;
        avatarId?: unknown;
      };

      const rawHandle = typeof body.handle === 'string' ? body.handle : '';
      const handle = normalizeHandle(rawHandle);
      if (!/^[a-z0-9._-]{2,32}$/.test(handle)) {
        res.status(400).json({
          error: 'ID-ul de utilizator trebuie să aibă între 2 și 32 de caractere (litere, cifre, ., _, -).',
        });
        return;
      }

      const rawEmail = typeof body.yahooEmail === 'string' ? body.yahooEmail : '';
      const yahooEmail = normalizeYahooEmail(rawEmail);
      if (!isValidYahooEmail(yahooEmail)) {
        res.status(400).json({
          error: 'Introdu un email Yahoo valid (ex: nume@yahoo.com, @yahoo.ro, @ymail.com).',
        });
        return;
      }

      const password = typeof body.password === 'string' ? body.password.trim() : '';
      if (password.length < 4) {
        res.status(400).json({
          error: 'Parola este obligatorie și trebuie să aibă cel puțin 4 caractere.',
        });
        return;
      }
      const rawDisplayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
      const avatarId =
        typeof body.avatarId === 'string' && body.avatarId.trim()
          ? body.avatarId.trim().slice(0, 64)
          : 'smiley';

      const existingUid = store.handles[handle];
      let user: StoredUser;
      let isNew = false;

      if (existingUid && store.users[existingUid]) {
        user = store.users[existingUid];
        if (user.passwordHash) {
          if (!verifyPassword(password, user.passwordHash)) {
            res.status(401).json({
              error: `Parolă incorectă pentru ID-ul "${handle}". Verifică parola sau reseteaz-o pe emailul Yahoo.`,
            });
            return;
          }
        } else {
          user.passwordHash = hashPassword(password);
        }

        if (user.yahooEmail) {
          if (user.yahooEmail !== yahooEmail) {
            res.status(401).json({
              error: 'Emailul Yahoo introdus nu corespunde acestui ID de utilizator.',
            });
            return;
          }
        } else {
          const emailOwner = store.emailIndex[yahooEmail];
          if (emailOwner && emailOwner !== user.uid) {
            res.status(409).json({
              error: 'Acest email Yahoo este deja asociat altui cont.',
            });
            return;
          }
          user.yahooEmail = yahooEmail;
          store.emailIndex[yahooEmail] = user.uid;
        }

        if (rawDisplayName) {
          user.displayName = rawDisplayName.slice(0, 60);
        }
        if (user.presence === 'offline') {
          user.presence = 'available';
        }
        user.updatedAt = Date.now();
      } else {
        const emailOwner = store.emailIndex[yahooEmail];
        if (emailOwner && store.users[emailOwner]) {
          res.status(409).json({
            error: 'Acest email Yahoo este deja folosit de alt ID. Folosește ID-ul tău sau recuperează parola.',
          });
          return;
        }

        isNew = true;
        const uid = crypto.randomUUID();
        const now = Date.now();
        user = {
          uid,
          yahooId: handle,
          displayName: (rawDisplayName || handle).slice(0, 60),
          avatarId,
          presence: 'available',
          customStatus: 'Salut! Sunt online pe Retro Messenger',
          customStatusEmoji: '😊',
          listeningTo: '',
          soundEnabled: true,
          yahooEmail,
          passwordHash: hashPassword(password),
          createdAt: now,
          updatedAt: now,
        };
        store.users[uid] = user;
        store.handles[handle] = uid;
        store.emailIndex[yahooEmail] = uid;
      }

      const token = crypto.randomBytes(24).toString('hex');
      store.sessions[token] = user.uid;
      persistStore();

      res.json({
        token,
        user: toPublicProfile(user),
        yahooEmail: user.yahooEmail || '',
        soundEnabled: user.soundEnabled,
        isNew,
      });
    } catch (err) {
      console.error('Auth enter error:', err);
      res.status(500).json({ error: 'Eroare la conectare.' });
    }
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    try {
      const body = req.body as {
        yahooEmail?: unknown;
        handle?: unknown;
      };
      const yahooEmail = normalizeYahooEmail(typeof body.yahooEmail === 'string' ? body.yahooEmail : '');
      if (!isValidYahooEmail(yahooEmail)) {
        res.status(400).json({
          error: 'Introdu un email Yahoo valid (ex: nume@yahoo.com, @yahoo.ro, @ymail.com).',
        });
        return;
      }

      const smtp = getSmtpTransporter();
      if (!smtp) {
        res.status(503).json({
          error:
            'Trimiterea codului prin Yahoo Mail necesită configurarea SMTP_USER și SMTP_PASS (Parolă de aplicație Yahoo) în Secrets.',
          smtpMissing: true,
        });
        return;
      }

      const existingReset = store.passwordResets[yahooEmail];
      if (existingReset && Date.now() - existingReset.requestedAt < 60_000) {
        res.status(429).json({
          error: 'Ai solicitat deja un cod recent. Așteaptă 60 de secunde înainte să ceri unul nou.',
        });
        return;
      }

      const targetUid = store.emailIndex[yahooEmail];
      const user = targetUid ? store.users[targetUid] : undefined;
      const requestedHandle =
        typeof body.handle === 'string' && body.handle.trim() ? normalizeHandle(body.handle) : '';

      if (!user || (requestedHandle && user.yahooId !== requestedHandle)) {
        res.json({
          ok: true,
          message:
            'Dacă există un cont asociat acestui email Yahoo, am trimis codul de resetare (valabil 10 minute).',
        });
        return;
      }

      const code = String(crypto.randomInt(100000, 1000000));
      store.passwordResets[yahooEmail] = {
        uid: user.uid,
        yahooEmail,
        codeHash: hashPassword(code),
        expiresAt: Date.now() + 10 * 60_000,
        attempts: 0,
        requestedAt: Date.now(),
      };
      persistStore();

      try {
        await smtp.transporter.sendMail({
          from: smtp.from,
          to: yahooEmail,
          subject: 'Cod resetare parolă — Y!Retro Messenger',
          text: [
            `Salut ${user.displayName} (@${user.yahooId}),`,
            '',
            `Codul tău de verificare pentru resetarea parolei în Y!Retro Messenger este: ${code}`,
            '',
            'Codul este valabil 10 minute. Dacă nu ai solicitat resetarea parolei, poți ignora acest mesaj.',
          ].join('\n'),
          html: `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:480px;margin:0 auto;padding:20px;border:1px solid #d1c9e0;border-radius:8px;">
            <h2 style="color:#5e1b96;margin:0 0 12px;">Y!Retro Messenger — Resetare parolă</h2>
            <p style="color:#334155;font-size:14px;">Salut <strong>${escapeHtml(user.displayName)}</strong> (@${escapeHtml(user.yahooId)}),</p>
            <p style="color:#334155;font-size:14px;">Codul tău de verificare pentru resetarea parolei este:</p>
            <div style="background:#f4f1fa;border:1px solid #b7a8d4;border-radius:6px;padding:14px;text-align:center;font-size:26px;font-weight:700;letter-spacing:6px;color:#3b0f63;margin:16px 0;">${code}</div>
            <p style="color:#64748b;font-size:12px;">Codul expiră în 10 minute. Dacă nu ai solicitat tu acest cod, ignoră mesajul.</p>
          </div>`,
        });
      } catch (mailErr) {
        console.error('Yahoo SMTP send error:', mailErr);
        delete store.passwordResets[yahooEmail];
        persistStore();
        res.status(502).json({
          error:
            'Nu s-a putut trimite emailul către Yahoo. Verifică SMTP_USER și SMTP_PASS (Parolă de aplicație Yahoo).',
        });
        return;
      }

      res.json({
        ok: true,
        message:
          'Dacă există un cont asociat acestui email Yahoo, am trimis codul de resetare (valabil 10 minute).',
      });
    } catch (err) {
      console.error('Forgot password error:', err);
      res.status(500).json({ error: 'Eroare la trimiterea codului de resetare.' });
    }
  });

  app.post('/api/auth/reset-password', (req, res) => {
    try {
      const body = req.body as {
        yahooEmail?: unknown;
        code?: unknown;
        newPassword?: unknown;
      };
      const yahooEmail = normalizeYahooEmail(typeof body.yahooEmail === 'string' ? body.yahooEmail : '');
      if (!isValidYahooEmail(yahooEmail)) {
        res.status(400).json({ error: 'Adresă de email Yahoo invalidă.' });
        return;
      }

      const code = typeof body.code === 'string' ? body.code.trim() : '';
      if (!/^\d{6}$/.test(code)) {
        res.status(400).json({ error: 'Codul de verificare trebuie să conțină exact 6 cifre.' });
        return;
      }

      const newPassword = typeof body.newPassword === 'string' ? body.newPassword.trim() : '';
      if (newPassword.length < 4) {
        res.status(400).json({ error: 'Noua parolă trebuie să aibă cel puțin 4 caractere.' });
        return;
      }

      const entry = store.passwordResets[yahooEmail];
      if (!entry || Date.now() > entry.expiresAt) {
        if (entry) {
          delete store.passwordResets[yahooEmail];
          persistStore();
        }
        res.status(400).json({ error: 'Codul a expirat sau este invalid. Solicită un cod nou.' });
        return;
      }

      if (entry.attempts >= 5) {
        delete store.passwordResets[yahooEmail];
        persistStore();
        res.status(429).json({ error: 'Prea multe încercări greșite. Solicită un cod nou pe email.' });
        return;
      }

      if (!verifyPassword(code, entry.codeHash)) {
        entry.attempts += 1;
        persistStore();
        res.status(400).json({ error: 'Cod de verificare incorect.' });
        return;
      }

      const user = store.users[entry.uid];
      if (!user) {
        delete store.passwordResets[yahooEmail];
        persistStore();
        res.status(404).json({ error: 'Contul nu mai există.' });
        return;
      }

      user.passwordHash = hashPassword(newPassword);
      user.updatedAt = Date.now();
      delete store.passwordResets[yahooEmail];

      for (const [tok, sessUid] of Object.entries(store.sessions)) {
        if (sessUid === user.uid) {
          delete store.sessions[tok];
        }
      }
      persistStore();

      res.json({
        ok: true,
        handle: user.yahooId,
        message: 'Parola a fost resetată cu succes! Te poți autentifica acum cu noua parolă.',
      });
    } catch (err) {
      console.error('Reset password error:', err);
      res.status(500).json({ error: 'Eroare la resetarea parolei.' });
    }
  });

  app.get('/api/auth/me', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    res.json({
      user: toPublicProfile(user),
      yahooEmail: user.yahooEmail || '',
      soundEnabled: user.soundEnabled,
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const user = extractAuthUser(req);
    if (token && store.sessions[token]) {
      delete store.sessions[token];
    }
    if (user) {
      user.presence = 'offline';
      user.updatedAt = Date.now();
      persistStore();
      broadcastAll(
        {
          type: 'presence:update',
          user: toPublicProfile(user, 'offline'),
          justLoggedOut: true,
        },
        user.uid,
      );
    }
    res.json({ ok: true });
  });

  app.patch('/api/profile', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;

    const body = req.body as Record<string, unknown>;

    if (typeof body.yahooId === 'string') {
      const nextHandle = normalizeHandle(body.yahooId);
      if (!/^[a-z0-9._-]{2,32}$/.test(nextHandle)) {
        res.status(400).json({
          error: 'ID-ul trebuie să aibă 2–32 caractere (litere mici, cifre, ., _, -).',
        });
        return;
      }
      const owner = store.handles[nextHandle];
      if (owner && owner !== user.uid) {
        res.status(409).json({ error: 'Acest ID este deja folosit de alt utilizator.' });
        return;
      }
      if (user.yahooId !== nextHandle) {
        delete store.handles[user.yahooId];
        store.handles[nextHandle] = user.uid;
        user.yahooId = nextHandle;
      }
    }

    if (typeof body.displayName === 'string' && body.displayName.trim()) {
      user.displayName = body.displayName.trim().slice(0, 60);
    }
    if (typeof body.avatarId === 'string' && body.avatarId.trim()) {
      user.avatarId = body.avatarId.trim().slice(0, 64);
    }
    if (typeof body.presence === 'string' && ALLOWED_PRESENCES.has(body.presence)) {
      user.presence = body.presence;
    }
    if (typeof body.customStatus === 'string') {
      user.customStatus = body.customStatus.slice(0, 120);
    }
    if (typeof body.customStatusEmoji === 'string') {
      user.customStatusEmoji = body.customStatusEmoji.slice(0, 16);
    }
    if (typeof body.listeningTo === 'string') {
      user.listeningTo = body.listeningTo.slice(0, 100);
    }
    if (typeof body.yahooEmail === 'string' && body.yahooEmail.trim()) {
      const nextEmail = normalizeYahooEmail(body.yahooEmail);
      if (!isValidYahooEmail(nextEmail)) {
        res.status(400).json({
          error: 'Introdu un email Yahoo valid (ex: nume@yahoo.com, @yahoo.ro, @ymail.com).',
        });
        return;
      }
      const owner = store.emailIndex[nextEmail];
      if (owner && owner !== user.uid) {
        res.status(409).json({ error: 'Acest email Yahoo este deja asociat altui cont.' });
        return;
      }
      if (user.yahooEmail && user.yahooEmail !== nextEmail) {
        delete store.emailIndex[user.yahooEmail];
      }
      user.yahooEmail = nextEmail;
      store.emailIndex[nextEmail] = user.uid;
    }
    if (typeof body.soundEnabled === 'boolean') {
      user.soundEnabled = body.soundEnabled;
    }
    user.updatedAt = Date.now();
    persistStore();

    const pub = toPublicProfile(user);
    const sockets = userSockets.get(user.uid);
    if (sockets) {
      for (const peerWs of sockets) {
        const s = socketSessions.get(peerWs);
        if (s) s.user = pub;
      }
    }

    broadcastAll(
      {
        type: 'presence:update',
        user: pub.presence === 'invisible' ? { ...pub, presence: 'offline' } : pub,
      },
      user.uid,
    );

    res.json({ user: pub, soundEnabled: user.soundEnabled });
  });

  app.get('/api/users/directory', (req, res) => {
    const me = requireAuth(req, res);
    if (!me) return;
    const onlineSet = new Set(getVisibleOnlineUsers().map((u) => u.uid));
    const list = Object.values(store.users)
      .filter((u) => u.uid !== me.uid)
      .map((u) => {
        const pub = toPublicProfile(u);
        if (!onlineSet.has(u.uid)) {
          return { ...pub, presence: 'offline' };
        }
        return pub;
      });
    res.json({ users: list });
  });

  // --- Contacts API ---
  app.get('/api/contacts', (req, res) => {
    const me = requireAuth(req, res);
    if (!me) return;
    const list = [...(store.contacts[me.uid] || [])].sort((a, b) =>
      a.nickname.localeCompare(b.nickname, 'ro'),
    );
    const profiles: Record<string, PublicUserProfile> = {};
    const onlineUsers = new Map(getVisibleOnlineUsers().map((u) => [u.uid, u]));
    for (const c of list) {
      const online = onlineUsers.get(c.contactUid);
      if (online) {
        profiles[c.contactUid] = online;
      } else if (store.users[c.contactUid]) {
        profiles[c.contactUid] = toPublicProfile(store.users[c.contactUid], 'offline');
      }
    }
    res.json({ contacts: list, profiles });
  });

  app.post('/api/contacts', (req, res) => {
    const me = requireAuth(req, res);
    if (!me) return;

    const body = req.body as {
      yahooId?: unknown;
      contactUid?: unknown;
      group?: unknown;
      nickname?: unknown;
    };

    let target: StoredUser | undefined;
    if (typeof body.contactUid === 'string' && store.users[body.contactUid]) {
      target = store.users[body.contactUid];
    } else if (typeof body.yahooId === 'string') {
      const handle = normalizeHandle(body.yahooId);
      const targetUid = store.handles[handle];
      if (targetUid) target = store.users[targetUid];
    }

    if (!target) {
      res.status(404).json({
        error: 'Nu există niciun utilizator cu acest ID pe server. Trimite-i linkul de invitație ca să intre!',
      });
      return;
    }

    if (target.uid === me.uid) {
      res.status(400).json({ error: 'Nu te poți adăuga pe tine însuți în lista de contacte.' });
      return;
    }

    const rawGroup = typeof body.group === 'string' ? body.group : 'Prieteni';
    const group = (ALLOWED_GROUPS.has(rawGroup) ? rawGroup : 'Prieteni') as StoredContact['group'];
    const nickname =
      typeof body.nickname === 'string' && body.nickname.trim()
        ? body.nickname.trim().slice(0, 60)
        : target.displayName;

    const existingList = store.contacts[me.uid] || [];
    const now = Date.now();
    const entry: StoredContact = {
      ownerId: me.uid,
      contactUid: target.uid,
      yahooId: target.yahooId,
      nickname,
      group,
      favorite: group === 'Favoriți',
      createdAt: now,
      updatedAt: now,
    };

    const idx = existingList.findIndex((c) => c.contactUid === target!.uid);
    if (idx >= 0) {
      entry.createdAt = existingList[idx].createdAt;
      existingList[idx] = entry;
    } else {
      existingList.push(entry);
    }
    store.contacts[me.uid] = existingList;
    persistStore();

    const isOnline = userSockets.has(target.uid);
    res.json({
      contact: entry,
      profile: toPublicProfile(target, isOnline ? undefined : 'offline'),
    });
  });

  app.delete('/api/contacts/:contactUid', (req, res) => {
    const me = requireAuth(req, res);
    if (!me) return;
    const contactUid = req.params.contactUid;
    store.contacts[me.uid] = (store.contacts[me.uid] || []).filter(
      (c) => c.contactUid !== contactUid,
    );
    persistStore();
    res.json({ ok: true });
  });

  // --- Conversations & Messages API ---
  app.get('/api/conversations/:peerUid/messages', (req, res) => {
    const me = requireAuth(req, res);
    if (!me) return;
    const peerUid = req.params.peerUid;
    const convId = conversationIdFor(me.uid, peerUid);
    const msgs = (store.conversations[convId] || []).slice(-120);
    res.json({ messages: msgs });
  });

  app.post('/api/conversations/:peerUid/messages', (req, res) => {
    const me = requireAuth(req, res);
    if (!me) return;
    const peerUid = req.params.peerUid;
    const body = req.body as {
      type?: unknown;
      text?: unknown;
      shareUrl?: unknown;
      shareName?: unknown;
      shareMime?: unknown;
      shareSize?: unknown;
    };

    const validTypes = new Set(['text', 'buzz', 'share_file', 'share_link', 'call_log']);
    const type = (
      typeof body.type === 'string' && validTypes.has(body.type) ? body.type : 'text'
    ) as StoredMessage['type'];
    const text = typeof body.text === 'string' ? body.text.slice(0, 2000) : '';
    if (!text) {
      res.status(400).json({ error: 'Mesajul nu poate fi gol.' });
      return;
    }

    const msg: StoredMessage = {
      id: crypto.randomBytes(10).toString('hex'),
      senderId: me.uid,
      senderName: me.displayName,
      type,
      text,
      shareUrl: typeof body.shareUrl === 'string' ? body.shareUrl.slice(0, 1000) : undefined,
      shareName: typeof body.shareName === 'string' ? body.shareName.slice(0, 200) : undefined,
      shareMime: typeof body.shareMime === 'string' ? body.shareMime.slice(0, 100) : undefined,
      shareSize: typeof body.shareSize === 'number' ? body.shareSize : undefined,
      createdAt: nowTimestamp(),
    };

    const convId = conversationIdFor(me.uid, peerUid);
    const list = store.conversations[convId] || [];
    list.push(msg);
    if (list.length > 300) {
      list.splice(0, list.length - 300);
    }
    store.conversations[convId] = list;
    persistStore();

    sendToUser(peerUid, {
      type: 'chat:message',
      conversationId: convId,
      fromUid: me.uid,
      message: msg,
    });
    sendToUser(me.uid, {
      type: 'chat:message',
      conversationId: convId,
      fromUid: me.uid,
      message: msg,
    });

    res.json({ message: msg });
  });

  // --- Shared Items Registry API ---
  app.get('/api/shares', (req, res) => {
    const me = requireAuth(req, res);
    if (!me) return;
    const items = store.sharedItems
      .filter((item) => item.ownerId === me.uid || item.participants.includes(me.uid))
      .sort((a, b) => b.createdAt.seconds - a.createdAt.seconds)
      .slice(0, 50);
    res.json({ items });
  });

  app.post('/api/shares', (req, res) => {
    const me = requireAuth(req, res);
    if (!me) return;
    const body = req.body as {
      peerUid?: unknown;
      title?: unknown;
      kind?: unknown;
      url?: unknown;
      mimeType?: unknown;
      sizeBytes?: unknown;
    };

    const peerUid = typeof body.peerUid === 'string' ? body.peerUid : '';
    const title = typeof body.title === 'string' ? body.title.slice(0, 200) : 'Partajare';
    const url = typeof body.url === 'string' ? body.url.slice(0, 1000) : '';
    if (!url) {
      res.status(400).json({ error: 'URL lipsă.' });
      return;
    }

    const allowedKinds = new Set(['file', 'image', 'link', 'screen_snapshot']);
    const kind = (
      typeof body.kind === 'string' && allowedKinds.has(body.kind) ? body.kind : 'file'
    ) as StoredSharedItem['kind'];

    const item: StoredSharedItem = {
      id: crypto.randomBytes(10).toString('hex'),
      ownerId: me.uid,
      participants: Array.from(new Set([me.uid, ...(peerUid ? [peerUid] : [])])),
      title,
      kind,
      url,
      mimeType: typeof body.mimeType === 'string' ? body.mimeType.slice(0, 100) : 'application/octet-stream',
      sizeBytes: typeof body.sizeBytes === 'number' && body.sizeBytes >= 0 ? body.sizeBytes : 0,
      createdAt: nowTimestamp(),
    };

    store.sharedItems.unshift(item);
    if (store.sharedItems.length > 200) {
      store.sharedItems.length = 200;
    }
    persistStore();

    for (const uid of item.participants) {
      sendToUser(uid, { type: 'shares:update' });
    }

    res.json({ item });
  });

  app.delete('/api/shares/:id', (req, res) => {
    const me = requireAuth(req, res);
    if (!me) return;
    const id = req.params.id;
    const target = store.sharedItems.find((s) => s.id === id);
    if (!target) {
      res.status(404).json({ error: 'Element negăsit.' });
      return;
    }
    if (target.ownerId !== me.uid) {
      res.status(403).json({ error: 'Doar autorul poate șterge acest element.' });
      return;
    }
    store.sharedItems = store.sharedItems.filter((s) => s.id !== id);
    persistStore();
    for (const uid of target.participants) {
      sendToUser(uid, { type: 'shares:update' });
    }
    res.json({ ok: true });
  });

  // --- Direct Windows EXE Download + Uninstaller + Launchers + ZIP Bundles (Windows 7 / 10 / 11 & Linux Only) ---
  app.get('/api/desktop-exe/:target', (req, res) => {
    const target = req.params.target;
    if (target !== 'win' && target !== 'uninstall') {
      res.status(404).type('text/plain').send(
        'Executabilul .exe este disponibil strict pentru Windows 7, Windows 10 și Windows 11.',
      );
      return;
    }

    const fileNameOnDisk =
      target === 'uninstall'
        ? 'YRetro-Messenger-Uninstall.exe'
        : 'YRetro-Messenger-Windows-7-10-11.exe';
    const downloadName =
      target === 'uninstall'
        ? 'YRetro-Messenger-Uninstall.exe'
        : 'YRetro-Messenger-Setup.exe';
    const minBytes = target === 'uninstall' ? 30_000 : 500_000;

    const candidates = [
      path.join(ROOT_DIR, 'desktop', 'win-release', fileNameOnDisk),
      path.join(ROOT_DIR, 'release', fileNameOnDisk),
    ];
    const exePath = candidates.find((p) => {
      if (!fs.existsSync(p)) return false;
      const s = fs.statSync(p);
      return s.isFile() && s.size >= minBytes;
    });

    if (!exePath) {
      res.status(503).type('text/plain').send(
        'Fișierul .exe nu este disponibil momentan pe server.',
      );
      return;
    }

    const stat = fs.statSync(exePath);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'application/vnd.microsoft.portable-executable');
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${downloadName}"`,
    );
    fs.createReadStream(exePath).pipe(res);
  });

  app.get('/api/desktop-launcher/:target', (req, res) => {
    const target = req.params.target;
    const launchers: Record<string, { file: string; downloadName: string; mime: string }> = {
      win: {
        file: path.join(ROOT_DIR, 'scripts', 'launch-windows.bat'),
        downloadName: 'yretro-messenger-windows.bat',
        mime: 'text/plain; charset=utf-8',
      },
      linux: {
        file: path.join(ROOT_DIR, 'scripts', 'launch-linux.sh'),
        downloadName: 'yretro-messenger-linux.sh',
        mime: 'text/x-shellscript; charset=utf-8',
      },
    };

    const entry = launchers[target];
    if (!entry || !fs.existsSync(entry.file)) {
      res.status(404).json({
        error: 'Launcher nesuportat. Aplicația rulează strict pe Windows 7, Windows 10, Windows 11 și Linux.',
      });
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', entry.mime);
    res.setHeader('Content-Disposition', `attachment; filename="${entry.downloadName}"`);
    fs.createReadStream(entry.file).pipe(res);
  });

  app.get('/api/desktop-bundle/:target', (req, res) => {
    const target = req.params.target;
    if (target !== 'win' && target !== 'linux') {
      res.status(404).json({
        error: 'Sistem nesuportat. Pachetul desktop este disponibil strict pentru Windows 7, Windows 10, Windows 11 și Linux.',
      });
      return;
    }

    try {
      const skip = new Set(['node_modules', '.git', 'release', '.yretro-data']);
      const entries: ZipEntryInput[] = [];

      const rootFiles = ['package.json', 'index.html', 'vite.config.ts', 'tsconfig.json', 'server.ts'];
      for (const fileName of rootFiles) {
        const fullPath = path.join(ROOT_DIR, fileName);
        if (fs.existsSync(fullPath)) {
          entries.push({ name: fileName, data: fs.readFileSync(fullPath) });
        }
      }

      entries.push(...collectDirectoryEntries(path.join(ROOT_DIR, 'src'), 'src', skip));
      entries.push(...collectDirectoryEntries(path.join(ROOT_DIR, 'desktop'), 'desktop', skip));
      entries.push(...collectDirectoryEntries(path.join(ROOT_DIR, 'scripts'), 'scripts', skip));
      entries.push(...collectDirectoryEntries(path.join(ROOT_DIR, 'dist'), 'dist', skip));
      entries.push(...collectDirectoryEntries(path.join(ROOT_DIR, 'dist-server'), 'dist-server', skip));

      if (target === 'win') {
        entries.push({
          name: 'PORNESTE-WINDOWS-7-10-11.bat',
          data: Buffer.from('@echo off\r\ncall "%~dp0scripts\\launch-windows.bat"\r\n', 'utf8'),
        });
        entries.push({
          name: 'CITESTE-MA.txt',
          data: Buffer.from(
            [
              'Y!Retro Messenger — Pachet Desktop Nativ (strict Windows 7, 10 si 11)',
              '=====================================================================',
              '',
              '1. Dezarhiveaza tot continutul acestui fisier ZIP intr-un folder.',
              '2. Da dublu-click pe: PORNESTE-WINDOWS-7-10-11.bat',
              '   - Scriptul verifica automat ca folosesti Windows 7, Windows 10 sau Windows 11.',
              '   - Instalerul pregateste automat runtime-ul Electron 22 (compatibil Windows 7 SP1).',
              '   - Nu ai nevoie de cont Google sau cont Yahoo pentru conectare!',
              '',
              'Optional, pentru a genera kit .exe / portabil:',
              '   npm run desktop:build:win7   (Windows 7 32-bit & 64-bit)',
              '   npm run desktop:build:win    (Windows 10 & Windows 11)',
              '',
            ].join('\r\n'),
            'utf8',
          ),
        });
      } else {
        entries.push({
          name: 'PORNESTE-LINUX.sh',
          mode: 0o100755,
          data: Buffer.from('#!/usr/bin/env bash\nexec "$(dirname "$0")/scripts/launch-linux.sh"\n', 'utf8'),
        });
        entries.push({
          name: 'CITESTE-MA.txt',
          data: Buffer.from(
            [
              'Y!Retro Messenger — Pachet Desktop Nativ (strict Linux)',
              '======================================================',
              '',
              '1. Dezarhiveaza acest fisier ZIP intr-un folder.',
              '2. Ruleaza in terminal:',
              '     chmod +x PORNESTE-LINUX.sh scripts/launch-linux.sh && ./PORNESTE-LINUX.sh',
              '   - Nu ai nevoie de cont Google sau cont Yahoo pentru conectare!',
              '',
              'Optional, pentru a genera pachet AppImage / .deb / .tar.gz:',
              '   npm run desktop:build:linux',
              '',
            ].join('\n'),
            'utf8',
          ),
        });
      }

      const zipBuf = buildZipBuffer(entries);
      const downloadName =
        target === 'win'
          ? 'YRetro-Messenger-Windows-7-10-11.zip'
          : 'YRetro-Messenger-Linux.zip';

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Length', String(zipBuf.length));
      res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
      res.send(zipBuf);
    } catch (err) {
      console.error('Desktop bundle generation failed:', err);
      res.status(500).json({ error: 'Eroare la generarea pachetului desktop ZIP.' });
    }
  });

  // --- File Upload & Download Sharing ---
  app.post('/api/share', (req, res) => {
    try {
      const body = req.body as {
        fileName?: unknown;
        mimeType?: unknown;
        dataBase64?: unknown;
      };

      if (typeof body.dataBase64 !== 'string' || typeof body.fileName !== 'string') {
        res.status(400).json({ error: 'Date invalide pentru partajare.' });
        return;
      }

      const cleanBase64 = body.dataBase64.includes(',')
        ? body.dataBase64.split(',')[1] || ''
        : body.dataBase64;
      const buffer = Buffer.from(cleanBase64, 'base64');

      if (buffer.length === 0 || buffer.length > 7 * 1024 * 1024) {
        res.status(413).json({ error: 'Fișierul trebuie să aibă maximum 7 MB.' });
        return;
      }

      const id = crypto.randomBytes(12).toString('hex');
      const fileName = sanitizeFileName(body.fileName);
      const mimeType =
        typeof body.mimeType === 'string' && body.mimeType.length <= 100
          ? body.mimeType
          : 'application/octet-stream';
      const filePath = path.join(SHARE_DIR, id);

      fs.writeFileSync(filePath, buffer);
      const meta: StoredShareMeta = {
        id,
        fileName,
        mimeType,
        sizeBytes: buffer.length,
        filePath,
        createdAt: Date.now(),
      };
      store.shareFiles[id] = meta;
      persistStore();

      res.json({
        id,
        url: `/api/share/${id}`,
        fileName,
        mimeType,
        sizeBytes: buffer.length,
      });
    } catch (err) {
      console.error('Share upload failed:', err);
      res.status(500).json({ error: 'Eroare la încărcarea fișierului.' });
    }
  });

  app.get('/api/share/:id', (req, res) => {
    const id = req.params.id;
    if (!/^[a-f0-9]{24}$/.test(id)) {
      res.status(400).send('ID invalid');
      return;
    }
    const meta = store.shareFiles[id];
    if (!meta || !fs.existsSync(meta.filePath)) {
      res.status(404).send('Fișierul partajat nu mai este disponibil.');
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    const isSafeInline = SAFE_INLINE_IMAGES.has(meta.mimeType);
    res.setHeader('Content-Type', isSafeInline ? meta.mimeType : 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `${isSafeInline ? 'inline' : 'attachment'}; filename="${meta.fileName.replace(/"/g, '')}"`,
    );
    fs.createReadStream(meta.filePath).pipe(res);
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket) => {
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
        const type = typeof msg.type === 'string' ? msg.type : '';

        if (type === 'auth') {
          const token = typeof msg.token === 'string' ? msg.token.trim() : '';
          const uid = token ? store.sessions[token] : undefined;
          const storedUser = uid ? store.users[uid] : undefined;
          if (!uid || !storedUser) return;

          const userState = toPublicProfile(storedUser);
          const existingSockets = userSockets.get(uid) ?? new Set<WebSocket>();
          const wasOffline = existingSockets.size === 0;
          existingSockets.add(ws);
          userSockets.set(uid, existingSockets);
          socketSessions.set(ws, { uid, user: userState });

          sendJson(ws, {
            type: 'presence:snapshot',
            users: getVisibleOnlineUsers(),
          });

          if (userState.presence !== 'invisible') {
            broadcastAll(
              {
                type: 'presence:update',
                user: userState,
                justLoggedIn: wasOffline,
              },
              uid,
            );
          }
          return;
        }

        const session = socketSessions.get(ws);
        if (!session) return;

        if (type === 'presence:set') {
          const prevPresence = session.user.presence;
          const stored = store.users[session.uid];
          if (stored) {
            if (typeof msg.displayName === 'string' && msg.displayName.trim()) {
              stored.displayName = msg.displayName.trim().slice(0, 60);
            }
            if (typeof msg.avatarId === 'string' && msg.avatarId.trim()) {
              stored.avatarId = msg.avatarId.trim().slice(0, 64);
            }
            if (typeof msg.presence === 'string' && ALLOWED_PRESENCES.has(msg.presence)) {
              stored.presence = msg.presence;
            }
            if (typeof msg.customStatus === 'string') {
              stored.customStatus = msg.customStatus.slice(0, 120);
            }
            if (typeof msg.customStatusEmoji === 'string') {
              stored.customStatusEmoji = msg.customStatusEmoji.slice(0, 16);
            }
            if (typeof msg.listeningTo === 'string') {
              stored.listeningTo = msg.listeningTo.slice(0, 100);
            }
            stored.updatedAt = Date.now();
            persistStore();
            session.user = toPublicProfile(stored);
          }

          const sockets = userSockets.get(session.uid);
          if (sockets) {
            for (const peerWs of sockets) {
              const peerSession = socketSessions.get(peerWs);
              if (peerSession) peerSession.user = session.user;
            }
          }

          const broadcastState: PublicUserProfile =
            session.user.presence === 'invisible'
              ? { ...session.user, presence: 'offline' }
              : session.user;

          broadcastAll(
            {
              type: 'presence:update',
              user: broadcastState,
              justLoggedIn: prevPresence === 'invisible' && session.user.presence !== 'invisible',
              justLoggedOut: prevPresence !== 'invisible' && session.user.presence === 'invisible',
            },
            session.uid,
          );
          return;
        }

        const toUid = typeof msg.toUid === 'string' ? msg.toUid.slice(0, 128) : '';
        if (!toUid) return;

        const relayedEvents = new Set([
          'chat:typing',
          'chat:buzz',
          'chat:ping',
          'call:invite',
          'call:accept',
          'call:reject',
          'call:hangup',
          'call:screen-state',
          'webrtc:offer',
          'webrtc:answer',
          'webrtc:ice',
        ]);

        if (relayedEvents.has(type)) {
          sendToUser(toUid, {
            ...msg,
            fromUid: session.uid,
            fromUser: session.user,
          });
        }
      } catch (err) {
        console.error('WS message error:', err);
      }
    });

    ws.on('close', () => {
      const session = socketSessions.get(ws);
      socketSessions.delete(ws);
      if (!session) return;

      const sockets = userSockets.get(session.uid);
      if (sockets) {
        sockets.delete(ws);
        if (sockets.size === 0) {
          userSockets.delete(session.uid);
          if (session.user.presence !== 'invisible') {
            broadcastAll(
              {
                type: 'presence:update',
                user: { ...session.user, presence: 'offline' },
                justLoggedOut: true,
              },
              session.uid,
            );
          }
        }
      }
    });
  });

  const isProduction = options.forceProduction || process.env.NODE_ENV === 'production';
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-store');
        }
      },
    }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const requestedPort = options.port ?? DEFAULT_PORT;
  const host = options.host ?? '0.0.0.0';

  const actualPort = await new Promise<number>((resolve, reject) => {
    const onInitialError = (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE' && requestedPort !== 0) {
        server.listen(0, host, () => {
          const addr = server.address();
          resolve(typeof addr === 'object' && addr ? addr.port : requestedPort);
        });
      } else {
        reject(err);
      }
    };
    server.once('error', onInitialError);
    server.listen(requestedPort, host, () => {
      server.removeListener('error', onInitialError);
      const addr = server.address();
      resolve(typeof addr === 'object' && addr ? addr.port : requestedPort);
    });
  });

  console.log(`Y!Retro Messenger server listening on port ${actualPort} (data: ${DATA_DIR})`);
  return { server, port: actualPort };
}

if (process.env.YRETRO_EMBEDDED !== '1') {
  startServer().catch((err) => {
    console.error('Fatal server error:', err);
    process.exit(1);
  });
}
