// Local vocab-learning server. Built-in modules only. See docs/CONTRACT.md.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import * as srs from './public/js/srs.js';
import { mergeSeed, wordKey } from './lib/seed.js';

const ROOT = import.meta.dirname;
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT) || 5173;
const DATA = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const NO_NOTIFY = process.env.NO_NOTIFY === '1';
const MAX_BODY = 50 * 1024 * 1024;
const BACKUP_KEEP = 14;

// ---------- log: data/server.log (rotates at 1 MB to server.log.1) ----------
// If the log ends without an "exit" line, the process was killed from outside (e.g. TerminateProcess).
const LOG = path.join(DATA, 'server.log');
try {
  fs.mkdirSync(DATA, { recursive: true });
  if (fs.statSync(LOG, { throwIfNoEntry: false })?.size > 1024 * 1024) fs.renameSync(LOG, `${LOG}.1`);
} catch { /* logging must never stop the server */ }
for (const level of ['log', 'error']) {
  const orig = console[level].bind(console);
  console[level] = (...args) => {
    orig(...args);
    const text = args.map((a) => (a instanceof Error ? a.stack : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    try { fs.appendFileSync(LOG, `${new Date().toISOString()} ${level === 'error' ? 'ERROR ' : ''}${text}\n`); } catch { /* ignore */ }
  };
}
process.on('uncaughtException', (e) => { console.error('uncaughtException:', e); process.exit(1); });
process.on('unhandledRejection', (e) => console.error('unhandledRejection:', e));
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(sig, () => { console.log(`received ${sig}`); process.exit(0); });
const PID_FILE = path.join(DATA, 'server.pid'); // used by scripts/restart.ps1
process.on('exit', (code) => {
  console.log(`exit code ${code} (pid ${process.pid})`);
  try { if (fs.readFileSync(PID_FILE, 'utf8').trim() === String(process.pid)) fs.unlinkSync(PID_FILE); } catch { /* ignore */ }
});

const DEFAULT_SETTINGS = {
  maxPerSession: 30, lessonSize: 10, remindEveryMin: 30, quietStart: '23:00', quietEnd: '07:00', notify: true,
  typeWeights: { R1: 0.55, R2: 0.15, R3: 0.15, R4: 0.15 },
};
const TYPES = ['R1', 'R2', 'R3', 'R4'];
const STATUSES = ['active', 'hibernate', 'known'];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

// ---------- persistence ----------
const wordsFile = path.join(DATA, 'words.json');
const progressFile = path.join(DATA, 'progress.json');
const backupsDir = path.join(DATA, 'backups');

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, ''));

function atomicWrite(file, obj) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 1));
  fs.renameSync(tmp, file);
}

