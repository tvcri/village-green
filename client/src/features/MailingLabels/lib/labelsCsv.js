// CSV/Sheets shape for the Mailing Labels export: one row per envelope, in the
// preview's order, so a mail-merged letter stack pairs one-to-one with the
// printed label sheets. The salutation columns lead because they are what a
// letter merge uses; they hold names only ("Barbara and Robert"), and the
// greeting wording ("Dear …,") lives in the Word template. Headers avoid
// punctuation, which Word turns into underscores in merge-field names. The
// address columns let staff check rows against the labels or merge envelopes.
//
// Zip stays a string end to end (the API LPADs it, the Sheets worker writes
// strings as stringValue), but Excel re-reads a CSV's 02840 as the number
// 2840 — merge Word straight from the file rather than through an Excel save.
export const labelCsvColumns = [
  { header: 'Salutation', key: 'salutation' },
  { header: 'Salutation Nickname', key: 'salutationNickname' },
  { header: 'Salutation Full Name', key: 'salutationFullName' },
  { header: 'Name', key: 'name' },
  { header: 'Street', key: 'street' },
  { header: 'Unit', key: 'unit' },
  { header: 'City', key: 'city' },
  { header: 'State', key: 'state' },
  { header: 'Zip', key: 'zip' },
]

// The renewal-letter columns (VG-202612-549) follow the salutations: the
// join-month run is the monthly renewal mailing, whose letter merges the
// member name(s), village, join date and monthly dues. Monthly Dues is left
// out for a caller the API sends no dues to.
const RENEWAL_COLUMNS = [
  { header: 'Village', key: 'village' },
  { header: 'Join Date', key: 'joinDate' },
]
const DUES_COLUMN = { header: 'Monthly Dues', key: 'monthlyDues' }

export function labelCsvColumnsFor (labels) {
  const renewal = labels?.[0]?.renewal
  if (!renewal) return labelCsvColumns
  return [
    ...labelCsvColumns.slice(0, 3),
    ...RENEWAL_COLUMNS,
    ...('monthlyDues' in renewal ? [DUES_COLUMN] : []),
    ...labelCsvColumns.slice(3),
  ]
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December']

// joinDate is a civil YYYY-MM-DD string. Spell it out for the letter
// ("May 1, 2020") from its parts, never through a JS Date, which would
// shift it across a timezone boundary.
export function formatJoinDate (civil) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(civil ?? '')
  return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` : ''
}

// The letter supplies the "$", so the amount is bare: whole dollars as
// "40", anything else to the cent ("8.33").
export function formatDues (amount) {
  if (amount === null || amount === undefined) return ''
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2)
}

export function labelRowsForCsv (labels) {
  return (labels ?? []).map(({ salutations, renewal, ...label }) => ({
    ...label,
    salutation: salutations?.firstName ?? '',
    salutationNickname: salutations?.nickname ?? '',
    salutationFullName: salutations?.fullName ?? '',
    ...(renewal && {
      village: renewal.villageName ?? '',
      joinDate: formatJoinDate(renewal.joinDate),
      monthlyDues: formatDues(renewal.monthlyDues),
    }),
  }))
}
