// Pure link logic (no DOM at import time) so it can be tested in Node.
// A notes link is a web address, a desktop Office link, a path on the owner's computer,
// or a typo. Local Office paths become desktop links so they open in the installed app.
import { toDesktopFileUri, isDesktopProtocolLink } from './office-links.js';
const WEB = /^https?:\/\//i;
const LOCAL = /^(?:[a-z]:[\\/]|\\\\|\/(?:Users|home|Volumes|mnt|media)\/|file:|~[\\/]|\.{1,2}[\\/])/i;
const BARE_DOMAIN = /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/:?#].*)?$/i;
export const LOCAL_MSG = 'This is a file path on your computer. A browser cannot open it: use Copy path, or paste a OneDrive or web link instead.';
// Windows "Copy as path" puts a double quote around the path. Drop it before any check,
// so a quoted Office path still gets the "Open in app" button and not a warning.
const unquote = raw => String(raw ?? '').trim().replace(/^["']+/, '').replace(/["']+$/, '');
export function classifyLink(raw) {
  const s = unquote(raw);
  if (!s) return { kind: 'empty', href: '', msg: '' };
  if (isDesktopProtocolLink(s)) return { kind: 'desktop', href: s, msg: '' };
  if (LOCAL.test(s)) {
    const href = toDesktopFileUri(s);
    if (isDesktopProtocolLink(href)) return { kind: 'desktop', href, msg: '' };
    return { kind: 'local', href: '', msg: LOCAL_MSG };
  }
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
export const isOpenable = raw => ['web', 'desktop'].includes(classifyLink(raw).kind);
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
