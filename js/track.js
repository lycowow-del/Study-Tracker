// Which tracker an entry belongs to: CPALE self-review or the Integ course.
// Pure logic (no DOM or IndexedDB) so it can be tested in Node.
// An entry without a track is CPALE, so older records and backups stay valid.
export const TRACKS = ['cpale', 'integ'];
export const TRACK_NAMES = { cpale: 'CPALE', integ: 'Integ' };
export const normTrack = v => (String(v || '').toLowerCase() === 'integ' ? 'integ' : 'cpale');
export const trackOf = r => normTrack(r && r.track);
export const trackLabel = t => TRACK_NAMES[normTrack(t)];
export const isTrackFilter = v => TRACKS.includes(String(v || ''));
// An empty or unknown filter returns every row.
export function byTrack(list, track) {
  const t = String(track || '');
  return isTrackFilter(t) ? list.filter(r => trackOf(r) === t) : list.slice();
}
// Logged Integ results of one assessment type. Used to fill a grade component.
export const entriesForType = (list, subject, typeId) =>
  list.filter(a => !a.removedAt && trackOf(a) === 'integ' && a.subject === subject && a.typeId === typeId);
// Average of the scores that exist. A blank score is work not yet done, so it is skipped, not counted as zero.
export function typeAverage(scores) {
  const v = (scores || []).filter(x => Number.isFinite(x));
  return { n: v.length, avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null };
}
