// Pure link logic (no DOM at import time) so it can be tested in Node.
// A notes link is either a web address the browser can open, a path on the owner's computer
// (which a browser can never open - GitHub Pages has no access to the file system) or a typo.
const WEB = /^https?:\/\//i;
const LOCAL = /^(?:[a-z]:[\\/]|\\\\|\/(?:Users|home|Volumes|mnt|media)\/|file:|~[\\/]|\.{1,2}[\\/])/i;
const BARE_DOMAIN = /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/:?#].*)?$/i;
export const LOCAL_MSG = 'This is a file path on your computer. A browser cannot open it: use Copy path, or paste a OneDrive or web link instead.';
export function classifyLink(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return { kind: 'empty', href: '', msg: '' };
  if (LOCAL.test(s)) return { kind: 'local', href: '', msg: LOCAL_MSG };
  if (WEB.test(s)) {
    try { new URL(s); return { kind: 'web', href: s, msg: '' }; }
    catch (e) { return { kind: 'invalid', href: '', msg: 'That web address is not valid.' }; }
  }
  if (BARE_DOMAIN.test(s)) {
    const u = 'https://' + s;
    try { new URL(u); return { kind: 'web', href: u, msg: '' }; } catch (e) { /* fall through */ }
  }
  return { kind: 'invalid', href: '', msg: 'Not a web link. Start it with https:// (OneDrive addresses work too).' };
}
export const isOpenable = raw => classifyLink(raw).kind === 'web';
// Clipboard with a fallback for browsers that block the async API (the app is offline-first, so no library).
export async function copyText(text) {
  const s = String(text ?? '');
  if (!s) return false;
  try { await navigator.clipboard.writeText(s); return true; } catch (e) { /* fall back below */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = s; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove(); return ok;
  } catch (e) { return false; }
}
