import { esc } from './util.js';
import { findBlank, checkTyped, maskHint, variants } from './quiz.js';

const EXIT_MSG = 'Thoát bài học? Tiến độ bài này sẽ không được lưu.';

export async function mount(root, ctx) {
  let L = null; // current lesson, null on home
  let topics = []; // topic groups shown on home (index → group)

  const learned = (w) => w.sheetKnown || !!ctx.state.progress.words[w.id];
  const key = (w) => `${w.stage ?? 6}|${w.topic}`;
  const lessonSize = () => Math.max(1, Number(ctx.state.progress.settings?.lessonSize) || 10);

  // Unlearned words in lesson order: stage → topic (by smallest id in it) → id.
  function ordered() {
    const minId = new Map();
    for (const w of ctx.state.words) {
      const k = key(w);
      if (!minId.has(k) || w.id < minId.get(k)) minId.set(k, w.id);
    }
    return ctx.state.words.slice().sort((a, b) =>
      (a.stage ?? 6) - (b.stage ?? 6) || minId.get(key(a)) - minId.get(key(b)) || a.id - b.id);
  }

  // ---------- home ----------
  function home() {
    L = null;
    ctx.setGuard(null);
    const all = ordered();
    const groups = new Map();
    for (const w of all) {
      const k = key(w);
      if (!groups.has(k)) groups.set(k, { stage: w.stage ?? 0, topic: w.topic || '(không có chủ đề)', words: [] });
      groups.get(k).words.push(w);
    }
    topics = [...groups.values()];
    const unlearnedAll = all.filter((w) => !learned(w));
    const stageIds = [1, 2, 3, 4, 5, 0].filter((s) => topics.some((t) => t.stage === s));
    const size = lessonSize();
    let h = `<div class="card col"><div class="row">
      <button class="btn btn-primary" data-act="next" ${unlearnedAll.length ? '' : 'disabled'}>Học tiếp</button>
      <span class="muted">${unlearnedAll.length ? `${Math.min(size, unlearnedAll.length)} từ tiếp theo · còn ${unlearnedAll.length} từ chưa học` : 'Bạn đã học hết tất cả các từ 🎉'}</span></div></div>`;
    for (const s of stageIds) {
      h += `<div class="card col"><div class="en">${s ? `Giai đoạn ${s}` : 'Khác'}</div>`;
      topics.forEach((t, i) => {
        if (t.stage !== s) return;
        const n = t.words.filter(learned).length;
        const done = n === t.words.length;
        h += `<div class="row"><button class="btn" data-act="topic" data-t="${i}" ${done ? 'disabled' : ''}>${esc(t.topic)}</button>
          <span class="${done ? 'ok' : 'muted'}">${done ? '✓ đã học xong' : ''} ${n}/${t.words.length}</span></div>`;
      });
      h += '</div>';
    }
    root.innerHTML = h;
  }

  // ---------- lesson ----------
  function start(words) {
    if (!words.length) return;
    L = {
      words,
      queue: words.flatMap((w) => [{ w, k: 'flash' }, { w, k: 'retype' }, { w, k: 'fill' }]),
      retry: [], known: new Set(), cur: null, phase: '', round: 0, flipped: false,
    };
    ctx.setGuard(() => confirm(EXIT_MSG));
    next();
  }

  function next() {
    for (;;) {
      if (!L.queue.length) {
        if (!L.retry.length) return end();
        L.queue = L.retry; L.retry = []; L.round++;
      }
      L.cur = L.queue.shift();
      if (!L.known.has(L.cur.w.id)) break;
    }
    L.flipped = false;
    if (L.cur.k === 'flash') flash(); else ask();
    document.activeElement?.blur?.();
    root.querySelector('#ans')?.focus();
  }

  const head = () => {
    const i = L.words.indexOf(L.cur.w) + 1;
    return `<div class="row"><span class="muted">Từ ${i}/${L.words.length}${L.round ? ' · làm lại câu sai' : ''}</span>
      <button class="btn" data-act="quit" style="margin-left:auto">Thoát</button></div>`;
  };
  const exampleHtml = (w) => {
    if (!w.example) return '';
    const b = findBlank(w.word, w.example);
    return b ? `${esc(b.before)}<b>${esc(b.match)}</b>${esc(b.after)}` : esc(w.example);
  };

  function flash() {
    const w = L.cur.w;
    L.phase = 'flash';
    root.innerHTML = `${head()}<div class="card col">
      <div class="en big">${esc(w.word)}</div><div class="ipa">${esc(w.ipa)}</div>
      <div class="vi">${esc(w.meaning)}</div>
      <div id="ex" class="hidden">${exampleHtml(w)}</div>
      ${w.example ? '<div class="muted" id="exhint">Nhấn Space để xem ví dụ</div>' : ''}</div>
      <div class="row"><button class="btn btn-primary" data-act="cont">Tiếp tục (Enter)</button>
      <button class="btn" data-act="known">Mình đã thuộc từ này</button></div>`;
  }

  function flip() {
    const ex = root.querySelector('#ex');
    if (!ex || !L.cur.w.example) return;
    L.flipped = !L.flipped;
    ex.classList.toggle('hidden', !L.flipped);
    root.querySelector('#exhint')?.classList.toggle('hidden', L.flipped);
  }

  function ask() {
    const { w, k } = L.cur;
    L.phase = 'ask';
    const b = k === 'retype' && w.example ? findBlank(w.word, w.example) : null;
    L.match = b?.match;
    const sentence = b ? `<div>${esc(b.before)}<b>_____</b>${esc(b.after)}</div>` : '';
    const hint = k === 'fill' ? `<div class="ipa">Gợi ý: ${esc(maskHint(variants(w.word)[0] || w.word))}</div>` : '';
    root.innerHTML = `${head()}<div class="card col">
      <div class="muted">${k === 'retype' ? 'Gõ lại từ' : 'Điền từ'}</div>
      <div class="vi big">${esc(w.meaning)}</div>${sentence}${hint}
      <input type="text" id="ans" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Gõ từ tiếng Anh rồi nhấn Enter"></div>
      <div class="row"><button class="btn btn-primary" data-act="check">Kiểm tra (Enter)</button></div>`;
  }

  function check() {
    const input = root.querySelector('#ans');
    if (!input || !input.value.trim()) return;
    const { w } = L.cur;
    if (checkTyped(input.value, w.word, L.match)) return next();
    L.retry.push(L.cur);
    L.phase = 'wrong';
    root.innerHTML = `${head()}<div class="card bad col">
      <div class="bad">Chưa đúng. Bạn gõ: ${esc(input.value)}</div>
      <div>Đáp án: <span class="en big">${esc(w.word)}</span> <span class="ipa">${esc(w.ipa)}</span></div>
      <div class="vi">${esc(w.meaning)}</div><div>${exampleHtml(w)}</div>
      <div class="muted">Câu này sẽ được hỏi lại ở cuối bài.</div></div>
      <div class="row"><button class="btn btn-primary" data-act="cont">Tiếp tục (Enter)</button></div>`;
    document.activeElement?.blur?.();
  }

  function end() {
    L.phase = 'end';
    root.innerHTML = `<div class="card col"><div class="en big">Hoàn thành bài học 🎉</div>
      <div class="muted">Chọn những từ muốn lưu vào sổ tay:</div>
      ${L.words.map((w) => {
        const k = L.known.has(w.id);
        return `<label class="row"><input type="checkbox" data-id="${w.id}" ${k ? '' : 'checked'}>
          <span class="en">${esc(w.word)}</span><span class="vi">${esc(w.meaning)}</span>${k ? '<span class="muted">(đã thuộc)</span>' : ''}</label>`;
      }).join('')}
      <div class="row"><button class="btn btn-primary" data-act="save">Lưu vào sổ tay</button>
      <button class="btn" data-act="saveNext">Lưu và học tiếp</button>
      <button class="btn" data-act="quit">Bỏ qua</button></div><div class="bad" id="err"></div></div>`;
  }

  async function save(thenNext) {
    const checked = new Set([...root.querySelectorAll('input[data-id]:checked')].map((c) => Number(c.dataset.id)));
    const saveIds = [...checked];
    const knownIds = L.words.filter((w) => L.known.has(w.id) && !checked.has(w.id)).map((w) => w.id);
    root.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    try {
      const res = await ctx.api.commitLesson(saveIds, knownIds);
      ctx.state.progress = res.progress;
      ctx.toast(`Đã lưu ${saveIds.length} từ vào sổ tay`);
      home();
      if (thenNext) learnNext();
    } catch (e) {
      root.querySelectorAll('button').forEach((b) => { b.disabled = false; });
      const err = root.querySelector('#err');
      if (err) err.textContent = `Lỗi: ${e.message}`;
    }
  }

  const learnNext = () => start(ordered().filter((w) => !learned(w)).slice(0, lessonSize()));

  function onClick(e) {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const act = el.dataset.act;
    if (act === 'next') learnNext();
    else if (act === 'topic') start(topics[Number(el.dataset.t)].words.filter((w) => !learned(w)).slice(0, lessonSize()));
    else if (act === 'cont') next();
    else if (act === 'check') check();
    else if (act === 'known') { L.known.add(L.cur.w.id); next(); }
    else if (act === 'save') save(false);
    else if (act === 'saveNext') save(true);
    else if (act === 'quit') { if (confirm(EXIT_MSG)) home(); }
  }

  function onKey(e) {
    if (!L || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (L.phase === 'flash') {
      if (e.key === ' ') { e.preventDefault(); flip(); }
      else if (e.key === 'Enter') { e.preventDefault(); next(); }
    } else if (L.phase === 'ask' && e.key === 'Enter') { e.preventDefault(); check(); }
    else if (L.phase === 'wrong' && e.key === 'Enter') { e.preventDefault(); next(); }
  }

  root.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  home();
  return () => {
    root.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
    ctx.setGuard(null);
  };
}
