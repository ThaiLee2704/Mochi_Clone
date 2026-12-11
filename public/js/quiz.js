// Quiz helpers: variants / blanking / typed-answer check / question building. Pure functions (no DOM).
import { shuffle } from './util.js';

const norm = (s) => String(s ?? '').normalize('NFC').replace(/[’‘]/g, "'").trim().replace(/\s+/g, ' ').toLowerCase();
const fold = (s) => norm(s).normalize('NFD').replace(/[̀-ͯ]/g, ''); // accent-insensitive compare
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// "tooth/teeth"→["tooth","teeth"]; "air conditioner (AC)"→["air conditioner","AC"]; "navy (blue)"→["navy blue","navy"]
export function variants(word) {
  const out = [];
  for (const part of String(word ?? '').split('/')) {
    const m = part.trim().match(/^(.*?)\s*\(([^)]*)\)\s*(.*)$/);
    if (!m) { out.push(part.trim()); continue; }
    const base = `${m[1]} ${m[3]}`.trim();
    const par = m[2].trim();
    if (par && par === par.toUpperCase() && /[A-Z]/.test(par)) out.push(base, par); // abbreviation
    else out.push(par ? `${base} ${par}` : base, base);
  }
  return [...new Set(out.map((v) => v.replace(/\s+/g, ' ')).filter(Boolean))];
}

const IRREG = { be: 'am|is|are|was|were|been|being', go: 'went|gone', do: 'did|done', have: 'had', take: 'took|taken', put: 'put', get: 'got|gotten', make: 'made', come: 'came', see: 'saw|seen', give: 'gave|given', run: 'ran', eat: 'ate|eaten', write: 'wrote|written', lie: 'lay|lain' };
const VOWELS = 'aeiou';

// regex source matching a token and its common inflections
function inflect(t) {
  const e = escRe(t), last = t.slice(-1), alts = [`${e}(?:s|es|ed|ing)?`];
  if (t.length <= 2) return e; // "I" must not match "is"
  if (last === 'e') alts.push(`${e}d`, `${escRe(t.slice(0, -1))}ing`);
  if (t.endsWith('ie')) alts.push(`${escRe(t.slice(0, -2))}ying`);
  if (last === 'y' && t.length > 1 && !VOWELS.includes(t.slice(-2, -1))) alts.push(`${escRe(t.slice(0, -1))}(?:ies|ied)`);
  if (/[a-z]/.test(last) && !VOWELS.includes(last)) alts.push(`${e}${escRe(last)}(?:ed|ing|er)`);
  if (IRREG[t.toLowerCase()]) alts.push(IRREG[t.toLowerCase()]);
  return `(?:${alts.join('|')})`;
}

function variantRegex(v) {
  const toks = v.split(/\s+/).filter(Boolean);
  const lit = (a) => a.map(escRe).join('\\s+');
  let alts;
  if (toks.length === 1) alts = [inflect(toks[0])];
  else alts = [`${inflect(toks[0])}\\s+${lit(toks.slice(1))}`, `${lit(toks.slice(0, -1))}\\s+${inflect(toks[toks.length - 1])}`];
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts.join('|')})(?![\\p{L}\\p{N}])`, 'iu');
}

// → {before, match, after} | null
export function findBlank(word, example) {
  const text = String(example ?? '').replace(/[’‘]/g, "'");
  let best = null;
  for (const v of variants(word)) {
    const m = variantRegex(v).exec(text);
    if (m && (!best || m.index < best.index || (m.index === best.index && m[0].length > best[0].length))) best = m;
  }
  if (!best) return null;
  return { before: text.slice(0, best.index), match: best[0], after: text.slice(best.index + best[0].length) };
}

export function checkTyped(input, word, match) {
  const x = fold(input);
  if (!x) return false;
  return [...variants(word), ...(match ? [match] : [])].some((v) => fold(v) === x);
}

// first letter + underscores, spaces kept: "tooth" → "t _ _ _ _"
export function maskHint(answer) {
  return [...String(answer ?? '')].map((c, i) => (c === ' ' ? ' ' : /[\p{L}\p{N}]/u.test(c) ? (i === 0 ? c : '_') : c)).join(' ').replace(/ {2,}/g, '   ');
}

const baseOf = (w) => variants(w.word)[0] || w.word;
const sameKey = (w) => variants(w.word).map(norm);

// Distractors: prefer `session` words, then same topic, then random. Never same word text / same meaning as `word`.
export function pickDistractors(word, pool, n = 2, by = 'word', session = []) {
  const ans = new Set(sameKey(word)), mean = norm(word.meaning);
  const sess = new Set(session.map((w) => w.id));
  const seen = new Set();
  const tier = (w) => (sess.has(w.id) ? 0 : w.topic && w.topic === word.topic ? 1 : 2);
  const cands = shuffle(pool).filter((w) => w.id !== word.id && w.meaning && norm(w.meaning) !== mean && !sameKey(w).some((k) => ans.has(k)));
  const out = [];
  for (const w of cands.map((c, i) => [tier(c), i, c]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2])) {
    const key = by === 'meaning' ? norm(w.meaning) : norm(baseOf(w));
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(w);
    if (out.length >= n) break;
  }
  return out;
}

// Choose a question type by weights; R1/R4 need a blankable example, R3 needs distractors (when pool given).
export function pickType(word, weights = {}, exclude = [], pool = null, session = []) {
  const blank = !!findBlank(word.word, word.example);
  const ok = (t) => !exclude.includes(t)
    && (t === 'R1' ? blank && (!pool || pickDistractors(word, pool, 2, 'word', session).length >= 2)
      : t === 'R4' ? blank
        : t === 'R3' ? !pool || pickDistractors(word, pool, 2, 'meaning', session).length >= 2 : true);
  const types = ['R1', 'R2', 'R3', 'R4'].filter(ok);
  if (!types.length) return 'R2';
  const w = types.map((t) => Math.max(0, Number(weights[t]) || 0));
  let r = Math.random() * (w.reduce((a, b) => a + b, 0) || 1);
  if (!w.some((x) => x > 0)) return types[Math.floor(Math.random() * types.length)];
  for (let i = 0; i < types.length; i++) if ((r -= w[i]) < 0) return types[i];
  return types[types.length - 1];
}

// ctx = { pool: [Word] (all words), session: [Word] }.
// → { type, kind:'choice'|'typed', word, answer, blank, options:[{text,correct}], hint }
export function buildQuestion(word, type, ctx = {}) {
  const pool = ctx.pool || [], session = ctx.session || [];
  const blank = findBlank(word.word, word.example);
  const q = { type, word, answer: baseOf(word), blank, options: [], hint: '' };
  const choose = (by, text) => {
    const d = pickDistractors(word, pool, 2, by, session);
    return d.length >= 2 ? shuffle([{ text: text(word), correct: true }, ...d.map((w) => ({ text: text(w), correct: false }))]) : null;
  };
  if (type === 'R1' && blank) { const o = choose('word', baseOf); if (o) return { ...q, kind: 'choice', options: o }; }
  if (type === 'R3') { const o = choose('meaning', (w) => w.meaning); if (o) return { ...q, kind: 'choice', options: o }; }
  if (type === 'R4' && blank) return { ...q, kind: 'typed', hint: maskHint(q.answer) };
  return { ...q, type: 'R2', kind: 'typed', hint: maskHint(q.answer) }; // fallback
}
