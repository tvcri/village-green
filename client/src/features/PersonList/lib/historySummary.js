// Summary lines for the person page's History (VG-202612-562).

// All seven stored statuses, in lifecycle order. Counted as stored: the three
// cancels stay separate (CLAUDE.md, "Service request statuses").
export const SR_STATUSES = [
  'Open', 'Confirmed', 'Completed', 'Unmatched',
  'Member cancelled', 'Volunteer cancelled', 'Hub cancelled'
]

// [{ status, count }] in SR_STATUSES order, zero counts dropped. A status
// outside the seven still counts, after them, so the total always adds up.
export function srStatusCounts (rows) {
  const counts = new Map()
  for (const r of rows ?? []) counts.set(r.status, (counts.get(r.status) ?? 0) + 1)
  const known = SR_STATUSES.filter(s => counts.has(s)).map(status => ({ status, count: counts.get(status) }))
  const other = [...counts.keys()].filter(s => !SR_STATUSES.includes(s)).map(status => ({ status, count: counts.get(status) }))
  return [...known, ...other]
}

// A volunteer's report with two members comes back as two rows (one per
// member), so reports and time count each submission once.
export function friendTotals (rows) {
  const minutesBySubmission = new Map()
  for (const r of rows ?? []) minutesBySubmission.set(r.submissionId, r.timeSpentMinutes ?? 0)
  let minutes = 0
  for (const m of minutesBySubmission.values()) minutes += m
  return { reports: minutesBySubmission.size, minutes }
}
