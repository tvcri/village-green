// Assembles the Village Metrics PDF. Takes already-captured chart images plus
// row data and returns bytes — no DOM, no Vue, no canvas, so it is unit-testable.
import { PDFDocument, StandardFonts } from 'pdf-lib'
// Page geometry, palette and drawing primitives are shared with the Meta
// Metrics document — see shared/lib/pdf/pdfPrimitives.js. What stays here is
// the village REPORT: its section order and its village-specific fields.
import {
  PAGE_W, PAGE_H, MARGIN, INK, MUTED, LINE,
  formatCivil, formatRange, winAnsi, hexColor, drawText, rightText, roundedRect,
} from '../../../shared/lib/pdf/pdfPrimitives.js'
import { formatMinutes } from './friendsView.js'

export { formatCivil, formatRange, winAnsi }

// The square pie's edge length, and the default chart slot width. Smaller than
// the unframed layout's 200 so the chart sits inside CARD_PAD without crowding
// the card border.
// Exported so the capture step can render at this width's aspect ratio — a
// canvas whose proportions differ from the draw box gets squashed by pdf-lib.
export const CHART_SIZE = 170

// A horizontal bar chart spends its width on y-axis labels before it draws any
// bar at all: at CHART_SIZE the Services chart had ~110pt of bar left after
// "Ride: Activity/Event". The legend can afford the difference — its three
// columns leave visible slack at CHART_SIZE — so bar mode takes a wider slot.
export const BAR_WIDTH = 250

// Width of the chart slot for a given mode. The legend takes whatever is left,
// so this is the single number that trades one against the other.
export function chartSlotWidth (chartType) {
  return chartType === 'bar' ? BAR_WIDTH : CHART_SIZE
}
const ROW_H = 15

const CARD_PAD = 14
// Title row inside a card: heading baseline plus the gap to the content below.
const CARD_TITLE_H = 24
// Vertical gap between stacked cards.
const CARD_GAP = 20
const STAT_CARD_H = 52

// Baseline the footer text is drawn at (see `footer` in buildMetricsPdf).
// Nothing else may draw at or below this y.
const FOOTER_Y = MARGIN - 18
// Lowest y any section may reach: the footer line plus a little clearance.
const CONTENT_FLOOR = FOOTER_Y + 14

// A program heading ("Service Requests") with its one-line note beneath.
const SECTION_HEAD_H = 44
// The overlap note under the Activities chart, inside its card.
const NOTE_H = 16

const STATUS_TEXT = {
  all: 'All statuses',
  completed: 'Completed',
  unmatched: 'Unmatched',
  memberCancelled: 'Member cancelled',
  volunteerCancelled: 'Volunteer cancelled',
}

const PROGRAM = {
  sr: 'Service Requests',
  friends: 'Friendly Calls & Visits',
}

const ACTIVITY_NOTE = 'A report can list several activities, so these add up to more than the total.'

// What drawLegend consumes vertically: 6 (header -> rule) + 14 (rule -> first
// row) + rows*ROW_H, plus the Total line (2 + ROW_H) when there are any rows.
// Tracks the cy walk in drawLegend — keep the two in step.
function legendHeight (rows) {
  return 20 + rows.length * ROW_H + (rows.length ? ROW_H + 2 : 0)
}

// Legend table drawn as TEXT, not baked into the image, so it stays selectable
// and searchable in the finished PDF.
// Gap between the right-aligned Value and Pct columns. Both are narrow (3-4
// digits, and "100%" at most), so a wide gap just strands whitespace between
// them while the Label column — which carries "Ride: Activity/Event" — has
// none to spare. The Total row reads the same valueX, so it tracks this.
const VALUE_PCT_GAP = 44