function backup(force = false) {
  const now = new Date();
  const day = srs.localDay(now);
  let dir = path.join(backupsDir, day);
  if (fs.existsSync(dir)) {
    if (!force) return;
    dir += `_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
  }
  fs.mkdirSync(dir, { recursive: true });
  for (const f of [wordsFile, progressFile]) if (fs.existsSync(f)) fs.copyFileSync(f, path.join(dir, path.basename(f)));
  const all = fs.readdirSync(backupsDir).sort();
  for (const old of all.slice(0, Math.max(0, all.length - BACKUP_KEEP))) {
    fs.rmSync(path.join(backupsDir, old), { recursive: true, force: true });
  }
}

let backedUpDay = '';
function save(file, obj) {
  const day = srs.localDay(new Date());
  if (backedUpDay !== day) { backup(); backedUpDay = day; }
  atomicWrite(file, obj);
}

function normalizeProgress(p) {
  p = p && typeof p === 'object' ? p : {};
  return {
    words: p.words && typeof p.words === 'object' ? p.words : {},
    settings: { ...DEFAULT_SETTINGS, ...(p.settings || {}), typeWeights: { ...DEFAULT_SETTINGS.typeWeights, ...(p.settings?.typeWeights || {}) } },
    streak: { days: Array.isArray(p.streak?.days) ? p.streak.days : [] },
    meta: { lastNotifiedAt: p.meta?.lastNotifiedAt ?? null, deletedWords: Array.isArray(p.meta?.deletedWords) ? p.meta.deletedWords : [] },
  };
}

let words = [];
let progress = normalizeProgress(null);

function init() {
  fs.mkdirSync(DATA, { recursive: true });
  if (!fs.existsSync(wordsFile)) {
    const seed = [path.join(DATA, 'words.seed.json'), path.join(ROOT, 'data', 'words.seed.json')].find((f) => fs.existsSync(f));
    if (seed) fs.copyFileSync(seed, wordsFile);
    else fs.writeFileSync(wordsFile, '[]');
  }
  words = readJson(wordsFile);
  if (fs.existsSync(progressFile)) progress = normalizeProgress(readJson(progressFile));
  else atomicWrite(progressFile, progress);
  // Pick up new/changed words from an updated seed (e.g. after `git pull`); progress is untouched.
  const seedFile = [path.join(DATA, 'words.seed.json'), path.join(ROOT, 'data', 'words.seed.json')].find((f) => fs.existsSync(f));
  if (seedFile) {
    const r = mergeSeed(words, readJson(seedFile), progress.meta.deletedWords || []);
    if (r.added || r.updated) {
      backup(true);
      words = r.words;
      atomicWrite(wordsFile, words);
      console.log(`seed merge: +${r.added} new, ${r.updated} updated`);
    }
  }
}

// ---------- helpers ----------
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (msg, status = 400) => { throw new HttpError(status, msg); };

const wordById = (id) => words.find((w) => w.id === id);
const isId = (v) => Number.isInteger(v) && v > 0;
const str = (v) => (typeof v === 'string' ? v.trim() : '');
const touchStreak = (now) => { progress.streak.days = srs.addStreakDay(progress.streak.days, now); };

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new HttpError(413, 'Body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!size) return resolve({});
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (v === null || typeof v !== 'object' || Array.isArray(v)) return reject(new HttpError(400, 'JSON object expected'));
        resolve(v);
      } catch { reject(new HttpError(400, 'Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function send(res, status, body, headers = {}) {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(data);
}

function validStage(v) { return v === null || v === undefined || (Number.isInteger(v) && v >= 1 && v <= 5); }

function cleanWordFields(b, partial) {
  const out = {};
  for (const k of ['word', 'meaning', 'ipa', 'example', 'topic']) {
    if (b[k] === undefined) continue;
    if (typeof b[k] !== 'string') bad(`${k} must be a string`);
    out[k] = b[k].trim();
  }
  if (b.stage !== undefined) {
    if (!validStage(b.stage)) bad('stage must be 1..5 or null');
    out.stage = b.stage ?? null;
  }
  if (b.sheetKnown !== undefined) out.sheetKnown = !!b.sheetKnown;
  if (!partial || 'word' in out) if (!out.word) bad('word is required');
  if (!partial || 'meaning' in out) if (!out.meaning) bad('meaning is required');
  return out;
}

const dupWord = (word, exceptId) =>
  words.some((w) => w.id !== exceptId && w.word.trim().toLowerCase() === word.toLowerCase());

function cleanSettings(b) {
  const out = {};
  const int = (k, min, max) => {
    if (b[k] === undefined) return;
    if (!Number.isInteger(b[k]) || b[k] < min || b[k] > max) bad(`${k} must be an integer ${min}..${max}`);
    out[k] = b[k];
  };
  int('maxPerSession', 1, 1000); int('lessonSize', 1, 100); int('remindEveryMin', 1, 1440);
  for (const k of ['quietStart', 'quietEnd']) {
    if (b[k] === undefined) continue;
    if (typeof b[k] !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b[k])) bad(`${k} must be HH:MM`);
    out[k] = b[k];
  }
  if (b.notify !== undefined) {
    if (typeof b.notify !== 'boolean') bad('notify must be boolean');
    out.notify = b.notify;
  }
  if (b.typeWeights !== undefined) {
    const t = b.typeWeights;
    if (!t || typeof t !== 'object' || TYPES.some((k) => t[k] !== undefined && !(typeof t[k] === 'number' && t[k] >= 0))) {
      bad('typeWeights must map R1..R4 to numbers >= 0');
    }
    out.typeWeights = { ...progress.settings.typeWeights, ...Object.fromEntries(TYPES.filter((k) => t[k] !== undefined).map((k) => [k, t[k]])) };
  }
  return out;
}

const brief = (rec) => ({ step: rec.step, level: srs.levelOf(rec.step) });

// ---------- API ----------
const routes = [];
const route = (method, pattern, fn) => routes.push({ method, re: new RegExp(`^${pattern}$`), fn });

route('GET', '/api/state', () => [200, { words, progress, now: new Date().toISOString() }]);

route('GET', '/api/due', () => {
  const now = new Date();
  return [200, {
    dueNow: srs.dueIds(progress, now).length,
    next: srs.nextSlot(progress, now),
    levels: srs.levelCounts(progress),
    streak: srs.streakCount(progress.streak.days, now),
  }];
});

route('POST', '/api/learn/commit', (b) => {
  const now = new Date();
  const ids = (k) => {
    if (b[k] === undefined) return [];
    if (!Array.isArray(b[k]) || !b[k].every(isId)) bad(`${k} must be an array of ids`);
    return b[k].filter((id) => wordById(id));
  };
  const saveIds = ids('save');
  const knownIds = ids('known');
  for (const id of saveIds) if (!progress.words[id]) progress.words[id] = srs.onLearned(now);
  for (const id of knownIds) {
    progress.words[id] = { status: 'known', step: 2, dueAt: now.toISOString(), lapses: 0, addedAt: now.toISOString(), history: [] };
  }
  if (saveIds.length || knownIds.length) touchStreak(now);
  save(progressFile, progress);
  return [200, { progress }];
});

route('POST', '/api/review', (b) => {
  const now = new Date();
  if (!isId(b.id)) bad('id required');
  if (typeof b.ok !== 'boolean') bad('ok must be boolean');
  if (!TYPES.includes(b.type)) bad('type must be R1..R4');
  const rec = progress.words[b.id];
  if (!rec) bad('No progress record for this word', 404);
  const next = srs.onAnswer(rec, b.ok, b.type, now);
  progress.words[b.id] = next;
  touchStreak(now);
  save(progressFile, progress);
  return [200, { before: brief(rec), after: { ...brief(next), dueAt: next.dueAt }, progress }];
});

route('POST', '/api/notebook/status', (b) => {
  const now = new Date();
  if (!Array.isArray(b.ids) || !b.ids.every(isId)) bad('ids must be an array of ids');
  if (!STATUSES.includes(b.status)) bad('status must be active, hibernate or known');
  for (const id of b.ids) {
    if (!wordById(id)) continue;
    const rec = progress.words[id];
    if (b.status === 'active') {
      if (!rec || rec.status !== 'active') progress.words[id] = { ...srs.onLearned(now), ...(rec && { history: rec.history || [], lapses: rec.lapses || 0, addedAt: rec.addedAt }) };
    } else if (rec) rec.status = b.status;
    else progress.words[id] = { ...srs.onLearned(now), status: b.status, dueAt: now.toISOString() };
  }
  save(progressFile, progress);
  return [200, { progress }];
});

route('POST', '/api/words', (b) => {
  const f = cleanWordFields(b, false);
  if (dupWord(f.word)) bad('Từ này đã có trong danh sách');
  const word = { id: words.reduce((m, w) => Math.max(m, w.id), 0) + 1, word: f.word, meaning: f.meaning, ipa: f.ipa || '', example: f.example || '', topic: f.topic || '', stage: f.stage ?? null, sheetKnown: false, edited: true };
  words.push(word);
  save(wordsFile, words);
  return [201, { word }];
});

route('PUT', '/api/words/(\\d+)', (b, m) => {
  const w = wordById(Number(m[1]));
  if (!w) bad('Word not found', 404);
  const f = cleanWordFields(b, true);
  if (f.word && dupWord(f.word, w.id)) bad('Từ này đã có trong danh sách');
  Object.assign(w, f, { edited: true }); // seed updates no longer overwrite this word
  save(wordsFile, words);
  return [200, { word: w }];
});

route('DELETE', '/api/words/(\\d+)', (b, m) => {
  const id = Number(m[1]);
  const i = words.findIndex((w) => w.id === id);
  if (i < 0) bad('Word not found', 404);
  const [gone] = words.splice(i, 1);
  save(wordsFile, words);
  delete progress.words[id];
  progress.meta.deletedWords = [...new Set([...progress.meta.deletedWords, wordKey(gone.word)])]; // seed won't re-add it
  save(progressFile, progress);
  return [200, { ok: true }];
});

route('PUT', '/api/settings', (b) => {
  Object.assign(progress.settings, cleanSettings(b));
  save(progressFile, progress);
  return [200, { settings: progress.settings }];
});

route('GET', '/api/export', () => [200, JSON.stringify({ words, progress }), {
  'Content-Disposition': `attachment; filename="mochi-backup-${srs.localDay(new Date())}.json"`,
}]);

route('POST', '/api/import', (b) => {
  if (!Array.isArray(b.words) || !b.words.every((w) => w && isId(w.id) && str(w.word) && typeof w.meaning === 'string')) {
    bad('words must be an array of words with id, word, meaning');
  }
  if (!b.progress || typeof b.progress !== 'object' || !b.progress.words || typeof b.progress.words !== 'object') {
    bad('progress.words is required');
  }
  backup(true);
  words = b.words;
  progress = normalizeProgress(b.progress);
  atomicWrite(wordsFile, words);
  atomicWrite(progressFile, progress);
  return [200, { ok: true }];
});

// ---------- one-click update (git pull + restart) ----------
const git = (...args) => new Promise((resolve, reject) => {
  execFile('git', args, { cwd: ROOT, timeout: 60000, windowsHide: true }, (err, stdout, stderr) =>
    err ? reject(new Error((stderr || err.message).trim())) : resolve(stdout.trim()));
});

async function updateStatus() {
  try { await git('rev-parse', '--abbrev-ref', '@{u}'); } catch { return { available: false, error: 'Thư mục này không phải bản clone bằng git nên không tự cập nhật được.' }; }
  try { await git('fetch', '--quiet'); } catch { return { available: false, error: 'Không kết nối được GitHub (kiểm tra mạng).' }; }
  const behind = Number(await git('rev-list', '--count', 'HEAD..@{u}'));
  return { available: behind > 0, behind };
}

function restartSelf() {
  server.closeAllConnections?.();
  server.close(() => {
    const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true, env: process.env });
    child.unref();
    console.log(`restarting after update (new pid ${child.pid})`);
    process.exit(0);
  });
}

route('GET', '/api/update', async () => [200, await updateStatus()]);

route('POST', '/api/update', async () => {
  const st = await updateStatus();
  if (st.error) bad(st.error, 409);
  if (!st.available) return [200, { updated: false, message: 'Bạn đang dùng bản mới nhất.' }];
  try { await git('merge', '--ff-only', '@{u}'); }
  catch (e) { console.error('update failed:', e.message); bad('Không cập nhật tự động được vì máy có thay đổi riêng trong mã nguồn. Chạy update.cmd hoặc git pull.', 409); }
  console.log(`updated: ${st.behind} new commit(s)`);
  setTimeout(restartSelf, 300);
  return [200, { updated: true, restarting: true }];
});

async function handleApi(req, res, pathname) {
  let allowed = false;
  for (const r of routes) {
    const m = pathname.match(r.re);
    if (!m) continue;
    allowed = true;
    if (r.method !== req.method) continue;
    const body = req.method === 'GET' || req.method === 'DELETE' ? {} : await readBody(req);
    const [status, data, headers] = await r.fn(body, m);
    return send(res, status, data, headers);
  }
  send(res, allowed ? 405 : 404, { error: allowed ? 'Method not allowed' : 'Not found' });
}

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed' });
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return send(res, 400, { error: 'Bad path' }); }
  if (rel === '/') rel = '/index.html';
  const file = path.resolve(PUBLIC, `.${rel}`);
  if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) return send(res, 403, { error: 'Forbidden' });
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, { error: 'Not found' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, 'http://127.0.0.1');
    const local = (h) => /^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(h || '');
    const origin = req.headers.origin;
    if (!local(req.headers.host) || (origin && !local(origin.replace(/^https?:\/\//, '')))) return send(res, 403, { error: 'Forbidden' });
    if (pathname.startsWith('/api/')) await handleApi(req, res, pathname);
    else serveStatic(req, res, pathname);
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message });
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'Internal error' });
  }
});

// ---------- notifications ----------
function inQuietHours(now, start, end) {
  const mins = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  const cur = now.getHours() * 60 + now.getMinutes();
  const a = mins(start), b = mins(end);
  if (a === b) return false;
  return a < b ? cur >= a && cur < b : cur >= a || cur < b; // wraps past midnight
}

function notifyTick() {
  const now = new Date();
  const s = progress.settings;
  const due = srs.dueIds(progress, now).length;
  if (due === 0) {
    if (progress.meta.lastNotifiedAt !== null) { progress.meta.lastNotifiedAt = null; save(progressFile, progress); }
    return;
  }
  const last = progress.meta.lastNotifiedAt;
  if (!s.notify || inQuietHours(now, s.quietStart, s.quietEnd)) return;
  if (last !== null && now - new Date(last) < s.remindEveryMin * 60000) return;
  progress.meta.lastNotifiedAt = now.toISOString();
  save(progressFile, progress);
  if (NO_NOTIFY) return;
  console.log(`notify: ${due} due`);
  try {
    const child = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'notify.ps1'),
      '-Count', String(due), '-Url', `http://127.0.0.1:${PORT}/#/review`], { stdio: 'ignore', windowsHide: true });
    child.on('error', (e) => console.error('notify failed:', e.message));
    child.unref();
  } catch (e) { console.error('notify failed:', e.message); }
}

// ---------- start ----------
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') { console.log(`Already running on port ${PORT}`); process.exit(0); }
  console.error(e);
  process.exit(1);
});

init();
server.listen(PORT, '127.0.0.1', () => {
  try { fs.writeFileSync(PID_FILE, String(process.pid)); } catch { /* ignore */ }
  console.log(`Mochi server: http://127.0.0.1:${PORT}  (data: ${DATA}, pid ${process.pid}, parent ${process.ppid})`);
  setInterval(() => { try { notifyTick(); } catch (e) { console.error(e); } }, 60000).unref();
});
