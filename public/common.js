export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const euros = c => (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: c % 100 ? 2 : 0 }) + ' €';
export const time = m => `${Math.floor(m / 60)}\u00a0h${m % 60 ? '\u00a0' + String(m % 60).padStart(2, '0') : ''}`;
export const long = m => (m < 60 ? `${m} min` : time(m));
export const date = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Intl.DateTimeFormat('fr-FR', { ...o, timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'));
export const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const weekday = d => new Date(d + 'T00:00:00Z').getUTCDay() || 7;
export const mediaUrl = src => globalThis.DEMO_URL?.(src) || src;
export async function sendFile(blob) {
  if (globalThis.DEMO_UPLOAD) return globalThis.DEMO_UPLOAD(blob);
  let r;
  try { r = await fetch('/api/pro/media', { method: 'POST', headers: { 'content-type': blob.type.split(';')[0] }, body: blob }); }
  catch { throw Object.assign(new Error('L’envoi a été interrompu. Vérifiez votre réseau et réessayez.'), { status: 0 }); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'L’envoi a échoué.'), { status: r.status });
  return d.src;
}
export async function call(method, path, body) {
  let status, data;
  if (globalThis.DEMO_API) ({ status, body: data } = await globalThis.DEMO_API(method, path, body));
  else {
    let r;
    try { r = await fetch('/api' + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) }); }
    catch { throw Object.assign(new Error('Connexion impossible. Vérifiez votre réseau et réessayez.'), { status: 0 }); }
    status = r.status; data = await r.json().catch(() => ({}));
  }
  if (status >= 400) throw Object.assign(new Error(data.error || 'Une erreur est survenue.'), { status });
  return data;
}