// Legend table drawn as TEXT, not baked into the image, so it stays selectable
// and searchable in the finished PDF.
//
// `legend` options: valueHeader / pctHeader rename the columns, and `total`
// replaces the summed Total for a chart whose rows overlap (Activities: one
// report can list several activities, so the bars add up past the report count).
function drawLegend (page, fonts, rows, x, y, width, legend = {}) {
  const { helv, bold } = fonts
  const { valueHeader = 'Value', pctHeader = 'Pct' } = legend
  // A header wider than the Pct column ("% of reports") pushes Value left.
  const gap = Math.max(VALUE_PCT_GAP, bold.widthOfTextAtSize(pctHeader, 9) + 14)
  const valueX = x + width - gap
  const pctX = x + width
  let cy = y

  drawText(page, 'Label', x + 18, cy, 9, bold, MUTED)
  rightText(page, valueHeader, valueX, cy, 9, bold, MUTED)
  rightText(page, pctHeader, pctX, cy, 9, bold, MUTED)
  cy -= 6
  page.drawLine({ start: { x, y: cy }, end: { x: x + width, y: cy }, thickness: 1, color: LINE })
  cy -= 14

  // No per-row rules. A 0.5pt rule at cy+9 lands exactly on the top edge of the
  // 9pt color chip, so it clipped the chip instead of separating rows — and
  // inside a card frame the stack of hairlines read as noise. Row spacing plus
  // the aligned chips carry the separation on their own.
  let sum = 0
  for (const r of rows) {
    sum += r.value
    page.drawRectangle({ x, y: cy - 1, width: 9, height: 9, color: hexColor(r.color) })
    drawText(page, r.label, x + 18, cy, 10, helv, INK)
    rightText(page, String(r.value), valueX, cy, 10, helv, INK)
    rightText(page, `${Math.round((r.pct ?? 0) * 100)}%`, pctX, cy, 10, helv, INK)
    cy -= ROW_H
  }

  if (rows.length > 0) {
    // The one rule that earns its place: it separates the data from the Total.
    cy += 3
    page.drawLine({ start: { x, y: cy }, end: { x: x + width, y: cy }, thickness: 1, color: LINE })
    cy -= 14
    drawText(page, 'Total', x + 18, cy, 10, bold, INK)
    rightText(page, String(legend.total ?? sum), valueX, cy, 10, bold, INK)
    cy -= ROW_H
  }
  return cy
}

// Bar geometry, mirroring the on-screen card (BAR_THICKNESS/BAR_CHART_PADDING
// in MetricsChartCard.vue) but in points rather than CSS pixels. The padding
// covers the x-axis, its labels, and a little breathing room.
const PDF_BAR_THICKNESS = 22
const PDF_BAR_PADDING = 42

// Height of the drawn CHART. A pie is square, so CHART_SIZE. A bar chart sizes
// to its own bar count, which keeps bar thickness consistent across sections:
// stretching a 3-bar Outcomes chart to fill a legend-sized card drew 40pt bars
// next to Services' 15pt ones — same page, same units, incomparable weights.
//
// Depends only on its own inputs, never on the card, so chartContentHeight can
// depend on THIS without the two becoming circular.
export function chartDrawHeight (sliceCount, chartType) {
  if (chartType !== 'bar') return CHART_SIZE
  return sliceCount * PDF_BAR_THICKNESS + PDF_BAR_PADDING
}

// Content height inside a chart CARD — the taller of the chart and its legend,
// so neither is clipped and the card fits whichever needs the room.
//
// The CHART_SIZE floor lives in chartDrawHeight now rather than here. It is
// PIE-SPECIFIC: it exists so a pie card is never shorter than its square image.
// Applying it in bar mode left a 108pt chart and a 90pt legend inside a 170pt
// card, padding every short section with whitespace it had no use for — which
// is why bar mode is exempt.
export function chartContentHeight (rows, sliceCount, chartType) {
  return Math.max(chartDrawHeight(sliceCount, chartType), legendHeight(rows))
}

// Height a framed chart section occupies, so callers can fits-check before drawing.
function chartSectionHeight (view) {
  return chartContentHeight(view.rows, view.sliceCount, view.chartType) + CARD_PAD * 2 + CARD_TITLE_H
    + (view.note ? NOTE_H : 0)
}

// One chart + its legend side by side inside a rounded card, mirroring the
// on-screen .chart-card. Returns the y a following section may start at.
async function drawChartSection (pdf, page, fonts, title, subtitle, image, view, y) {
  const { helv, bold } = fonts
  const cardH = chartSectionHeight(view)
  const cardW = PAGE_W - MARGIN * 2

  roundedRect(page, { x: MARGIN, y, w: cardW, h: cardH })

  let inner = y - CARD_PAD
  drawText(page, title, MARGIN + CARD_PAD, inner - 12, 13, bold, INK)
  if (subtitle) drawText(page, subtitle, MARGIN + CARD_PAD + 110, inner - 11, 9.5, helv, MUTED)
  inner -= CARD_TITLE_H

  const chartX = MARGIN + CARD_PAD
  const slotW = chartSlotWidth(view.chartType)
  if (image) {
    const png = await pdf.embedPng(image)
    // A pie draws as a CHART_SIZE square; a bar chart takes a wider slot and a
    // height set by its bar count. Top-aligned from `inner`, so a chart shorter
    // than the card leaves its slack at the bottom rather than stretching.
    // The CARD height is unchanged either way, so pagination is untouched.
    const imgH = chartDrawHeight(view.sliceCount, view.chartType)
    page.drawImage(png, { x: chartX, y: inner - imgH, width: slotW, height: imgH })
  } else {
    drawText(page, view.emptyMessage, chartX, inner - CHART_SIZE / 2, 10, helv, MUTED)
  }

  const legendX = chartX + slotW + 24
  const legendW = PAGE_W - MARGIN - CARD_PAD - legendX
  drawLegend(page, fonts, view.rows, legendX, inner - 6, legendW, view.legend)

  if (view.note) drawText(page, view.note, chartX, y - cardH + CARD_PAD, 9, helv, MUTED)

  return y - cardH - CARD_GAP
}

