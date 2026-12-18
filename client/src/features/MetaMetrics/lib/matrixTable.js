// The columns of the Outcomes table. There is no chart on this page — the bars
// are drawn IN these rows (see barGeometry.js), so this is not a legend beside
// a chart but the whole visualisation: a MATRIX of villages down, series
// across, with each row's bar rendered alongside its own figures.
//
// Pure and DOM-free: the deferred PDF export draws its own table from these
// same values.

// Share view shows one decimal because the bar cannot: "22.8% unmatched", not
// "about a quarter".
function pct (value, total) {
  return `${(total === 0 ? 0 : (value / total) * 100).toFixed(1)}%`
}

// The label on the totals line. Exported so tests and any future caller name it
// rather than re-typing the literal; the screen and the PDF both reach it
// through matrixFooter().
//
// The CSV deliberately does NOT carry the totals line. It is read by a
// spreadsheet, not a person: an aggregate row inside the data breaks sorting,
// skews a pivot, and double-counts under any SUM() over the column. The totals
// line is a presentation device for the two rendered outputs.
export const ALL_VILLAGES_LABEL = 'All Villages'

// The last column changes meaning with the view. In share view it stays an
// ABSOLUTE count — it is the answer to "share hides magnitude", letting a
// reader see that a 45.6% completion rate is out of only 193 requests.
// `full: true` keeps the long labels — used for the CSV, where a header has no
// column width to fit into. On screen a series may supply a `shortLabel`
// ("Home Help" -> "Home") so the header row does not wrap to two lines while
// its neighbours sit on one. The full label still names the bar segment in its
// tooltip and the column in the export.
// Options for the Friendly Calls & Visits tables:
//   showTotal: false drops the last column (Summary, whose columns are not
//     parts of one whole); totalHeader renames it ("Reports", "Time spent").
//   full: true also prefers a series' csvLabel ("Time spent (minutes)").
export function matrixColumns (series, view, { full = false, showTotal = true, totalHeader = null } = {}) {
  const header = s => (full ? (s.csvLabel ?? s.label) : (s.shortLabel ?? s.label))
  return [
    { header: 'Village', key: 'villageName' },
    ...series.map(s => ({ header: header(s), key: s.key })),
    ...(showTotal
      ? [{ header: totalHeader ?? (view === 'percent' ? 'Requests' : 'Total'), key: 'total' }]
      : []),
  ]
}

// `format` renders a count for display (time spent as "41 h 30 m"); a series'
// own `format` wins over it. `raw: true` skips both, which is what the CSV
// wants: a spreadsheet sums minutes, not "41 h 30 m".
const identity = v => v

export function matrixCells (rows, series, view, { format = identity, raw = false } = {}) {
  const fmt = s => (raw ? identity : (s?.format ?? format))
  return rows.map(row => {
    const cells = { villageId: row.villageId, villageName: row.villageName, total: fmt(null)(row.total) }
    for (const s of series) {
      cells[s.key] = view === 'percent' ? pct(row[s.key], row.total) : fmt(s)(row[s.key])
    }
    return cells
  })
}

// The totals line. Named `matrixFooter` for its arithmetic, not its position:
// the customer asked for it as the FIRST line of every table, so callers render
// it above the village rows (see MetaMatrixTable.vue and drawSection() in
// metaMetricsPdf.js). It is not part of the sortable body — it stays pinned
// first under every sort key and direction.
//
// A column of percentages does not sum to anything meaningful, so share view
// shows the hub-wide RATE rather than a total. The LABEL is the same either
// way: 'All Villages' names the scope of the line, which does not change with
// the view, where 'Total'/'Hub' described the arithmetic and read as a fourth
// village once the line moved to the top of the table.
//
// `totalsRow` replaces the sum. Friendly Calls & Visits needs it: a report
// involving two villages counts in both villages' rows, so their sum
// overstates the Hub, and the true figures come from the server.
export function matrixFooter (rows, series, view, { totalsRow = null, format = identity } = {}) {
  const totals = totalsRow ?? sumRows(rows, series)
  const foot = { villageName: ALL_VILLAGES_LABEL, total: format(totals.total) }
  for (const s of series) {
    foot[s.key] = view === 'percent' ? pct(totals[s.key], totals.total) : (s.format ?? format)(totals[s.key])
  }
  return foot
}

// A true zero reads as a middle dot, as the village people list shows "no
// activity", so the figures that are there stand out. Decided on the raw value,
// never on the formatted text: a share that rounds to 0.0% keeps its number.
// The CSV keeps real zeros: a spreadsheet needs numbers.
export const ZERO_MARK = '·'
export function dotZeros (cell, raw, series) {
  const out = { ...cell }
  for (const key of [...series.map(s => s.key), 'total']) {
    if (raw[key] === 0 && key in out) out[key] = ZERO_MARK
  }
  return out
}

// Raw column sums, for the totals line and its share-view bar.
export function sumRows (rows, series) {
  const totals = { total: rows.reduce((sum, r) => sum + r.total, 0) }
  for (const s of series) {
    totals[s.key] = rows.reduce((sum, r) => sum + r[s.key], 0)
  }
  return totals
}

// State is in the filename because it is baked into the contents — mirroring
// csvFilename() in VillageMetrics' metricsCsv.js. Without it, a counts and a
// share download of the same tab collide as one name in Downloads.
export function metaCsvFilename ({ tab, view, start, end }) {
  return ['tvcri', tab, view, start, end].filter(Boolean).join('-') + '.csv'
}

// The PDF carries ALL THREE tabs, so it is NOT named for the one that happened
// to be on screen: that produced differently-named files with byte-identical
// contents. `view` stays, because counts and share really are different
// documents; the tab does not, because it is not in the document at all.
export function metaPdfFilename ({ view, start, end }) {
  return ['tvcri-metrics', view, start, end].filter(Boolean).join('-') + '.pdf'
}
