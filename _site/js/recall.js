// INTEG active-recall scheduling. Dates are local calendar dates (not elapsed UTC hours).
export const RECALL_INTERVALS = [1, 3, 7, 14, 30];

export function addCalendarDays(day, count) {
  const [y, m, d] = String(day).slice(0, 10).split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + count));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

export function rollSunday(day) {
  const [y, m, d] = String(day).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0 ? addCalendarDays(day, 1) : day;
}

const baseInterval = rating => rating === 'forgot' ? 1 : rating === 'partly' ? 3 : rating === 'got-it' ? 7 : 1;
const evidenceVote = value => value < 60 ? -1 : value >= 80 ? 1 : 0;

// Step one rung only when all available topic-level signals agree. A missing or mixed signal
// leaves the rating-based interval alone. A direct "Forgot" rating always stays at one day.
export function adaptiveInterval(rating, trackerMastery, quizAccuracy) {
  const base = baseInterval(rating);
  if (rating === 'forgot') return 1;
  const votes = [trackerMastery, quizAccuracy].filter(Number.isFinite).map(evidenceVote);
  if (!votes.length || votes.some(v => v === 0) || votes.some(v => v !== votes[0])) return base;
  const index = RECALL_INTERVALS.indexOf(base);
  const shifted = Math.max(0, Math.min(RECALL_INTERVALS.length - 1, index + votes[0]));
  return RECALL_INTERVALS[shifted];
}

export function nextDueDate({ completedAt, attemptNo, rating, trackerMastery = null, quizAccuracy = null }) {
  const day = String(completedAt || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return '';
  // Fixed first and second checkpoints. The third completed recall is the Day 3 checkpoint;
  // adaptive scheduling starts after it.
  const interval = attemptNo === 1 ? 1 : attemptNo === 2 ? 3 : adaptiveInterval(rating, trackerMastery, quizAccuracy);
  return rollSunday(addCalendarDays(day, interval));
}

export function lastStudyDayBefore(day) {
  let previous = addCalendarDays(day, -1);
  if (new Date(`${previous}T00:00:00Z`).getUTCDay() === 0) previous = addCalendarDays(previous, -1);
  return previous;
}

// Only explicitly topic-linked assessments can pull a due date forward. Keep an already-earlier
// due date; don't retroactively schedule a missed pre-exam day.
export function pullDueBeforeAssessment(normalDue, events, topicId, today, notBefore = today) {
  if (!normalDue) return '';
  // Keep a missed pre-assessment recall overdue after the assessment date passes. The event
  // must be on/after the last completed recall, so old assessments never pull a new cycle back.
  const eligible = (events || []).filter(e => e.topicId === topicId && e.date >= notBefore && e.date < normalDue)
    .sort((a, b) => a.date.localeCompare(b.date));
  for (const event of eligible) {
    const day = lastStudyDayBefore(event.date);
    if (day < normalDue) return day;
  }
  return normalDue;
}

export function dueStatus(day, today) {
  if (!day) return 'not-scheduled';
  return day < today ? 'overdue' : day === today ? 'due' : 'upcoming';
}