// ---- People ----
// Full-width tables, one row per person, every row: the PDF lists everyone
// (Carl, 2026-12-05 — with two programs there is no sound basis for a top N).
// Rows arrive from friendsView.mergePeople, already in name order. A null cell
// is no activity in that program and prints as a dash, as on screen.

const PEOPLE_ROW_H = 13
// First row baseline, measured down from the card's padded top: title (11pt),
// program group labels, column headers, rule.
const PEOPLE_FIRST_ROW = 67
// Card height excluding rows: padding, the chrome above the first row, and
// 8pt below the last baseline.
const PEOPLE_CHROME = CARD_PAD * 2 + PEOPLE_FIRST_ROW - PEOPLE_ROW_H + 8
// Never start a table (or continue one) with fewer rows than this on a page.
const PEOPLE_MIN_ROWS = 3

const PEOPLE_LABELS = {
  member: { title: 'By member', name: 'Member', friendsCount: 'Contacts', others: 'Volunteers' },
  volunteer: { title: 'By volunteer', name: 'Volunteer', friendsCount: 'Reports', others: 'Members' },
}

const dash = value => (value == null ? '—' : String(value))
const minutes = value => (value == null ? '—' : formatMinutes(value))

// Numeric columns, left to right, each with its program group and width.
function peopleColumns (kind, { showServiceRequests, showFriends }) {
  const l = PEOPLE_LABELS[kind]
  return [
    ...(showServiceRequests ? [{ group: 'sr', header: 'Completed', cell: r => dash(r.completed), w: 84 }] : []),
    ...(showFriends
      ? [
          { group: 'friends', header: l.friendsCount, cell: r => dash(r.friendsCount), w: 66 },
          { group: 'friends', header: 'Time spent', cell: r => minutes(r.timeSpentMinutes), w: 76 },
          { group: 'friends', header: l.others, cell: r => dash(r.othersCount), w: 76 },
        ]
      : []),
  ]
}

// One card: a table's title, program group labels, column headers and `rows`.
function drawPeopleCard (page, fonts, { title, nameHeader, columns, rows }, y) {
  const { helv, bold } = fonts
  const x = MARGIN
  const w = PAGE_W - MARGIN * 2
  const cardH = PEOPLE_CHROME + Math.max(rows.length, 1) * PEOPLE_ROW_H
  roundedRect(page, { x, y, w, h: cardH })

  const ix = x + CARD_PAD
  const top = y - CARD_PAD
  // Right edges, laid out from the card's padded right edge leftward.
  let right = x + w - CARD_PAD
  const placed = [...columns].reverse().map((c) => {
    const col = { ...c, right, left: right - c.w }
    right -= c.w
    return col
  }).reverse()

  drawText(page, title, ix, top - 11, 11, bold, INK)

  // Program group labels, each centered over its columns with a rule beneath,
  // so the two programs' numbers read as separate blocks.
  for (const group of ['sr', 'friends']) {
    const cols = placed.filter(c => c.group === group)
    if (!cols.length) continue
    const left = cols[0].left + 10
    const groupRight = cols.at(-1).right
    const label = PROGRAM[group]
    const lw = bold.widthOfTextAtSize(label, 9)
    drawText(page, label, (left + groupRight - lw) / 2, top - 30, 9, bold, INK)
    page.drawLine({ start: { x: left, y: top - 35 }, end: { x: groupRight, y: top - 35 }, thickness: 1, color: LINE })
  }

  drawText(page, nameHeader, ix, top - 47, 9, bold, MUTED)
  for (const c of placed) rightText(page, c.header, c.right, top - 47, 9, bold, MUTED)
  page.drawLine({ start: { x: ix, y: top - 53 }, end: { x: x + w - CARD_PAD, y: top - 53 }, thickness: 1, color: LINE })

  let cy = top - PEOPLE_FIRST_ROW
  if (!rows.length) drawText(page, 'No activity in this range.', ix, cy, 9.5, helv, MUTED)
  for (const r of rows) {
    drawText(page, r.fullName, ix, cy, 9.5, helv, INK)
    for (const c of placed) rightText(page, c.cell(r), c.right, cy, 9.5, helv, INK)
    cy -= PEOPLE_ROW_H
  }
  return cardH
}

