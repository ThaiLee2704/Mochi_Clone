import { esc, fmtDue } from './util.js';
import { levelOf } from './srs.js';
import { findBlank } from './quiz.js';

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
const pad = (n) => String(n).padStart(2, '0');
const fmtAt = (iso) => { const d = new Date(iso); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const FIELDS = [['word', 'Từ *'], ['meaning', 'Nghĩa *'], ['ipa', 'IPA'], ['example', 'Ví dụ'], ['topic', 'Chủ đề']];

export async function mount(root, ctx) {
  let tab = null; // 'l1'..'l5' | 'hib' | 'known'
  let query = '';
  let detailId = null;
  let addOpen = false;
  const searchKeys = new Map(); // id → {sig, key}

  const state = () => ctx.state;
  const nbWords = () => {
    const out = [];
    for (const [id, r] of Object.entries(state().progress.words)) {
      const w = state().byId.get(Number(id));
      if (w) out.push({ w, r });
    }
    return out;
  };
  const groupOf = ({ r }) => (r.status === 'active' ? `l${levelOf(r.step)}` : r.status === 'hibernate' ? 'hib' : 'known');
  const label = (g) => (g[0] === 'l' ? `Cấp ${g[1]}` : g === 'hib' ? 'Ngủ đông' : 'Đã biết');
  const searchKey = (w) => {
    const sig = w.word + '\n' + w.meaning;
    let e = searchKeys.get(w.id);
    if (!e || e.sig !== sig) searchKeys.set(w.id, e = { sig, key: norm(sig) });
    return e.key;
  };

  root.innerHTML = `
    <div class="row nb-top"><input type="search" id="q" placeholder="Tìm từ hoặc nghĩa… (Esc để xóa)" autocomplete="off" style="flex:1;min-width:200px">
      <button class="btn" data-act="add">+ Thêm từ mới</button></div>
    <div id="addbox"></div><div id="detail"></div>
    <div class="nb-tabs" id="nbtabs"></div><div id="bar" class="row nb-bar"></div><div id="list"></div>`;
  const $ = (s) => root.querySelector(s);

  // ---------- list ----------
  function render() {
    const all = nbWords();
    const groups = { l1: [], l2: [], l3: [], l4: [], l5: [], hib: [], known: [] };
    for (const x of all) groups[groupOf(x)].push(x);
    for (let i = 1; i <= 5; i++) groups[`l${i}`].sort((a, b) => (a.r.dueAt < b.r.dueAt ? -1 : a.r.dueAt > b.r.dueAt ? 1 : 0));
    for (const g of ['hib', 'known']) groups[g].sort((a, b) => a.w.word.localeCompare(b.w.word));
    if (!tab) tab = Object.keys(groups).find((g) => g[0] === 'l' && groups[g].length) || 'l1';

    $('#nbtabs').innerHTML = Object.keys(groups).map((g) =>
      `<button class="${g === tab && !query ? 'active' : ''}" data-act="tab" data-tab="${g}">${label(g)} (${groups[g].length})</button>`).join('');

    const q = norm(query.trim());
    let rows, searching = !!q;
    if (searching) {
      rows = all.filter((x) => searchKey(x.w).includes(q)).sort((a, b) => a.w.word.localeCompare(b.w.word));
    } else rows = groups[tab];

    const checked = tab[0] === 'l';
    const tr = ({ w, r }) => {
      const g = groupOf({ r });
      const last = searching
        ? `<span class="nb-lv ${g[0] === 'l' ? 'lv' + g[1] : 'nb-st'}">${label(g)}</span>${r.status === 'active' ? ' ' + esc(fmtDue(r.dueAt)) : ''}`
        : r.status === 'active' ? esc(fmtDue(r.dueAt)) : '—';
      return `<tr data-id="${w.id}"><td>${searching ? '' : `<input type="checkbox" data-id="${w.id}" ${checked ? 'checked' : ''}>`}</td>
        <td><a href="#" class="en" data-act="open" data-id="${w.id}">${esc(w.word)}</a></td><td class="ipa">${esc(w.ipa)}</td>
        <td class="vi">${esc(w.meaning)}</td><td class="muted">${esc(w.topic)}</td><td>${last}</td></tr>`;
    };
    $('#list').innerHTML = rows.length
      ? `<table><thead><tr><th></th><th>Từ</th><th>IPA</th><th>Nghĩa</th><th>Chủ đề</th><th>${searching ? 'Cấp / ôn tới' : 'Lần ôn tới'}</th></tr></thead><tbody>${rows.map(tr).join('')}</tbody></table>`
      : `<div class="card muted">${searching ? 'Không tìm thấy từ nào.' : 'Chưa có từ nào ở mục này.'}</div>`;
    $('#bar').classList.toggle('hidden', searching || !rows.length);
    updateBar();
  }

  function pending() {
    const checked = tab[0] === 'l';
    return [...root.querySelectorAll('#list input[data-id]')].filter((c) => c.checked !== checked).map((c) => Number(c.dataset.id));
  }
  function updateBar() {
    const n = pending().length;
    const hint = tab[0] === 'l' ? 'Bỏ chọn từ để chuyển sang Ngủ đông' : 'Chọn từ để đưa lại vào sổ tay (học lại từ đầu)';
    $('#bar').innerHTML = `<span class="muted">${hint}</span><button class="btn btn-primary" data-act="saveSel" ${n ? '' : 'disabled'}>Lưu${n ? ` (${n})` : ''}</button>`;
  }

  async function saveSel() {
    const ids = pending();
    if (!ids.length) return;
    try {
      const res = await ctx.api.setStatus(ids, tab[0] === 'l' ? 'hibernate' : 'active');
      state().progress = res.progress;
      ctx.toast(`Đã cập nhật ${ids.length} từ`);
      render();
      if (detailId) showDetail(detailId);
    } catch (e) { ctx.toast(`Lỗi: ${e.message}`); }
  }

  // ---------- detail ----------
  const formHtml = (v) => FIELDS.map(([f, l]) =>
    `<label class="col"><span class="muted">${l}</span><input type="text" data-f="${f}" value="${esc(v[f] ?? '')}" autocomplete="off"></label>`).join('');
  const readForm = (form) => Object.fromEntries([...form.querySelectorAll('[data-f]')].map((i) => [i.dataset.f, i.value.trim()]));

  function showDetail(id) {
    const w = state().byId.get(id), r = state().progress.words[id];
    const box = $('#detail');
    if (!w) { detailId = null; box.innerHTML = ''; return; }
    detailId = id;
    const b = w.example ? findBlank(w.word, w.example) : null;
    const ex = !w.example ? '<span class="muted">(chưa có ví dụ)</span>'
      : b ? `${esc(b.before)}<b>${esc(b.match)}</b>${esc(b.after)}` : esc(w.example);
    const hist = (r?.history || []).slice().reverse().map((h) =>
      `<li><span class="muted">${esc(fmtAt(h.at))}</span> <span class="${h.ok ? 'ok' : 'bad'}">${h.ok ? '✓' : '✗'}</span> ${esc(h.type)}</li>`).join('');
    box.innerHTML = `<div class="card col">
      <div class="row"><span class="en big">${esc(w.word)}</span><span class="ipa">${esc(w.ipa)}</span>
        <button class="btn" data-act="closeDetail" style="margin-left:auto">Đóng</button></div>
      <div class="vi">${esc(w.meaning)}</div><div>${ex}</div>
      ${r ? `<div class="muted">Số lần sai (lapses): ${r.lapses ?? 0} · Bước hiện tại: ${r.step}</div>
        <div><div class="muted">Lịch sử ôn tập</div>${hist ? `<ul class="nb-hist">${hist}</ul>` : '<div class="muted">Chưa có.</div>'}</div>` : ''}
      <form data-form="edit" class="col"><div class="muted">Sửa từ</div>${formHtml(w)}
        <div class="row"><button class="btn btn-primary" type="submit">Lưu thay đổi</button>
        <button class="btn btn-bad" type="button" data-act="del">Xóa từ</button></div><div class="bad" data-err></div></form></div>`;
    box.scrollIntoView({ block: 'nearest' });
  }

  async function submitEdit(form) {
    const err = form.querySelector('[data-err]');
    const v = readForm(form);
    if (!v.word || !v.meaning) { err.textContent = 'Từ và nghĩa không được để trống.'; return; }
    try {
      await ctx.api.updateWord(detailId, v);
      await ctx.refresh();
      ctx.toast('Đã lưu thay đổi');
      render(); showDetail(detailId);
    } catch (e) { err.textContent = e.message; }
  }

  async function del() {
    const w = state().byId.get(detailId);
    if (!w || !confirm(`Xóa từ "${w.word}"? Không thể hoàn tác.`)) return;
    try {
      await ctx.api.deleteWord(w.id);
      await ctx.refresh();
      detailId = null; $('#detail').innerHTML = '';
      ctx.toast('Đã xóa từ');
      render();
    } catch (e) { ctx.toast(`Lỗi: ${e.message}`); }
  }

  // ---------- add ----------
  function toggleAdd() {
    addOpen = !addOpen;
    $('#addbox').innerHTML = addOpen ? `<form data-form="add" class="card col"><div class="en">Thêm từ mới</div>${formHtml({})}
      <label class="row"><input type="checkbox" id="addnb" checked> Thêm vào sổ tay luôn</label>
      <div class="row"><button class="btn btn-primary" type="submit">Thêm</button><button class="btn" type="button" data-act="add">Hủy</button></div>
      <div class="bad" data-err></div></form>` : '';
    if (addOpen) $('#addbox [data-f=word]').focus();
  }

  async function submitAdd(form) {
    const err = form.querySelector('[data-err]');
    const v = readForm(form);
    if (!v.word || !v.meaning) { err.textContent = 'Từ và nghĩa không được để trống.'; return; }
    err.textContent = '';
    try {
      const { word } = await ctx.api.addWord(v);
      if (form.querySelector('#addnb').checked) {
        const res = await ctx.api.setStatus([word.id], 'active');
        state().progress = res.progress;
      }
      await ctx.refresh();
      const r = state().progress.words[word.id];
      ctx.toast(`Đã thêm "${word.word}"`);
      addOpen = true; toggleAdd(); // close form
      query = ''; $('#q').value = '';
      if (r) tab = groupOf({ r });
      render(); showDetail(word.id);
    } catch (e) { err.textContent = e.message; }
  }

  // ---------- events ----------
  function onClick(e) {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (act === 'open') { e.preventDefault(); showDetail(Number(el.dataset.id)); }
    else if (act === 'tab') { tab = el.dataset.tab; query = ''; $('#q').value = ''; render(); }
    else if (act === 'saveSel') saveSel();
    else if (act === 'closeDetail') { detailId = null; $('#detail').innerHTML = ''; }
    else if (act === 'del') del();
    else if (act === 'add') toggleAdd();
  }
  const onChange = (e) => { if (e.target.matches('#list input[data-id]')) updateBar(); };
  const onInput = (e) => { if (e.target.id === 'q') { query = e.target.value; render(); } };
  const onKey = (e) => {
    if (e.key === 'Escape' && e.target.id === 'q' && query) { query = ''; e.target.value = ''; render(); }
  };
  const onSubmit = (e) => {
    const f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    if (f.dataset.form === 'edit') submitEdit(f); else submitAdd(f);
  };

  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  root.addEventListener('input', onInput);
  root.addEventListener('keydown', onKey);
  root.addEventListener('submit', onSubmit);
  render();
  return () => {
    root.removeEventListener('click', onClick);
    root.removeEventListener('change', onChange);
    root.removeEventListener('input', onInput);
    root.removeEventListener('keydown', onKey);
    root.removeEventListener('submit', onSubmit);
  };
}
