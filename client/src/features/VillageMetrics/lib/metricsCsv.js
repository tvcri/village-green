// CSV column definitions and filename construction for the Village Metrics
// exports. Pure — no Vue, no DOM. Pairs with shared/lib/csvUtils.js, which
// already handles RFC-4180 quoting.

export const CHART_COLUMNS = [
  { header: 'Label', key: 'label' },
  { header: 'Value', key: 'value' },
  { header: 'Pct', key: 'pct' },
]

// People tables (rows from friendsView.mergePeople): one column per number,
// time in minutes so a spreadsheet can sum it. A null cell exports blank, and
// a program the page does not have exports no columns at all.
const PEOPLE_HEADERS = {
  member: { name: 'Member', friendsCount: 'Contacts', others: 'Volunteers' },
  volunteer: { name: 'Volunteer', friendsCount: 'Reports', others: 'Members' },
}

export function peopleColumns (kind, { serviceRequests = true, friends = true } = {}) {
  const h = PEOPLE_HEADERS[kind]
  return [
    { header: h.name, key: 'fullName' },
    ...(serviceRequests ? [{ header: 'Completed', key: 'completed' }] : []),
    ...(friends
      ? [
          { header: h.friendsCount, key: 'friendsCount' },
          { header: 'Time spent (minutes)', key: 'timeSpentMinutes' },
          { header: h.others, key: 'othersCount' },
        ]
      : []),
  ]
}

// pct arrives as a fraction (0..1); the screen shows it rounded to a whole
// percent, so the CSV matches rather than leaking float noise.
export function chartCsvRows (rows) {
  return rows.map(r => ({
    label: r.label,
    value: r.value,
    pct: `${Math.round((r.pct ?? 0) * 100)}%`,
  }))
}

function slug (text) {
  return String(text)
    .toLowerCase()
    .replace(/'/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

// State is in the filename because it is baked into the contents: without it,
// four downloads at different filters all land as `categories.csv`.
export function csvFilename ({ villageName, table, state, start, end }) {
  const parts = [slug(villageName || 'village'), table]
  if (state) parts.push(state)
  parts.push(start, end)
  return `${parts.join('-')}.csv`
}
