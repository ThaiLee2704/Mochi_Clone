import * as api from './api.js';
import { esc } from './util.js';

const routes = {
  review: () => import('./review.js'),
  learn: () => import('./learn.js'),
  notebook: () => import('./notebook.js'),
};

const view = document.getElementById('view');
let cleanup = null;
let guard = null;
let current = null;
let toastTimer = null;

const state = { words: [], byId: new Map(), progress: { words: {}, settings: {}, streak: { days: [] } } };

async function refresh() {
  const d = await api.getState();
  state.words = d.words;
  state.byId = new Map(d.words.map((w) => [w.id, w]));
  state.progress = d.progress;
  return state;
}

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2500);
}

// Mutating API calls also refresh the tab title / due badge.
const MUTATING = ['commitLesson', 'answer', 'setStatus', 'addWord', 'updateWord', 'deleteWord', 'saveSettings', 'importBackup'];
const wrappedApi = { ...api };
for (const k of MUTATING) wrappedApi[k] = async (...a) => { const r = await api[k](...a); updateDue(); return r; };

const ctx = {
  api: wrappedApi, state, refresh, toast, refreshDue: () => updateDue(),
  navigate: (hash) => { location.hash = hash; },
  setGuard: (fn) => { guard = fn || null; },
};

function routeName() {
  const r = (location.hash.match(/^#\/(\w+)/) || [])[1];
  return routes[r] ? r : 'review';
}

async function show() {
  const name = routeName();
  if (name === current) return;
  if (guard && current) {
    if (guard() === false) { history.replaceState(null, '', `#/${current}`); return; }
    guard = null;
  }
  if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { console.error(e); } }
  cleanup = null;
  current = name;
  document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('active', a.dataset.route === name));
  view.innerHTML = '';
  updateDue();
  try {
    const mod = await routes[name]();
    cleanup = await mod.mount(view, ctx);
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="card bad">Lỗi: ${esc(e.message)}</div>`;
  }
}

async function updateDue() {
  try {
    const d = await api.getDue();
    document.title = d.dueNow > 0 ? `(${d.dueNow}) Học từ vựng` : 'Học từ vựng';
    document.getElementById('due-badge').textContent =
      `🔥 ${d.streak} ngày · ${d.dueNow > 0 ? `${d.dueNow} từ cần ôn` : 'chưa có từ cần ôn'}`;
  } catch { /* server down */ }
}

// One-click update: shown only when GitHub has a newer version.
async function checkForUpdate() {
  const box = document.getElementById('update-box');
  try {
    const st = await api.checkUpdate();
    if (!st.available) return;
    box.innerHTML = '<button class="btn btn-primary" id="update-btn">Có bản mới · Cập nhật</button>';
    document.getElementById('update-btn').onclick = async (e) => {
      e.target.disabled = true;
      e.target.textContent = 'Đang cập nhật…';
      try {
        const r = await api.runUpdate();
        if (!r.restarting) { toast(r.message || 'Đã là bản mới nhất'); box.innerHTML = ''; return; }
        for (let i = 0; i < 30; i++) { // wait for the restarted server, then reload with the new code
          await new Promise((ok) => setTimeout(ok, 1000));
          try { await api.getDue(); location.reload(); return; } catch { /* still restarting */ }
        }
        toast('Server chưa bật lại, hãy mở lại trang sau ít phút');
      } catch (err) { toast(err.message); e.target.disabled = false; e.target.textContent = 'Thử cập nhật lại'; }
    };
  } catch { /* offline or not a git clone: stay quiet */ }
}

window.addEventListener('hashchange', show);
window.addEventListener('beforeunload', (e) => { if (guard) { e.preventDefault(); e.returnValue = ''; } });

await refresh();
await show();
updateDue();
setInterval(updateDue, 30000);
checkForUpdate();