// Draws one table across as many pages as it needs, repeating the title
// (marked continued), group labels and column headers on each page.
function drawPeopleTable (flow, fonts, kind, rows, show) {
  const l = PEOPLE_LABELS[kind]
  const columns = peopleColumns(kind, show)
  // Draws at least one card, even for an empty table: a forced page break
  // re-enters the loop rather than testing `i < rows.length`, which is
  // already false for no rows and would leave the new page blank.
  let i = 0
  while (true) {
    const room = Math.floor((flow.y - CONTENT_FLOOR - PEOPLE_CHROME) / PEOPLE_ROW_H)
    const remaining = rows.length - i
    if (room < Math.min(Math.max(remaining, 1), PEOPLE_MIN_ROWS)) {
      flow.newPage()
      continue
    }
    const chunk = rows.slice(i, i + room)
    const cardH = drawPeopleCard(flow.page, fonts, {
      title: i === 0 ? l.title : `${l.title} (continued)`,
      nameHeader: l.name,
      columns,
      rows: chunk,
    }, flow.y)
    flow.y -= cardH + CARD_GAP
    i += chunk.length
    if (i >= rows.length) break
  }
}

// ---- page 1 figures ----
const FIGURE_LABEL_H = 18

function drawFigureGroup (page, fonts, label, stats, y) {
  const { helv, bold } = fonts
  drawText(page, label, MARGIN, y - 11, 11, bold, INK)
  y -= FIGURE_LABEL_H
  // Framed to match the on-screen .stat-card boxes.
  const statGap = 10
  const statW = (PAGE_W - MARGIN * 2 - statGap * (stats.length - 1)) / stats.length
  stats.forEach(({ label: statLabel, value }, i) => {
    const x = MARGIN + i * (statW + statGap)
    roundedRect(page, { x, y, w: statW, h: STAT_CARD_H, r: 6 })
    drawText(page, statLabel, x + 10, y - 16, 9, helv, MUTED)
    drawText(page, String(value), x + 10, y - 40, 18, bold, INK)
  })
  return y - STAT_CARD_H - CARD_GAP
}

function drawSectionHeading (page, fonts, title, note, y) {
  const { helv, bold } = fonts
  drawText(page, title, MARGIN, y - 15, 15, bold, INK)
  if (!note) return y - SECTION_HEAD_H + 14
  drawText(page, note, MARGIN, y - 31, 9.5, helv, MUTED)
  return y - SECTION_HEAD_H
}

const roundTripNote = legs => (legs ? 'Round trips counted as 2 legs' : 'Round trips counted once')

