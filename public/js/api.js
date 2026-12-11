async function j(method, url, body) {
  const r = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || r.statusText);
  return d;
}

export const getState = () => j('GET', '/api/state');
export const getDue = () => j('GET', '/api/due');
export const commitLesson = (save, known) => j('POST', '/api/learn/commit', { save, known });
export const answer = (id, ok, type) => j('POST', '/api/review', { id, ok, type });
export const setStatus = (ids, status) => j('POST', '/api/notebook/status', { ids, status });
export const addWord = (w) => j('POST', '/api/words', w);
export const updateWord = (id, w) => j('PUT', `/api/words/${id}`, w);
export const deleteWord = (id) => j('DELETE', `/api/words/${id}`);
export const saveSettings = (s) => j('PUT', '/api/settings', s);
export const importBackup = (data) => j('POST', '/api/import', data);
export const EXPORT_URL = '/api/export';
export const checkUpdate = () => j('GET', '/api/update');
export const runUpdate = () => j('POST', '/api/update');
