// Browser configuration must be explicit. Never silently fall back to a production backend.
const supplied = window.CONFIG || {};
const CONFIG = {
  url: String(supplied.url || '').trim(),
  key: String(supplied.key || '').trim()
};
// Never accept a Supabase secret/service-role key in browser code.
const problem = !/^https:\/\/[^ ]+\.supabase\.co\/?$/.test(CONFIG.url) || !CONFIG.key || /^PASTE/i.test(CONFIG.key)
  ? 'Supabase setup is incomplete. Set the project URL and publishable key in web/config.js, then reload.'
  : /^(sb_secret_|eyJ)/.test(CONFIG.key) ? 'A secret/service-role key must never be used in the browser. Use the Supabase publishable key in web/config.js.' : '';
if (problem) {
  const main = document.querySelector('main');
  if (main) main.innerHTML = '<div class="msg" role="alert">' + problem + '</div>';
  throw new Error(problem);
}
const db = supabase.createClient(CONFIG.url, CONFIG.key);
const $ = id => document.getElementById(id);
const rs = p => 'Rs ' + (p / 100).toFixed(2);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const uuid = () => ([1e7]+-1e3+-4e3+-8e3+-1e11).replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
const say = t => { $('msg').textContent = t || ''; $('msg').hidden = !t; };
async function rpc(name, args) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 10000);
  try { const { data, error } = await db.rpc(name, args).abortSignal(stop.signal); if (error) throw error; return data; }
  finally { clearTimeout(timer); }
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
