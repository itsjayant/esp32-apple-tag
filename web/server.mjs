import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 8080);
const DIST_DIR = path.join(__dirname, 'dist');
const SESSION_COOKIE = 'tagradar_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function resolveDataDir() {
  const candidates = [process.env.DATA_DIR, '/data', path.join(__dirname, '.data'), '/tmp/tagradar-data'].filter(Boolean);
  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      return dir;
    } catch {
      // try next writable location
    }
  }
  throw new Error('No writable data directory found.');
}

function loadOrCreateMasterKey(dataDir) {
  if (process.env.APP_SECRET && process.env.APP_SECRET.trim().length >= 16) {
    return crypto.createHash('sha256').update(process.env.APP_SECRET.trim()).digest();
  }
  const secretPath = path.join(dataDir, '.vault_secret');
  if (fs.existsSync(secretPath)) {
    const hex = fs.readFileSync(secretPath, 'utf8').trim();
    if (hex.length === 64) return Buffer.from(hex, 'hex');
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(secretPath, key.toString('hex'), { mode: 0o600 });
  return key;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function sha256Hex(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

function encryptVault(obj, masterKey) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', masterKey, iv);
  const plaintext = Buffer.from(JSON.stringify(obj), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    v: 1,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: encrypted.toString('base64'),
  });
}

function decryptVault(blobStr, masterKey) {
  const parsed = JSON.parse(blobStr);
  const iv = Buffer.from(parsed.iv, 'base64');
  const tag = Buffer.from(parsed.tag, 'base64');
  const data = Buffer.from(parsed.data, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', masterKey, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(data), decipher.final()]);
  return JSON.parse(plain.toString('utf8'));
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const pair of header.split(';')) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function isHttpsRequest(req) {
  return (
    req.headers['x-forwarded-proto'] === 'https' ||
    req.socket?.encrypted === true
  );
}

function buildSessionCookie(req, token, maxAgeSec) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

export function createTagRadarServer({ dataDir = resolveDataDir(), distDir = DIST_DIR } = {}) {
  fs.mkdirSync(dataDir, { recursive: true });
  const masterKey = loadOrCreateMasterKey(dataDir);
  const dbPath = path.join(dataDir, 'tagradar.db');
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS vaults (
      user_id TEXT PRIMARY KEY,
      encrypted_blob TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  const stmtInsertUser = db.prepare(
    'INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)'
  );
  const stmtFindUserByUsername = db.prepare(
    'SELECT id, username, password_hash FROM users WHERE username = ?'
  );
  const stmtInsertSession = db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)'
  );
  const stmtFindSession = db.prepare(
    `SELECT s.token_hash, s.user_id, s.expires_at, u.username
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`
  );
  const stmtDeleteSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
  const stmtCleanupExpiredSessions = db.prepare('DELETE FROM sessions WHERE expires_at < ?');
  const stmtGetVault = db.prepare('SELECT encrypted_blob, updated_at FROM vaults WHERE user_id = ?');
  const stmtUpsertVault = db.prepare(
    `INSERT INTO vaults (user_id, encrypted_blob, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET encrypted_blob = excluded.encrypted_blob, updated_at = excluded.updated_at`
  );

  function getSessionUser(req) {
    const cookies = parseCookies(req);
    const token = cookies[SESSION_COOKIE];
    if (!token) return null;
    const tokenHash = sha256Hex(token);
    const row = stmtFindSession.get(tokenHash);
    if (!row) return null;
    if (row.expires_at < Date.now()) {
      stmtDeleteSession.run(tokenHash);
      return null;
    }
    return { id: row.user_id, username: row.username, tokenHash };
  }

  function createSession(req, userId) {
    stmtCleanupExpiredSessions.run(Date.now());
    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = sha256Hex(token);
    stmtInsertSession.run(tokenHash, userId, Date.now() + SESSION_TTL_MS);
    return buildSessionCookie(req, token, Math.floor(SESSION_TTL_MS / 1000));
  }

  function normalizeUsername(raw) {
    return String(raw || '').trim().toLowerCase();
  }

  function serveStatic(req, res, pathname) {
    if (!fs.existsSync(distDir)) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Frontend dist/ not built yet.');
      return;
    }

    const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
    let filePath = path.join(distDir, safePath === '/' ? 'index.html' : safePath);

    if (!filePath.startsWith(distDir)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(distDir, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const isImmutableAsset = pathname.startsWith('/assets/');
    const isNoCache =
      filePath.endsWith('index.html') ||
      filePath.endsWith('sw.js') ||
      filePath.endsWith('manifest.webmanifest');

    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': isImmutableAsset
        ? 'public, max-age=31536000, immutable'
        : isNoCache
          ? 'no-cache'
          : 'public, max-age=3600',
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    try {
      if (pathname === '/health' && (req.method === 'GET' || req.method === 'HEAD')) {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(req.method === 'HEAD' ? undefined : 'ok\n');
        return;
      }

      if (pathname === '/api/auth/register' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const username = normalizeUsername(body.username);
        const password = String(body.password || '');

        if (!/^[a-z0-9._@-]{3,48}$/.test(username)) {
          return sendJson(res, 400, {
            error: 'Username/email must be 3–48 characters (letters, numbers, . _ @ -).',
          });
        }
        if (password.length < 6) {
          return sendJson(res, 400, {
            error: 'Password must be at least 6 characters.',
          });
        }

        const existing = stmtFindUserByUsername.get(username);
        if (existing) {
          return sendJson(res, 409, {
            error: 'An account with this username already exists.',
          });
        }

        const id = crypto.randomUUID();
        stmtInsertUser.run(id, username, hashPassword(password), Date.now());
        const cookie = createSession(req, id);
        return sendJson(
          res,
          201,
          { user: { id, username } },
          { 'Set-Cookie': cookie }
        );
      }

      if (pathname === '/api/auth/login' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const username = normalizeUsername(body.username);
        const password = String(body.password || '');

        const user = stmtFindUserByUsername.get(username);
        if (!user || !verifyPassword(password, user.password_hash)) {
          return sendJson(res, 401, { error: 'Invalid username or password.' });
        }

        const cookie = createSession(req, user.id);
        return sendJson(
          res,
          200,
          { user: { id: user.id, username: user.username } },
          { 'Set-Cookie': cookie }
        );
      }

      if (pathname === '/api/auth/logout' && req.method === 'POST') {
        const session = getSessionUser(req);
        if (session) {
          stmtDeleteSession.run(session.tokenHash);
        }
        const expiredCookie = buildSessionCookie(req, '', 0);
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': expiredCookie });
      }

      if (pathname === '/api/auth/me' && req.method === 'GET') {
        const session = getSessionUser(req);
        return sendJson(res, 200, {
          user: session ? { id: session.id, username: session.username } : null,
        });
      }

      if (pathname === '/api/vault' && req.method === 'GET') {
        const session = getSessionUser(req);
        if (!session) return sendJson(res, 401, { error: 'Sign in required.' });
        const row = stmtGetVault.get(session.id);
        if (!row) {
          return sendJson(res, 200, { vault: null, updatedAt: null });
        }
        const vault = decryptVault(row.encrypted_blob, masterKey);
        return sendJson(res, 200, { vault, updatedAt: row.updated_at });
      }

      if (pathname === '/api/vault' && req.method === 'PUT') {
        const session = getSessionUser(req);
        if (!session) return sendJson(res, 401, { error: 'Sign in required.' });
        const body = await readJsonBody(req);
        const payload = {
          devices: Array.isArray(body.devices) ? body.devices : [],
          endpoint: body.endpoint && typeof body.endpoint === 'object' ? body.endpoint : { url: '', username: '', password: '' },
          preferences: body.preferences && typeof body.preferences === 'object' ? body.preferences : {},
        };
        const encrypted = encryptVault(payload, masterKey);
        const now = Date.now();
        stmtUpsertVault.run(session.id, encrypted, now);
        return sendJson(res, 200, { ok: true, updatedAt: now });
      }

      if (pathname.startsWith('/api/')) {
        return sendJson(res, 404, { error: 'API route not found.' });
      }

      if (req.method === 'GET' || req.method === 'HEAD') {
        return serveStatic(req, res, pathname);
      }

      res.writeHead(405);
      res.end('Method Not Allowed');
    } catch (err) {
      console.error('Request error:', err);
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  });

  server.on('close', () => {
    try {
      db.close();
    } catch {
      // ignore
    }
  });

  return { server, dataDir, dbPath };
}

// Start server when run directly
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const { server, dataDir } = createTagRadarServer();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`TagRadar server listening on http://0.0.0.0:${PORT} (data: ${dataDir})`);
    if (dataDir.startsWith('/tmp')) {
      console.warn('WARNING: Storing user accounts in /tmp. Attach a Railway Volume at /data for persistence!');
    }
  });
}
