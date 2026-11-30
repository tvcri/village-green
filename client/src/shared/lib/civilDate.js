// Civil calendar-date helpers. serviceDate is a 'YYYY-MM-DD' calendar string,
// NOT an instant. NEVER pass it to new Date(): 'YYYY-MM-DD' parses as UTC
// midnight (off-by-one day in western zones). Use the numeric Date constructor
// (local, no string parsing / tz conversion) instead.

export function dateToServiceDate (d) {
  if (!d) return null
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function serviceDateToDate (s) {
  if (!s) return null
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

// Today as a civil 'YYYY-MM-DD' string in the viewer's local zone. Not
// toISOString(): an evening entry west of UTC would render as tomorrow.
export function todayCivilDate () {
  return dateToServiceDate(new Date())
}

// True for a real 'YYYY-MM-DD' calendar date. Validates the parts directly:
// Date.parse accepts '2026-02-31' by rolling it over to March.
export function isRealCivilDate (s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const [y, m, d] = s.split('-').map(Number)
  if (m < 1 || m > 12) return false
  const date = new Date(y, m - 1, d)
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// 'YYYY-MM-DD' -> 'Apr 25, 2025', for display. Splits the string; never a Date.
export function formatCivilDate (s) {
  if (!s) return ''
  const [y, m, d] = s.split('-').map(Number)
  return `${MONTHS[m - 1]} ${d}, ${y}`
}

// Today's civil 'YYYY-MM-DD' in a named zone (en-CA formats as ISO). For rules
// the server evaluates in a fixed zone, regardless of the viewer's clock zone.
export function todayCivilDateIn (timeZone) {
  return new Date().toLocaleDateString('en-CA', { timeZone })
}

const isLeapYear = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0

// The same calendar date `years` earlier, by string arithmetic (no Date).
// Feb 29 in a non-leap target year clamps to Feb 28, so "within N years"
// never reaches back further than N whole years. Mirrors the API copy in
// api/source/utils/civilDate.js.
export function civilYearsAgo (today, years) {
  const [y, m, d] = today.split('-')
  const target = Number(y) - years
  const day = (m === '02' && d === '29' && !isLeapYear(target)) ? '28' : d
  return `${String(target).padStart(4, '0')}-${m}-${day}`
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December']

// Calendar month number 1-12 → "March"; anything else (absent, null) → null.
export function monthName (month) {
  return MONTH_NAMES[month - 1] ?? null
}
