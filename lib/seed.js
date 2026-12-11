// Merge an updated data/words.seed.json into a user's own data/words.json without touching their progress.
// Words are matched by their text (case-insensitive), never by id, so ids (and progress keyed by id) stay stable.
//  - seed word not in local            → added with a new id (unless the user deleted it before)
//  - seed word in local, not edited    → meaning/ipa/example/topic/stage refreshed from the seed
//  - seed word in local, user edited it → left alone
//  - local word not in seed            → left alone (user-added words survive)
export const wordKey = (w) => String(w).trim().toLowerCase();

const FIELDS = ['meaning', 'ipa', 'example', 'topic', 'stage'];

export function mergeSeed(local, seed, deleted = []) {
  const gone = new Set(deleted.map(wordKey));
  const byKey = new Map(local.map((w) => [wordKey(w.word), w]));
  let nextId = local.reduce((m, w) => Math.max(m, w.id), 0) + 1;
  let added = 0, updated = 0;
  const words = local.slice();
  for (const s of seed) {
    const key = wordKey(s.word);
    const mine = byKey.get(key);
    if (!mine) {
      if (gone.has(key)) continue;
      const w = { id: nextId++, word: s.word, sheetKnown: !!s.sheetKnown };
      for (const f of FIELDS) w[f] = s[f] ?? (f === 'stage' ? null : '');
      words.push(w);
      byKey.set(key, w);
      added++;
    } else if (!mine.edited && FIELDS.some((f) => (mine[f] ?? null) !== (s[f] ?? null))) {
      for (const f of FIELDS) mine[f] = s[f] ?? (f === 'stage' ? null : '');
      updated++;
    }
  }
  return { words, added, updated };
}

// For publishing: the user's words.json → a clean seed (no local-only flags).
export function toSeed(words) {
  return words.map(({ edited, ...w }) => w);
}
