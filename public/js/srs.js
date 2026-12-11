// Spaced-repetition scheduling. Pure functions, no imports: runs in browser and Node.
export const INTERVALS_MIN = [1, 10, 60, 540, 1440, 4320, 11520, 28800, 72000, 180000];
export const GOLDEN_MIN = 10;
export const WRONG_RETRY_MIN = 10;

const MIN = 60000;
const plus = (now, min) => new Date(now.getTime() + min * MIN).toISOString();
const ms = (iso) => new Date(iso).getTime();

export function intervalMin(step) {
  return step <= 10 ? INTERVALS_MIN[Math.max(1, step) - 1] : 180000 * 2.5 ** (step - 10);
}

export function levelOf(step) {
  return step <= 4 ? 1 : step >= 8 ? 5 : step - 3;
}

export function firstStepOfLevel(lv) {
  return [2, 2, 5, 6, 7, 8][Math.min(5, Math.max(1, lv))];
}

export function onLearned(now) {
  return { status: 'active', step: 2, dueAt: plus(now, 10), lapses: 0, addedAt: now.toISOString(), history: [] };
}

// Wrong → drop 2 levels and re-check after 10 min. If the drop lands on level 2+, that re-check is a
// "relearn" check: passing it keeps the (dropped) level and waits that level's full interval, so a wrong
// answer always costs 2 levels. On level 1 the 10-min re-check is simply the normal 10-min review.
export function onAnswer(rec, ok, type, now) {
  const history = [...(rec.history || []), { at: now.toISOString(), step: rec.step, ok: !!ok, type }].slice(-50);
  const { relearn, ...base } = rec;
  if (ok) {
    if (relearn) return { ...base, dueAt: plus(now, intervalMin(rec.step)), history };
    const step = rec.step + 1;
    return { ...base, step, dueAt: plus(now, intervalMin(step)), history };
  }
  const level = Math.max(1, levelOf(rec.step) - 2);
  const out = { ...base, step: firstStepOfLevel(level), dueAt: plus(now, WRONG_RETRY_MIN), lapses: (rec.lapses || 0) + 1, history };
  if (level >= 2) out.relearn = true;
  return out;
}

export function isDue(rec, now) {
  return !!rec && rec.status === 'active' && ms(rec.dueAt) <= now.getTime();
}

export function dueIds(progress, now) {
  return Object.entries(progress.words || {})
    .filter(([, r]) => isDue(r, now))
    .sort((a, b) => ms(a[1].dueAt) - ms(b[1].dueAt))
    .map(([id]) => Number(id));
}

export function levelCounts(progress) {
  const c = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of Object.values(progress.words || {})) if (r.status === 'active') c[levelOf(r.step)]++;
  return c;
}

export function nextSlot(progress, now) {
  const recs = Object.values(progress.words || {}).filter((r) => r.status === 'active' && !isDue(r, now));
  if (!recs.length) return null;
  const at = Math.min(...recs.map((r) => ms(r.dueAt)));
  const count = recs.filter((r) => ms(r.dueAt) <= at + GOLDEN_MIN * MIN).length;
  return { at: new Date(at).toISOString(), count };
}

export function localDay(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

export function addStreakDay(days, now) {
  return [...new Set([...(days || []), localDay(now)])].sort();
}

export function streakCount(days, now) {
  const set = new Set(days || []);
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!set.has(localDay(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (set.has(localDay(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
