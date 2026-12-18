// Pure view-model helpers for the Friendly Calls & Visits half of the Village
// Metrics page: no Vue, no DOM. Consumes the `friends` block of the
// VillageMetrics payload (components.schemas.VillageFriendMetrics).
import { CONTACT_TYPES, ACTIVITY_TYPES, activityLabel } from '../../../shared/lib/fcvVocabulary.js'

// Fixed color per category so colors stay stable as filters change.
export const CONTACT_COLORS = {
  'In-Person': '#22c55e',
  Phone: '#0ea5e9',
  Virtual: '#8b5cf6',
}

export const ACTIVITY_COLORS = {
  companionship: '#0ea5e9',
  activity: '#22c55e',
  assistance: '#f59e0b',
  outdoors: '#14b8a6',
  outing: '#8b5cf6',
  dining: '#f97316',
  wellness: '#ec4899',
  pet: '#64748b',
  other: '#94a3b8',
}

// 0 -> '0m', 45 -> '45m', 60 -> '1h', 2490 -> '41h 30m', 75000 -> '1,250h'. No space
// between number and unit, so a narrow cell wraps only between hours and minutes.
export function formatMinutes (min) {
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h === 0) return `${m}m`
  const hours = `${h.toLocaleString('en-US')}h`
  return m === 0 ? hours : `${hours} ${m}m`
}

export function friendsStrip (friends) {
  const t = friends.totals
  return [
    { label: 'Reports', value: t.reports.toLocaleString('en-US') },
    { label: 'Time spent', value: formatMinutes(t.timeSpentMinutes) },
    { label: 'Volunteers reporting', value: t.volunteersActive.toLocaleString('en-US') },
    { label: 'Members contacted', value: t.membersContacted.toLocaleString('en-US') },
  ]
}

const measureOf = (entry, measure) => (entry ? (measure === 'time' ? entry.timeSpentMinutes : entry.reports) : 0)
const display = (value, measure) => (measure === 'time' ? formatMinutes(value) : String(value))

function build (rows, total) {
  const withPct = rows.map(r => ({ ...r, display: display(r.value, r.measure), pct: total > 0 ? r.value / total : 0 }))
  const clean = withPct.map(({ measure: _measure, ...r }) => r)
  const slices = clean.filter(r => r.value > 0).map(({ label, value, color }) => ({ label, value, color }))
  return { slices, rows: clean }
}

// Contact-type split, optionally for one activity. pct is the share of the
// row total, so the rows partition.
export function contactTypeChart (friends, activity, measure) {
  const rows = CONTACT_TYPES.map((type) => {
    const entry = activity === 'all'
      ? friends.byContactType.find(e => e.contactType === type)
      : friends.cells.find(c => c.contactType === type && c.activityType === activity)
    return { label: type, value: measureOf(entry, measure), color: CONTACT_COLORS[type], measure }
  })
  const total = rows.reduce((sum, r) => sum + r.value, 0)
  return build(rows, total)
}

// Activity split, optionally for one contact type. A report counts once per
// activity it lists, so pct is of the report total and may sum past 1.
export function activityChart (friends, contactType, measure) {
  const totalEntry = contactType === 'all'
    ? friends.totals
    : friends.byContactType.find(e => e.contactType === contactType)
  const total = measureOf(totalEntry, measure)
  const rows = ACTIVITY_TYPES.map((code) => {
    const entry = contactType === 'all'
      ? friends.byActivity.find(e => e.activityType === code)
      : friends.cells.find(c => c.contactType === contactType && c.activityType === code)
    return { label: activityLabel(code), value: measureOf(entry, measure), color: ACTIVITY_COLORS[code], measure }
  })
  return { ...build(rows, total), total }
}

// The People tables: one row per person with activity in either program.
// Service-request rows arrive with `count` already legs-adjusted. A null cell
// means no activity in that program (shown as ·); a null array means the page
// does not have that program. The two programs' numbers are never combined.
const PEOPLE_KINDS = {
  member: { friendsCount: 'contacts' },
  volunteer: { friendsCount: 'reports' },
}

export function mergePeople (kind, srRows, friendRows) {
  const keys = PEOPLE_KINDS[kind]
  const byId = new Map()
  const rowFor = (person) => {
    const id = String(person.personId)
    if (!byId.has(id)) {
      byId.set(id, {
        personId: person.personId,
        fullName: person.fullName,
        completed: null,
        friendsCount: null,
        timeSpentMinutes: null,
      })
    }
    return byId.get(id)
  }
  for (const r of srRows ?? []) rowFor(r).completed = r.count
  for (const r of friendRows ?? []) {
    const row = rowFor(r)
    Object.assign(row, {
      friendsCount: r[keys.friendsCount],
      timeSpentMinutes: r.timeSpentMinutes,
    })
  }
  return [...byId.values()].sort((a, b) => a.fullName.localeCompare(b.fullName))
}

// The People tables' sort, for the screen and the PDF alike, so the two
// cannot disagree. field is fullName, completed, friendsCount or
// timeSpentMinutes; a null field leaves the rows as given (name order, from
// mergePeople). order is 1 or -1. A null cell (·) sorts last in both
// directions. Array sort is stable, so ties keep the incoming name order.
// Returns a new array; the input is never mutated.
export function sortPeople (rows, field, order) {
  if (!field) return [...rows]
  const dir = order === -1 ? -1 : 1
  return [...rows].sort((a, b) => {
    const x = a[field]
    const y = b[field]
    if (x == null || y == null) return (x == null) - (y == null)
    const cmp = field === 'fullName' ? x.localeCompare(y) : x - y
    return cmp * dir
  })
}