// `report`:
//   villageName, start, end
//   serviceRequests: { legs, strip, views: { categories, services, outcomes }, images } | null
//   friends: { strip: [{ label, value }], views: { contactTypes, activities }, images } | null
//   people: { members, volunteers, showServiceRequests, showFriends } (mergePeople rows)
// A program that is null has no pages and no figures. The two programs'
// numbers are never combined: each section draws only its own block.
export async function buildMetricsPdf (report) {
  const pdf = await PDFDocument.create()
  const fonts = {
    helv: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
  }
  const { helv, bold } = fonts
  const sr = report.serviceRequests
  const friends = report.friends

  // A cursor down the document. Every page gets its footer as it is added.
  const flow = {
    page: null,
    y: 0,
    newPage () {
      this.page = pdf.addPage([PAGE_W, PAGE_H])
      drawText(this.page, `Village Green — generated for ${formatRange(report.start, report.end)}`,
        MARGIN, FOOTER_Y, 8, helv, MUTED)
      this.y = PAGE_H - MARGIN
    },
    ensure (h) {
      if (this.y - h < CONTENT_FLOOR) this.newPage()
    },
  }
  // The first program follows the figures on page 1 (its heading and first
  // chart kept together); the other starts its own page, so neither program
  // reads as an appendix to the other.
  let firstProgram = true
  const startProgram = (h) => {
    if (firstProgram) flow.ensure(h)
    else flow.newPage()
    firstProgram = false
  }

  // ---- Page 1: title, range, the figures for each program ----
  flow.newPage()
  const p1 = flow.page
  let y = flow.y
  // WHAT (village) -> WHEN (range). The range is NOT appended to the title
  // line: pdf-lib does not wrap, so a long name plus a range would run off.
  drawText(p1, `${report.villageName} — Metrics`, MARGIN, y - 18, 18, bold, INK)
  y -= 32
  drawText(p1, formatRange(report.start, report.end), MARGIN, y - 11, 11, bold, INK)
  y -= 22
  p1.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_W - MARGIN, y }, thickness: 1, color: LINE })
  y -= 20

  if (sr) {
    y = drawFigureGroup(p1, fonts, PROGRAM.sr, [
      { label: 'Requests', value: sr.strip.requests },
      { label: 'Completed', value: sr.strip.completed },
      { label: 'Cancelled', value: sr.strip.cancelled },
      { label: 'Unmatched', value: sr.strip.unmatched },
    ], y)
  }
  if (friends) y = drawFigureGroup(p1, fonts, PROGRAM.friends, friends.strip, y)
  flow.y = y

  // ---- Service Requests: Categories, Outcomes, Services ----
  if (sr) {
    const { categories, services, outcomes } = sr.views
    startProgram(SECTION_HEAD_H + chartSectionHeight(categories))
    flow.y = drawSectionHeading(flow.page, fonts, PROGRAM.sr,
      `${roundTripNote(sr.legs)}  ·  Hub-cancelled requests are excluded from these counts.`, flow.y)

    flow.y = await drawChartSection(pdf, flow.page, fonts, 'Categories',
      `Status: ${STATUS_TEXT[categories.status] ?? categories.status}`,
      sr.images.categories, categories, flow.y)

    flow.ensure(chartSectionHeight(outcomes))
    flow.y = await drawChartSection(pdf, flow.page, fonts, 'Outcomes', '',
      sr.images.outcomes, outcomes, flow.y)

    const svcSub = `Status: ${STATUS_TEXT[services.status] ?? services.status}`
      + (services.category && services.category !== 'all' ? `  ·  Category: ${services.category}` : '')
    flow.ensure(chartSectionHeight(services))
    flow.y = await drawChartSection(pdf, flow.page, fonts, 'Services', svcSub,
      sr.images.services, services, flow.y)
  }

  // ---- Friendly Calls & Visits: Contact Types, then Activities ----
  // Both at the All filter and the Reports measure. Activities is always a bar
  // chart (its rows overlap, so a pie would misstate them), totals with the
  // report count rather than the bar sum, and carries the overlap note.
  if (friends) {
    const contactTypes = {
      ...friends.views.contactTypes,
      legend: { valueHeader: 'Reports' },
    }
    const activities = {
      ...friends.views.activities,
      chartType: 'bar',
      note: ACTIVITY_NOTE,
      legend: { valueHeader: 'Reports', pctHeader: '% of reports', total: friends.views.activities.total },
    }
    // On its own page after Service Requests, both charts fit together. As the
    // only program it follows the figures on page 1, like Service Requests does.
    startProgram(SECTION_HEAD_H + chartSectionHeight(contactTypes))
    flow.y = drawSectionHeading(flow.page, fonts, PROGRAM.friends, "Reports involving this village's people in this range.", flow.y)
    flow.y = await drawChartSection(pdf, flow.page, fonts, 'Contact Types', 'All activities',
      friends.images.contactTypes, contactTypes, flow.y)
    flow.ensure(chartSectionHeight(activities))
    flow.y = await drawChartSection(pdf, flow.page, fonts, 'Activities', 'All contact types',
      friends.images.activities, activities, flow.y)
  }

  // ---- People: By member, then By volunteer ----
  const { people } = report
  const show = { showServiceRequests: people.showServiceRequests, showFriends: people.showFriends }
  // Completed is legs-adjusted just as on the Service Requests pages, so the
  // People section carries the same round-trip wording whenever it shows it.
  const peopleNote = [
    show.showServiceRequests ? roundTripNote(sr?.legs) : '',
    show.showServiceRequests && show.showFriends ? 'A dash means no activity in that program.' : '',
  ].filter(Boolean).join('  ·  ')
  flow.ensure(SECTION_HEAD_H + PEOPLE_CHROME + PEOPLE_MIN_ROWS * PEOPLE_ROW_H)
  flow.y = drawSectionHeading(flow.page, fonts, 'People', peopleNote, flow.y)
  drawPeopleTable(flow, fonts, 'member', people.members, show)
  drawPeopleTable(flow, fonts, 'volunteer', people.volunteers, show)

  return pdf.save()
}
