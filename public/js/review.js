// Review tab: dashboard (levels, due countdown, settings, backup) + review session + result screen.
import { esc, shuffle, fmtDue } from './util.js';
import { levelCounts, dueIds, nextSlot, streakCount } from './srs.js';
import { findBlank, checkTyped, pickType, buildQuestion } from './quiz.js';
import { EXPORT_URL } from './api.js';

const pad = (n) => String(n).padStart(2, '0');
function countdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000)), d = Math.floor(s / 86400);
  return `${d ? `${d} ngày ` : ''}${pad(Math.floor((s % 86400) / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}
const BLANK = '<span class="rv-blank">_____</span>';

export async function mount(root, ctx) {
  let alive = true, timer = null, keyFn = null, sess = null, shownDue = -1;
  const P = () => ctx.state.progress;
  const S = () => P().settings || {};
  const $ = (id) => root.querySelector(`#${id}`);

  const setKey = (fn) => { if (keyFn) document.removeEventListener('keydown', keyFn); keyFn = fn; if (fn) document.addEventListener('keydown', fn); };
  const stopTimer = () => { clearInterval(timer); timer = null; };

  try { await ctx.refresh(); } catch { /* use cached state */ }
  dashboard();

  // ───────────────────────── Dashboard ─────────────────────────
  function dashboard() {
    stopTimer(); setKey(onDashKey); ctx.setGuard(null); sess = null; shownDue = -1;
    root.innerHTML = `<div id="rv-top"></div>${settingsHTML()}`;
    bindSettings();
    drawTop();
    timer = setInterval(tick, 1000);
  }

  function drawTop() {
    const now = new Date(), p = P();
    const lv = levelCounts(p), max = Math.max(1, ...[1, 2, 3, 4, 5].map((k) => lv[k] || 0));
    const due = dueIds(p, now).length, nx = nextSlot(p, now);
    const total = Object.keys(p.words || {}).length;
    shownDue = due;
    const cols = [1, 2, 3, 4, 5].map((k) => `<div class="rv-col"><b>${lv[k] || 0}</b><div class="rv-bar lv${k}" style="height:${Math.round(((lv[k] || 0) / max) * 120)}px"></div><span class="muted">Cấp ${k}</span></div>`).join('');
    const action = due > 0
      ? '<button class="btn btn-primary" id="rv-start">Ôn tập ngay <small>(Enter)</small></button>'
      : nx ? '<div>Đợt ôn tiếp theo sau <b id="rv-cd"></b> · <b id="rv-cdn"></b> từ</div>'
        : '<div class="muted">Chưa có từ nào đang chờ ôn. Sang tab Học để thêm từ vào sổ tay.</div>';
    $('rv-top').innerHTML = `
      <div class="card"><div class="rv-cols">${cols}</div></div>
      <div class="card col rv-due"><div class="big">Đến giờ ôn tập: <b>${due}</b> từ</div>${action}</div>
      <div class="grid3 rv-stats">
        <div class="card"><div class="muted">Tổng từ trong sổ tay <small>(cả ngủ đông, đã biết)</small></div><div class="big">${total}</div></div>
        <div class="card"><div class="muted">Đã thuộc (cấp 5)</div><div class="big">${lv[5] || 0}</div></div>
        <div class="card"><div class="muted">Streak</div><div class="big">🔥 ${streakCount((p.streak || {}).days || [], now)} ngày</div></div>
      </div>`;
    const b = $('rv-start'); if (b) b.onclick = startSession;
    paintCountdown(nx, now);
  }

  function paintCountdown(nx, now) {
    if (!nx || !$('rv-cd')) return;
    $('rv-cd').textContent = countdown(new Date(nx.at) - now);
    $('rv-cdn').textContent = nx.count;
  }

  function tick() {
    const now = new Date(), p = P();
    if (dueIds(p, now).length !== shownDue) return drawTop();
    paintCountdown(nextSlot(p, now), now);
  }

  function onDashKey(e) {
    if (e.key !== 'Enter' || e.repeat || shownDue <= 0 || /^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY|A)$/.test(e.target.tagName)) return;
    e.preventDefault(); startSession();
  }

  function settingsHTML() {
    const s = S(), w = s.typeWeights || {};
    const num = (id, v, extra = '') => `<input type="number" id="${id}" value="${esc(v ?? '')}" ${extra}>`;
    return `<details class="card" id="rv-settings"><summary><b>Cài đặt</b></summary>
      <div class="rv-form">
        <label>Số từ tối đa mỗi lượt ôn ${num('st-max', s.maxPerSession, 'min="1"')}</label>
        <label>Số từ mỗi bài học mới ${num('st-lesson', s.lessonSize, 'min="1"')}</label>
        <label>Nhắc lại sau (phút) ${num('st-remind', s.remindEveryMin, 'min="1"')}</label>
        <label>Giờ yên lặng: từ <input type="time" id="st-qs" value="${esc(s.quietStart || '23:00')}"></label>
        <label>đến <input type="time" id="st-qe" value="${esc(s.quietEnd || '07:00')}"></label>
        <label class="rv-chk"><input type="checkbox" id="st-notify" ${s.notify !== false ? 'checked' : ''}> Bật thông báo nhắc ôn tập</label>
        <div class="muted">Tỉ lệ dạng câu hỏi (R1 chọn từ điền chỗ trống · R2 nghĩa → gõ từ · R3 từ → chọn nghĩa · R4 điền chỗ trống gõ từ)</div>
        <div class="grid3 rv-w">${['R1', 'R2', 'R3', 'R4'].map((t) => `<label>${t} ${num(`st-${t}`, w[t], 'min="0" step="0.05"')}</label>`).join('')}</div>
        <div class="row"><button class="btn btn-primary" id="st-save">Lưu cài đặt</button></div>
        <hr>
        <div class="row"><a href="${EXPORT_URL}" download>Tải bản sao lưu</a>
          <label class="btn" for="st-import">Khôi phục…</label><input type="file" id="st-import" accept="application/json,.json" class="hidden"></div>
      </div></details>`;
  }

  function bindSettings() {
    $('st-save').onclick = async () => {
      const v = (id) => $(id).value, n = (id, d) => (Number(v(id)) > 0 ? Number(v(id)) : d);
      try {
        const res = await ctx.api.saveSettings({
          maxPerSession: Math.round(n('st-max', 30)), remindEveryMin: Math.round(n('st-remind', 30)), lessonSize: Math.round(n('st-lesson', 10)),
          quietStart: v('st-qs'), quietEnd: v('st-qe'), notify: $('st-notify').checked,
          typeWeights: Object.fromEntries(['R1', 'R2', 'R3', 'R4'].map((t) => [t, Math.max(0, Number(v(`st-${t}`)) || 0)])),
        });
        if (res.settings) P().settings = res.settings;
        ctx.toast('Đã lưu cài đặt');
      } catch (e) { ctx.toast(`Lỗi: ${e.message}`); }
    };
    $('st-import').onchange = async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f || !confirm('Khôi phục sẽ thay thế toàn bộ dữ liệu hiện tại (bản hiện tại được sao lưu trước). Tiếp tục?')) return;
      try {
        await ctx.api.importBackup(JSON.parse(await f.text()));
        await ctx.refresh();
        ctx.toast('Đã khôi phục dữ liệu');
        if (alive) dashboard();
      } catch (err) { ctx.toast(`Không khôi phục được: ${err.message}`); }
    };
  }

  // ───────────────────────── Session ─────────────────────────
  function startSession() {
    const max = Number(S().maxPerSession) > 0 ? Number(S().maxPerSession) : 30;
    const words = shuffle(dueIds(P(), new Date()).slice(0, max).map((id) => ctx.state.byId.get(id)).filter(Boolean));
    if (!words.length) return dashboard();
    stopTimer();
    const weights = S().typeWeights || {}, pool = ctx.state.words;
    sess = {
      words, pool, weights, mainN: words.length, i: 0, retry: false, phase: 'q', results: [], wrong: [], t0: Date.now(),
      queue: words.map((w) => ({ w, type: pickType(w, weights, [], pool, words) })),
    };
    ctx.setGuard(() => confirm('Đang ôn tập. Thoát giữa chừng? (Các câu đã trả lời vẫn được lưu)'));
    setKey(onSessKey);
    showQ();
  }

  function showQ() {
    const it = sess.queue[sess.i];
    const q = buildQuestion(it.w, it.type, { pool: sess.pool, session: sess.words });
    sess.cur = it; sess.q = q; sess.phase = 'q';
    const n = sess.queue.length, pct = Math.round((sess.i / n) * 100);
    const label = sess.retry ? `Ôn lại những từ sai: ${sess.i + 1}/${n}` : `${sess.i + 1}/${sess.mainN}`;
    const sentence = q.blank ? `${esc(q.blank.before)}${BLANK}${esc(q.blank.after)}` : '';
    let body;
    if (q.type === 'R1') body = `<div class="muted">Chọn từ phù hợp với chỗ trống</div><div class="big">${sentence}</div>`;
    else if (q.type === 'R3') body = `<div class="big en">${esc(it.w.word)}</div><div class="ipa">${esc(it.w.ipa)}</div>`;
    else if (q.type === 'R4') body = `<div class="muted">Điền từ còn thiếu</div><div class="big">${sentence}</div><div class="vi">Nghĩa: ${esc(it.w.meaning)}</div><div class="rv-hint">${esc(q.hint)}</div>`;
    else body = `<div class="muted">Gõ từ tiếng Anh có nghĩa:</div><div class="big vi">${esc(it.w.meaning)}</div><div class="rv-hint">${esc(q.hint)}</div>`;
    const input = q.kind === 'choice'
      ? `<div class="col">${q.options.map((o, k) => `<button class="btn rv-opt" data-i="${k}"><kbd>${k + 1}</kbd> ${esc(o.text)}</button>`).join('')}
         <div><button class="btn" id="rv-skip">Mình không nhớ từ này</button></div></div>`
      : `<div class="row"><input type="text" id="rv-in" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Gõ đáp án rồi nhấn Enter">
         <button class="btn btn-primary" id="rv-check">Kiểm tra</button><button class="btn" id="rv-skip">Mình không nhớ từ này</button></div>`;
    root.innerHTML = `<div class="rv-head row"><span class="muted">${label}</span><div class="rv-prog"><i style="width:${pct}%"></i></div></div>
      <div class="card col">${body}</div>${input}<div id="rv-fb"></div>`;
    root.querySelectorAll('.rv-opt').forEach((b) => { b.onclick = () => choose(+b.dataset.i); });
    $('rv-skip').onclick = () => answer(false, '');
    if (q.kind === 'typed') {
      $('rv-check').onclick = checkInput;
      $('rv-in').focus();
    }
  }

  const choose = (k) => sess.q.options[k] && answer(sess.q.options[k].correct, sess.q.options[k].text, k);
  function checkInput() {
    const v = $('rv-in').value;
    if (v.trim()) answer(checkTyped(v, sess.cur.w.word, sess.q.blank && sess.q.blank.match), v.trim());
  }

  async function answer(ok, given, chosen) {
    if (!sess || sess.phase !== 'q') return;
    sess.phase = 'wait';
    const { cur: it, q } = sess;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    root.querySelectorAll('.rv-opt').forEach((b, k) => {
      b.disabled = true;
      if (q.options[k].correct) b.classList.add('btn-ok');
      else if (k === chosen) b.classList.add('btn-bad');
    });
    root.querySelectorAll('#rv-in,#rv-check,#rv-skip').forEach((x) => { x.disabled = true; });
    let res = null;
    if (!it.retry) { // first attempt only: counts for scheduling
      try {
        res = await ctx.api.answer(it.w.id, ok, q.type);
        if (res.progress) ctx.state.progress = res.progress;
      } catch (e) { ctx.toast(`Lỗi lưu kết quả: ${e.message}`); }
      sess.results.push({ w: it.w, ok, res });
      if (!ok) sess.wrong.push({ w: it.w, type: q.type });
    }
    if (!alive || !sess) return;
    sess.phase = 'fb';
    const w = it.w, b = q.blank;
    const ex = b ? `${esc(b.before)}<b>${esc(b.match)}</b>${esc(b.after)}` : esc(w.example);
    const lvl = it.retry ? 'Ôn luyện thêm — không tính vào lịch ôn tập.'
      : res ? `Cấp ${res.before.level} → Cấp ${res.after.level} · ôn lại ${esc(fmtDue(res.after.dueAt))}` : '';
    $('rv-fb').innerHTML = `<div class="card ${ok ? 'ok' : 'bad'} col">
      <div><b>${ok ? '✓ Chính xác!' : '✗ Chưa đúng'}</b>${!ok && given ? ` <span class="muted">Bạn trả lời: ${esc(given)}</span>` : ''}</div>
      <div><span class="big en">${esc(w.word)}</span> <span class="ipa">${esc(w.ipa)}</span></div>
      <div class="vi">${esc(w.meaning)}</div><div>${ex}</div>
      ${lvl ? `<div class="muted">${lvl}</div>` : ''}
      <div><button class="btn btn-primary" id="rv-next">Tiếp tục <small>(Enter)</small></button></div></div>`;
    $('rv-next').onclick = next;
    $('rv-next').scrollIntoView({ block: 'nearest' });
  }

  function next() {
    if (!sess || sess.phase !== 'fb') return;
    sess.i++;
    if (sess.i >= sess.queue.length) {
      if (!sess.retry && sess.wrong.length) { // practice-only second pass with a different type
        sess.retry = true; sess.i = 0;
        sess.queue = sess.wrong.map(({ w, type }) => ({ w, retry: true, type: pickType(w, sess.weights, [type], sess.pool, sess.words) }));
      } else return result();
    }
    showQ();
  }

  function onSessKey(e) {
    if (!sess || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (sess.phase === 'fb' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); next(); }
    else if (sess.phase === 'q' && sess.q.kind === 'choice' && /^[1-3]$/.test(e.key)) choose(+e.key - 1);
    else if (sess.phase === 'q' && sess.q.kind === 'typed' && e.key === 'Enter') { e.preventDefault(); checkInput(); }
  }

  // ───────────────────────── Result ─────────────────────────
  function result() {
    ctx.setGuard(null);
    setKey((e) => { if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); dashboard(); } });
    const { results, t0 } = sess, good = results.filter((r) => r.ok).length;
    const sec = Math.round((Date.now() - t0) / 1000);
    const rows = results.map(({ w, ok, res }) => `<tr><td><b>${esc(w.word)}</b><div class="muted">${esc(w.meaning)}</div></td>
      <td class="${ok ? 'ok' : 'bad'}">${ok ? '✓' : '✗'}</td>
      <td>${res ? `Cấp ${res.after.level}` : '–'}</td><td>${res ? esc(fmtDue(res.after.dueAt)) : '–'}</td></tr>`).join('');
    root.innerHTML = `<div class="card col"><div class="big">Hoàn thành!</div>
      <div>Đúng <b class="ok">${good}/${results.length}</b> · Thời gian: ${Math.floor(sec / 60)} phút ${sec % 60} giây</div></div>
      <div class="card"><table><thead><tr><th>Từ</th><th>Kết quả</th><th>Cấp mới</th><th>Ôn lại</th></tr></thead><tbody>${rows}</tbody></table></div>
      <button class="btn btn-primary" id="rv-back">Về trang ôn tập <small>(Enter)</small></button>`;
    $('rv-back').onclick = dashboard;
  }

  return () => { alive = false; stopTimer(); setKey(null); ctx.setGuard(null); };
}
