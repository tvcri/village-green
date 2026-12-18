// Villages down, Friendly Calls & Visits figures across: the reductions
// behind the Hub page's Summary, Contact Types and Activities tabs. Consumes
// the `friends` block of GET /metrics (components.schemas.MetaFriendMetrics).
//
// A village's figures follow the village page: the reports its own
// volunteers or members took part in. A report involving two villages counts
// in both, so village rows can add up to more than the Hub. The All Villages
// line therefore comes from the Hub figures (hubRow), never a sum of rows,
// and overlapNote() says so when the rows add up to more.
//
// Every row carries `total`: what the row's share bar and percentages are of.
// Contact Types partition a report, so there it is the row sum; Activities do
// not (a report lists several), so there it is the village's reports.
import { CONTACT_TYPES, ACTIVITY_TYPES, activityLabel } from '../../../shared/lib/fcvVocabulary.js'
import { CONTACT_COLORS, ACTIVITY_COLORS, formatMinutes } from '../../VillageMetrics/lib/friendsView.js'

// No colours: these four are not parts of one whole and draw no bar.
export const SUMMARY_SERIES = [
  { key: 'reports', label: 'Reports' },
  { key: 'timeSpentMinutes', label: 'Time spent', csvLabel: 'Time spent (minutes)', format: formatMinutes },
  { key: 'volunteersActive', label: 'Volunteers reporting' },
  { key: 'membersContacted', label: 'Members contacted' },
]

const colored = (key, label, color) => ({ key, label, colorLight: color, colorDark: color })
export const CONTACT_TYPE_SERIES = CONTACT_TYPES.map(t => colored(t, t, CONTACT_COLORS[t]))
export const ACTIVITY_SERIES = ACTIVITY_TYPES.map(c => colored(c, activityLabel(c), ACTIVITY_COLORS[c]))

const measureOf = (entry, measure) => (entry ? (measure === 'time' ? entry.timeSpentMinutes : entry.reports) : 0)

// One village's (or the Hub's) pivots -> the tab's values.
function summaryValues (p) {
  const t = p.totals
  return {
    reports: t.reports, timeSpentMinutes: t.timeSpentMinutes,
    volunteersActive: t.volunteersActive, membersContacted: t.membersContacted,
    total: t.reports,
  }
}

function contactTypeValues (p, activity, measure) {
  const values = {}
  for (const type of CONTACT_TYPES) {
    const entry = activity === 'all'
      ? p.byContactType.find(e => e.contactType === type)
      : p.cells.find(c => c.contactType === type && c.activityType === activity)
    values[type] = measureOf(entry, measure)
  }
  values.total = CONTACT_TYPES.reduce((n, t) => n + values[t], 0)
  return values
}

// With "All", byActivity; for one contact type, its cells (exact: a report
// has one contact type). Never a sum of cells across contact types.
function activityValues (p, contactType, measure) {
  const values = {}
  for (const code of ACTIVITY_TYPES) {
    const entry = contactType === 'all'
      ? p.byActivity.find(e => e.activityType === code)
      : p.cells.find(c => c.contactType === contactType && c.activityType === code)
    values[code] = measureOf(entry, measure)
  }
  values.total = measureOf(contactType === 'all'
    ? p.totals
    : p.byContactType.find(e => e.contactType === contactType), measure)
  return values
}

const VALUES = {
  summary: (p) => summaryValues(p),
  'contact-types': (p, { activity = 'all', measure = 'reports' } = {}) => contactTypeValues(p, activity, measure),
  activities: (p, { contactType = 'all', measure = 'reports' } = {}) => activityValues(p, contactType, measure),
}

function villageRows (friends, tab, opts) {
  const names = new Map(friends.villages.map(v => [v.villageId, v.villageName]))
  return friends.byVillage.map(v => ({
    villageId: v.villageId,
    villageName: names.get(v.villageId) ?? '',
    ...VALUES[tab](v, opts),
  }))
}

export const summaryRows = (friends) => villageRows(friends, 'summary')
export const contactTypeRows = (friends, activity, measure) => villageRows(friends, 'contact-types', { activity, measure })
export const activityRows = (friends, contactType, measure) => villageRows(friends, 'activities', { contactType, measure })

// The All Villages line: the Hub's own figures for the tab.
export const hubRow = (friends, tab, opts) => VALUES[tab](friends, opts)

const amount = (value, measure) => (measure === 'time'
  ? formatMinutes(value)
  : `${value.toLocaleString('en-US')} report${value === 1 ? '' : 's'}`)

// Said only when the rows' totals add up to more than the Hub's. Does not
// claim a count of shared reports: the difference is not one when a report
// involves three villages.
export function overlapNote (rows, hub, measure) {
  const sum = rows.reduce((n, r) => n + r.total, 0)
  if (sum <= hub.total) return ''
  return 'Some reports involve more than one village and count in each, ' +
    `so the rows add up to ${amount(sum, measure)}, not ${amount(hub.total, measure).replace(/ reports?$/, '')}.`
}
