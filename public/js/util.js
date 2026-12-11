// Shared helpers. Modules import from here (never from app.js, to avoid an import cycle).
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const k = Math.floor(Math.random() * (i + 1));
    [a[i], a[k]] = [a[k], a[i]];
  }
  return a;
}

// "sau 5 phút", "sau 2 giờ", "15/12 17:41"
export function fmtDue(iso, now = new Date()) {
  const t = new Date(iso);
  const min = Math.round((t - now) / 60000);
  if (min <= 0) return 'đến hạn';
  if (min < 60) return `sau ${min} phút`;
  if (min < 23 * 60 + 30) return `sau ${Math.round(min / 60)} giờ`;
  const p = (n) => String(n).padStart(2, '0');
  return `${p(t.getDate())}/${p(t.getMonth() + 1)} ${p(t.getHours())}:${p(t.getMinutes())}`;
}
