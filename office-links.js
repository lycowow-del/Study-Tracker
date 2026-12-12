// Turn a local file path (often pasted with "Copy as path") into a desktop app link.
// The link opens the installed Office app or the Edge PDF viewer, never the online version.
const DESKTOP = /^(ms-word:|ms-excel:|ms-powerpoint:|microsoft-edge:)/i;
const OFFICE = /\.(docx?|xlsx?|csv|pptx?|pdf)$/i;

export function toDesktopFileUri(inputPath) {
  if (!inputPath) return '';
  // 1. Remove the quotes that Windows adds with "Copy as path". A quoted path can carry more than one.
  let clean = String(inputPath).trim().replace(/^["']+|["']+$/g, '');
  // 2. Keep web links and links that are already desktop links.
  if (/^(https?:|ms-word:|ms-excel:|ms-powerpoint:|microsoft-edge:)/i.test(clean)) return clean;
  // 3. Windows backslashes become slashes. Spaces and special characters are encoded.
  let normalized = clean.replace(/\\/g, '/');
  if (/^[a-zA-Z]:\//.test(normalized)) normalized = 'file:///' + encodeURI(normalized);
  else if (/^\/\//.test(normalized)) normalized = 'file:' + encodeURI(normalized);
  else if (/^\//.test(normalized)) normalized = 'file://' + encodeURI(normalized);
  else if (/^file:/i.test(normalized)) normalized = encodeURI(normalized);
  // 4. Match the file type to its desktop app.
  if (/\.(doc|docx)$/i.test(clean)) return `ms-word:ofe|u|${normalized}`;
  if (/\.(xls|xlsx|csv)$/i.test(clean)) return `ms-excel:ofe|u|${normalized}`;
  if (/\.(ppt|pptx)$/i.test(clean)) return `ms-powerpoint:ofe|u|${normalized}`;
  if (/\.pdf$/i.test(clean)) return `microsoft-edge:${normalized}`;
  return normalized;
}

export function isDesktopProtocolLink(url) {
  return DESKTOP.test(String(url || ''));
}

export const isOfficePath = raw => OFFICE.test(String(raw || '').trim().replace(/^["']+|["']+$/g, ''));
