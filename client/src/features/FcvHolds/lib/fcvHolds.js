// Pure helpers for the JotForm sync's holds page (VG-202611-528). The sync
// (tvcri/vg-sync, src/jotform-vg) writes the holds and carries out staff
// answers on its next pass; the page reads holds, reports and remembered
// answers, and posts answers.

// The remembered-answer key, as the sync and VG build it: role, village (''
// for none) and the normalized typed name.
const matchKey = (role, villageId, nameKey) => `${role}|${villageId ?? ''}|${nameKey}`

export const indexNameMatches = (matches) =>
  new Map((matches ?? []).map(m => [matchKey(m.role, m.villageId, m.nameKey), m]))

// The answer staff gave, or null: on an open hold, one the sync has not
// carried out yet (it does within 5 minutes). A name answer lives in
// fcv_name_match, a date answer on the report.
export function answerFor (hold, matchesByKey, reportsById) {
  if (hold.kind === 'name') {
    const m = matchesByKey.get(matchKey(hold.role, hold.villageId, hold.nameKey))
    if (!m) return null
    if (m.ignore) return { kind: 'ignore' }
    // A name that stands for several members (a couple visited together).
    if (Array.isArray(m.personIds) && m.personIds.length >= 2) {
      return { kind: 'split', personIds: m.personIds.map(String) }
    }
    return { kind: 'match', personId: String(m.personId) }
  }
  if (hold.kind === 'date') {
    const d = reportsById.get(String(hold.submissionId))?.decision
    return d === 'accept' || d === 'ignore' ? { kind: d } : null
  }
  return null
}

// The reports a hold covers, in the order they were sent. A name hold lists
// them in detail.submissionIds; null when the sync did not say (an older
// sync), so the page can say it doesn't know rather than show none.
export function reportsFor (hold, reportsById) {
  const ids = hold.kind === 'name'
    ? hold.detail?.submissionIds
    : (hold.submissionId != null ? [hold.submissionId] : null)
  if (!Array.isArray(ids)) return null
  return ids.map(id => reportsById.get(String(id))).filter(Boolean)
}

// How many of a name hold's reports still wait on the name, and how many
// staff ignored one by one. The sync keeps listing ignored reports (so Undo
// works while the hold is open) and counts them apart in detail.ignoredCount.
// The loaded reports win when they are there: they show an ignore at once,
// before the sync's next pass recounts.
export function reportTally (hold, reports) {
  if (Array.isArray(reports) && reports.length) {
    const ignored = reports.filter(r => r.decision === 'ignore').length
    return { waiting: reports.length - ignored, ignored }
  }
  return { waiting: hold.detail?.reportCount ?? 0, ignored: hold.detail?.ignoredCount ?? 0 }
}

// An open name hold whose every report staff ignored: nothing waits on the
// name, so it doesn't count as waiting. It stays open until the name is
// matched or ignored, or JotForm edits or deletes its reports.
export function allReportsIgnored (hold, reports) {
  if (hold.kind !== 'name' || hold.state !== 'open') return false
  const { waiting, ignored } = reportTally(hold, reports)
  return waiting === 0 && ignored > 0
}

// Civil dates (YYYY-MM-DD, or JotForm's 'YYYY-MM-DD HH:MM:SS' Eastern wall
// clock): never through a local-time Date.
const civil = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null)
const dayNumber = (ymd) => {
  const [y, m, d] = ymd.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86400000
}

export function formatDate (s, { year = true } = {}) {
  const ymd = civil(s)
  if (!ymd) return ''
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    timeZone: 'UTC', month: 'short', day: 'numeric', ...(year && { year: 'numeric' }),
  })
}

// Days from the visit to the day the report was sent: positive when sent
// after the visit.
export function daysLate (visitDate, submittedAt) {
  const v = civil(visitDate)
  const s = civil(submittedAt)
  if (!v || !s) return null
  return dayNumber(s) - dayNumber(v)
}

export function dateProblem (hold) {
  const n = daysLate(hold.detail?.visitDate, hold.detail?.submittedAt)
  if (n == null) return 'The visit date looks wrong'
  if (n < 0) return `Visit dated ${-n} ${-n === 1 ? 'day' : 'days'} after the report was sent`
  return `Sent ${n} days after the visit`
}

export const roleLabel = (role) => (role === 'volunteer' ? 'volunteer' : 'member')

// What a person-search box should try for what staff typed: an email as an
// email; one word as a last name and as a first name; several words as
// first + last together, then each alone. The API ANDs its filters, so each
// is its own request.
export function searchQueries (term) {
  const t = String(term ?? '').trim()
  if (t.length < 2) return []
  if (t.includes('@')) return [{ email: t }]
  const words = t.split(/\s+/).filter(Boolean)
  if (words.length === 1) return [{ lastName: words[0] }, { firstName: words[0] }]
  const first = words[0]
  const last = words[words.length - 1]
  return [{ firstName: first, lastName: last }, { lastName: last }, { firstName: first }]
}

// Where the search box starts: the volunteer's email when the form had one
// (the strongest lookup), else the typed name's last word.
export function initialSearch (hold) {
  if (hold.role === 'volunteer' && hold.detail?.email) return hold.detail.email
  // The last word with two letters or more: a stray initial ("Albrektson a")
  // searches nothing.
  const words = String(hold.rawName ?? '').trim().split(/\s+/).filter(w => (w.match(/\p{L}/gu) ?? []).length >= 2)
  return words.length ? words[words.length - 1] : ''
}

// Search rows for people who hold the hold's role. A stored status means a
// base member/volunteer row, which is what VG checks before accepting an
// answer (Dropped included; holders of read_inactive see it).
export function withRole (rows, role) {
  const col = role === 'volunteer' ? 'volunteerStatus' : 'memberStatus'
  return (rows ?? []).filter(r => r[col] != null)
}

export function statusLine (row, role) {
  const status = role === 'volunteer' ? row.volunteerStatus : row.memberStatus
  return [row.village?.name, status ? `${status} ${roleLabel(role)}` : null, row.deceased ? 'Deceased' : null]
    .filter(Boolean).join(' · ')
}

// Merge several result lists, first list first, without repeats.
export function mergeResults (lists) {
  const seen = new Set()
  const out = []
  for (const list of lists) {
    for (const r of list ?? []) {
      const id = String(r.personId)
      if (seen.has(id)) continue
      seen.add(id)
      out.push(r)
    }
  }
  return out
}

export function searchTextOf (hold, reports, villageName) {
  return [hold.rawName, hold.detail?.email, villageName,
    ...(reports ?? []).flatMap(r => [r.rawVolunteerName, r.rawMemberName, r.volunteerEmail])]
    .filter(v => typeof v === 'string').join(' ').toLowerCase()
}

// "A", "A and B", "A, B and C".
export function joinNames (names) {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}
