import { describe, it, expect } from 'vitest'
import { PDFDocument, StandardFonts, PDFArray, decodePDFRawStream } from 'pdf-lib'
import { buildMetricsPdf, winAnsi, formatCivil, formatRange, chartSlotWidth, chartDrawHeight, chartContentHeight, CHART_SIZE } from './metricsPdf.js'
import { friendsStrip, contactTypeChart, activityChart, mergePeople } from './friendsView.js'

const ROWS = [
  { label: 'Rides', value: 704, color: '#22c55e', pct: 0.8009 },
  { label: 'Errands', value: 53, color: '#f59e0b', pct: 0.0603 },
]

// Service-request People rows as the API sends them (already legs-adjusted
// by the page). Names sort in index order: 'M, P00' < 'M, P01' < ...
function people (n, prefix) {
  return Array.from({ length: n }, (_, i) => ({
    personId: `${prefix}${i}`, fullName: `${prefix}, P${String(i).padStart(2, '0')}`, count: n - i,
  }))
}

// A distinct-serviceName legend row per entry — Services' legend is unrolled
// per serviceName with no Other-merge, so it can run much longer than the
// fixed-vocabulary Categories/Outcomes pies.
function serviceRows (n) {
  return Array.from({ length: n }, (_, i) => ({
    label: `Service ${i}`, value: n - i, color: '#0ea5e9', pct: 1 / n,
  }))
}

function srBlock (over = {}) {
  return {
    legs: true,
    strip: { requests: 1001, completed: 879, unmatched: 37, cancelled: 85 },
    images: { categories: null, services: null, outcomes: null },
    views: {
      categories: { rows: ROWS, status: 'completed', emptyMessage: 'No completed requests in this range' },
      services: { rows: ROWS, status: 'completed', category: 'all', emptyMessage: 'No completed requests in this range' },
      outcomes: { rows: ROWS, emptyMessage: 'No requests in this range' },
    },
    ...over,
  }
}

const ACTIVITY_CODES = ['companionship', 'activity', 'assistance', 'outdoors', 'outing', 'dining', 'wellness', 'pet', 'other']
const ACTIVITY_AMOUNTS = { companionship: [3, 150], outing: [1, 60] }

// 3 reports, 2 h 30 m. The activity bars sum to 4 (one report lists two
// activities), so the Activities Total must read 3, not 4.
const FRIENDS = {
  totals: { reports: 3, timeSpentMinutes: 150, volunteersActive: 2, membersContacted: 4 },
  byContactType: [
    { contactType: 'In-Person', reports: 1, timeSpentMinutes: 60 },
    { contactType: 'Phone', reports: 2, timeSpentMinutes: 90 },
    { contactType: 'Virtual', reports: 0, timeSpentMinutes: 0 },
  ],
  byActivity: ACTIVITY_CODES.map(c => ({
    activityType: c,
    reports: (ACTIVITY_AMOUNTS[c] ?? [0, 0])[0],
    timeSpentMinutes: (ACTIVITY_AMOUNTS[c] ?? [0, 0])[1],
  })),
  cells: [],
}

function friendsBlock (over = {}) {
  const ct = contactTypeChart(FRIENDS, 'all', 'reports')
  const act = activityChart(FRIENDS, 'all', 'reports')
  return {
    strip: friendsStrip(FRIENDS),
    images: { contactTypes: null, activities: null },
    views: {
      contactTypes: { rows: ct.rows, sliceCount: ct.slices.length, chartType: 'pie', emptyMessage: 'No reports in this range' },
      activities: { rows: act.rows, sliceCount: act.slices.length, total: act.total, emptyMessage: 'No reports in this range' },
    },
    ...over,
  }
}

// Friends People rows (API shape): members carry contacts, volunteers reports.
function friendPeople (n, prefix, kind) {
  return Array.from({ length: n }, (_, i) => ({
    personId: `${prefix}${i}`,
    fullName: `${prefix}, P${String(i).padStart(2, '0')}`,
    [kind === 'member' ? 'contacts' : 'reports']: 2,
    timeSpentMinutes: 2490,
    [kind === 'member' ? 'volunteers' : 'members']: [{ personId: 'x', fullName: 'Other, One' }],
  }))
}

function peopleBlock ({ sr = true, friends = true, members = 3, volunteers = 3 } = {}) {
  return {
    members: mergePeople('member', sr ? people(members, 'M') : null, friends ? friendPeople(members, 'M', 'member') : null),
    volunteers: mergePeople('volunteer', sr ? people(volunteers, 'V') : null, friends ? friendPeople(volunteers, 'V', 'volunteer') : null),
    showServiceRequests: sr,
    showFriends: friends,
  }
}

function report (over = {}) {
  return {
    villageName: 'Sample Village',
    start: '2026-01-01',
    end: '2026-07-30',
    serviceRequests: srBlock(),
    friends: friendsBlock(),
    people: peopleBlock(),
    ...over,
  }
}

// Text drawn on each page, one entry per drawText call, in drawing order.
// pdf-lib writes standard-font text as hex WinAnsi strings: `<4142> Tj`.
const winAnsiDecoder = new TextDecoder('windows-1252')
async function pageTexts (bytes) {
  const doc = await PDFDocument.load(bytes)
  return doc.getPages().map((page) => {
    const contents = page.node.Contents()
    const refs = contents instanceof PDFArray ? contents.asArray() : [contents]
    const tokens = []
    for (const ref of refs) {
      const stream = doc.context.lookup(ref)
      const raw = stream.dict.get(stream.dict.context.obj('Filter')) ? decodePDFRawStream(stream).decode() : stream.contents
      const ops = new TextDecoder('latin1').decode(raw)
      for (const m of ops.matchAll(/<([0-9A-Fa-f]*)>\s*Tj/g)) {
        const hex = m[1]
        const bytesOut = new Uint8Array(hex.length / 2)
        for (let i = 0; i < bytesOut.length; i++) bytesOut[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
        tokens.push(winAnsiDecoder.decode(bytesOut))
      }
    }
    return tokens
  })
}

const allText = pages => pages.flat()

describe('civil date formatting', () => {
  it('renders a civil date without a timezone shift', () => {
    // Jan 1 must stay Jan 1. `new Date('2026-01-01')` is UTC midnight, which is
    // Dec 31 in every western zone — the exact bug this helper must not have.
    expect(formatCivil('2026-01-01')).toBe('January 1, 2026')
    expect(formatCivil('2026-07-30')).toBe('July 30, 2026')
    expect(formatCivil('2026-12-31')).toBe('December 31, 2026')
  })

  it('drops leading zeros from the day', () => {
    expect(formatCivil('2026-03-05')).toBe('March 5, 2026')
  })

  it('collapses a shared year into one mention', () => {
    expect(formatRange('2026-01-01', '2026-07-30')).toBe('January 1 – July 30, 2026')
  })

  it('keeps both years when the range spans a year boundary', () => {
    expect(formatRange('2025-11-01', '2026-02-28'))
      .toBe('November 1, 2025 – February 28, 2026')
  })

  it('passes malformed input through rather than inventing a date', () => {
    expect(formatCivil('not-a-date')).toBe('not-a-date')
    expect(formatCivil('')).toBe('')
    expect(formatCivil(null)).toBe('')
    expect(formatRange('nope', '2026-07-30')).toBe('nope – July 30, 2026')
  })

  it('rejects an out-of-range month rather than emitting undefined', () => {
    expect(formatCivil('2026-13-01')).toBe('2026-13-01')
  })

  // The en dash must survive the PDF's WinAnsi sanitizer.
  it('uses an en dash that Helvetica can encode', async () => {
    const pdf = await PDFDocument.create()
    const font = await pdf.embedFont(StandardFonts.Helvetica)
    const range = formatRange('2026-01-01', '2026-07-30')
    expect(range).toContain('–')
    expect(winAnsi(range, font)).toBe(range)
  })
})

describe('metricsPdf', () => {
  it('produces a non-trivial file', async () => {
    expect((await buildMetricsPdf(report())).length).toBeGreaterThan(1000)
  })

  it('puts the title, range and both programs\' figures on page 1', async () => {
    const [p1] = await pageTexts(await buildMetricsPdf(report()))
    expect(p1).toContain('Sample Village — Metrics')
    expect(p1).toContain('January 1 – July 30, 2026')
    expect(p1).toContain('Service Requests')
    expect(p1).toContain('Friendly Calls & Visits')
    for (const label of ['Requests', 'Completed', 'Cancelled', 'Unmatched',
      'Reports', 'Time spent', 'Volunteers active', 'Members contacted']) {
      expect(p1).toContain(label)
    }
    expect(p1).toContain('2 h 30 m')
  })

  it('has a Friendly Calls & Visits page with Contact Types and Activities', async () => {
    const pages = await pageTexts(await buildMetricsPdf(report()))
    const fcv = pages.find(p => p.includes('Contact Types'))
    expect(fcv).toBeTruthy()
    expect(fcv).toContain('Friendly Calls & Visits')
    expect(fcv).toContain('Activities')
    expect(fcv).toContain('A report can list several activities, so these add up to more than the total.')
    // no service-request section on it
    expect(fcv).not.toContain('Categories')
    expect(fcv.join(' ')).not.toMatch(/Round trips|Hub-cancelled/)
  })

  it('totals Activities with the report total, not the sum of the bars', async () => {
    const pages = await pageTexts(await buildMetricsPdf(report()))
    const fcv = pages.find(p => p.includes('Activities'))
    const after = fcv.slice(fcv.indexOf('Activities'))
    const total = after.indexOf('Total')
    expect(total).toBeGreaterThan(-1)
    expect(after[total + 1]).toBe('3')
    expect(after).toContain('% of reports')
  })

  it('keeps the Hub-cancelled note on the Service Requests pages only', async () => {
    const pages = await pageTexts(await buildMetricsPdf(report()))
    const withNote = pages.filter(p => p.join(' ').match(/Hub-cancelled requests are excluded/))
    expect(withNote).toHaveLength(1)
    expect(withNote[0].join(' ')).toMatch(/Round trips counted as 2 legs/)
    expect(withNote[0]).toContain('Categories')
    expect(withNote[0]).not.toContain('Contact Types')
  })

  it('words the Friends subtitle as reports involving the village\'s people', async () => {
    const text = allText(await pageTexts(await buildMetricsPdf(report()))).join(' ')
    expect(text).toContain("Reports involving this village's people in this range.")
    expect(text).not.toContain('All reports in this range.')
  })

  it('carries the round-trip note into the People section when Service Requests is shown', async () => {
    const pages = await pageTexts(await buildMetricsPdf(report()))
    const peoplePage = pages.find(p => p.includes('People'))
    expect(peoplePage.join(' ')).toMatch(/Round trips counted as 2 legs/)
    const once = await pageTexts(await buildMetricsPdf(report({
      serviceRequests: { ...report().serviceRequests, legs: false },
    })))
    expect(once.find(p => p.includes('People')).join(' ')).toMatch(/Round trips counted once/)
  })

  it('leaves the round-trip note out of People without Service Requests', async () => {
    const pages = await pageTexts(await buildMetricsPdf(report({
      serviceRequests: null,
      people: peopleBlock({ sr: false }),
    })))
    expect(allText(pages).join(' ')).not.toMatch(/Round trips/)
  })

  it('lists every person, in name order, with both programs\' columns', async () => {
    const bytes = await buildMetricsPdf(report({ people: peopleBlock({ members: 45, volunteers: 38 }) }))
    const pages = await pageTexts(bytes)
    const text = allText(pages)
    expect(text.join(' ')).not.toMatch(/Showing top/)

    const memberNames = text.filter(t => /^M, P\d\d$/.test(t))
    const volunteerNames = text.filter(t => /^V, P\d\d$/.test(t))
    expect(memberNames).toEqual(people(45, 'M').map(p => p.fullName))
    expect(volunteerNames).toEqual(people(38, 'V').map(p => p.fullName))
    // By member comes before By volunteer
    expect(text.indexOf('By member')).toBeLessThan(text.indexOf('By volunteer'))

    const peoplePages = pages.filter(p => p.some(t => /^[MV], P\d\d$/.test(t)))
    expect(peoplePages.length).toBeGreaterThan(1)
    for (const p of peoplePages) {
      // column groups and headers repeat on every page the tables run onto
      expect(p).toContain('Service Requests')
      expect(p).toContain('Friendly Calls & Visits')
      expect(p).toContain('Completed')
      expect(p).toContain('Time spent')
    }
    expect(text).toContain('Contacts')
    expect(text).toContain('Volunteers')
    expect(text).toContain('Reports')
    expect(text).toContain('Members')
    expect(text).toContain('41 h 30 m')
  })

  it('shows a dash where a person has no activity in one program', async () => {
    const pages = await pageTexts(await buildMetricsPdf(report({
      people: {
        members: mergePeople('member', people(1, 'M'), friendPeople(1, 'N', 'member')),
        volunteers: [],
        showServiceRequests: true,
        showFriends: true,
      },
    })))
    const text = allText(pages)
    const m = text.indexOf('M, P00')
    expect(text.slice(m, m + 5)).toEqual(['M, P00', '1', '—', '—', '—'])
    const n = text.indexOf('N, P00')
    expect(text.slice(n, n + 5)).toEqual(['N, P00', '—', '2', '41 h 30 m', '1'])
  })

  // An empty table that needs a page break must still be drawn on the new
  // page. Under the village People rule a volunteer list can be empty while
  // the member list is long. Swept over member counts so some land the member
  // table near the page floor, whatever the exact row heights.
  it('draws an empty volunteer table after a page break, leaving no footer-only page', async () => {
    const footerOnly = []
    const missing = []
    for (let n = 1; n <= 120; n++) {
      const pages = await pageTexts(await buildMetricsPdf(report({
        friends: null,
        people: {
          members: mergePeople('member', people(n, 'M'), null),
          volunteers: [],
          showServiceRequests: true,
          showFriends: false,
        },
      })))
      const text = allText(pages)
      if (!text.includes('By volunteer') || !text.includes('No activity in this range.')) missing.push(n)
      if (pages.some(p => p.length === 1)) footerOnly.push(n)
    }
    expect(missing).toEqual([])
    expect(footerOnly).toEqual([])
  })

  it('puts the footer on every page', async () => {
    const pages = await pageTexts(await buildMetricsPdf(report({ people: peopleBlock({ members: 60, volunteers: 60 }) })))
    for (const p of pages) {
      expect(p).toContain('Village Green — generated for January 1 – July 30, 2026')
    }
  })

  // A friend:read-only caller: the response has no service-request fields.
  it('builds without Service Requests', async () => {
    const bytes = await buildMetricsPdf(report({
      serviceRequests: null,
      people: peopleBlock({ sr: false }),
    }))
    const text = allText(await pageTexts(bytes))
    expect(text).not.toContain('Categories')
    expect(text).not.toContain('Service Requests')
    expect(text).not.toContain('Completed')
    expect(text.join(' ')).not.toMatch(/Round trips|Hub-cancelled/)
    expect(text).toContain('Contact Types')
    expect(text).toContain('Activities')
  })

  it('builds without Friendly Calls & Visits', async () => {
    const bytes = await buildMetricsPdf(report({
      friends: null,
      people: peopleBlock({ friends: false }),
    }))
    const text = allText(await pageTexts(bytes))
    expect(text).not.toContain('Friendly Calls & Visits')
    expect(text).not.toContain('Contact Types')
    expect(text).not.toContain('Time spent')
    expect(text).toContain('Categories')
    expect(text).toContain('Completed')
  })

  it('survives empty charts and empty people', async () => {
    const empty = { ...FRIENDS, totals: { reports: 0, timeSpentMinutes: 0, volunteersActive: 0, membersContacted: 0 }, byContactType: [], byActivity: [] }
    const ct = contactTypeChart(empty, 'all', 'reports')
    const act = activityChart(empty, 'all', 'reports')
    const bytes = await buildMetricsPdf(report({
      serviceRequests: srBlock({
        views: {
          categories: { rows: [], status: 'unmatched', emptyMessage: 'No unmatched requests in this range' },
          services: { rows: [], status: 'unmatched', category: 'all', emptyMessage: 'No unmatched requests in this range' },
          outcomes: { rows: [], emptyMessage: 'No requests in this range' },
        },
      }),
      friends: friendsBlock({
        strip: friendsStrip(empty),
        views: {
          contactTypes: { rows: ct.rows, sliceCount: 0, chartType: 'pie', emptyMessage: 'No reports in this range' },
          activities: { rows: act.rows, sliceCount: 0, total: act.total, emptyMessage: 'No reports in this range' },
        },
      }),
      people: { members: [], volunteers: [], showServiceRequests: true, showFriends: true },
    }))
    const text = allText(await pageTexts(bytes))
    expect(text).toContain('No reports in this range')
    expect(text).toContain('No activity in this range.')
  })

  // Helvetica is WinAnsi-only; one stray character otherwise kills the document.
  it('does not throw on non-WinAnsi names', async () => {
    const bytes = await buildMetricsPdf(report({
      people: {
        members: mergePeople('member', [{ personId: '1', fullName: 'Ünicode, Zoë — 日本', count: 4 }], []),
        volunteers: [],
        showServiceRequests: true,
        showFriends: true,
      },
    }))
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(1)
  })

  // A long Services legend pushes later sections down; nothing may overlap
  // the footer, so the document simply grows.
  it('paginates a long Services legend', async () => {
    const bytes = await buildMetricsPdf(report({
      serviceRequests: srBlock({
        views: {
          categories: { rows: ROWS, status: 'completed', emptyMessage: 'x' },
          services: { rows: serviceRows(25), status: 'completed', category: 'all', emptyMessage: 'x' },
          outcomes: { rows: ROWS, emptyMessage: 'x' },
        },
      }),
    }))
    const text = allText(await pageTexts(bytes))
    expect(text).toContain('Service 24')
  })

  describe('winAnsi', () => {
    it('passes an em dash and a middle dot through unchanged', async () => {
      const pdf = await PDFDocument.create()
      const font = await pdf.embedFont(StandardFonts.Helvetica)
      expect(winAnsi('A — B · C', font)).toBe('A — B · C')
      // Also confirm it actually builds into a PDF without throwing.
      const bytes = await buildMetricsPdf(report({ villageName: 'Westerly — Sample · Village' }))
      expect((await pageTexts(bytes))[0]).toContain('Westerly — Sample · Village — Metrics')
    })

    it('keeps precomposed accented Latin characters intact (WinAnsi covers them)', async () => {
      const pdf = await PDFDocument.create()
      const font = await pdf.embedFont(StandardFonts.Helvetica)
      expect(winAnsi('Zoë', font)).toBe('Zoë')
      expect(winAnsi('Ünicode', font)).toBe('Ünicode')
    })

    it('degrades genuinely unencodable characters (CJK) to ? instead of throwing', async () => {
      const pdf = await PDFDocument.create()
      const font = await pdf.embedFont(StandardFonts.Helvetica)
      expect(winAnsi('日本', font)).toBe('??')
      expect(winAnsi('Ünicode, Zoë — 日本', font)).toBe('Ünicode, Zoë — ??')
    })

    it('falls back to the base letter for accents WinAnsi lacks', async () => {
      const pdf = await PDFDocument.create()
      const font = await pdf.embedFont(StandardFonts.Helvetica)
      // ő and ễ are outside WinAnsi; é and ë are inside and stay precomposed.
      expect(winAnsi('Erdős Nguyễn José Zoë', font)).toBe('Erdos Nguyen José Zoë')
    })
  })

  // ---- chart geometry ----
  // These three numbers must agree with what the CAPTURE renders at, or pdf-lib
  // stretches the raster to fit the draw box. They were hardcoded CHART_SIZE at
  // each site before bar mode, which is exactly how the first bar export came
  // out squashed.
  describe('chart geometry', () => {
    it('gives bars a wider slot than a pie', () => {
      expect(chartSlotWidth('pie')).toBe(CHART_SIZE)
      expect(chartSlotWidth('bar')).toBeGreaterThan(CHART_SIZE)
    })

    it('treats an absent chartType as a pie', () => {
      expect(chartSlotWidth(undefined)).toBe(CHART_SIZE)
      expect(chartDrawHeight(5, undefined)).toBe(CHART_SIZE)
    })

    it('draws a pie as a square regardless of slice count', () => {
      expect(chartDrawHeight(3, 'pie')).toBe(CHART_SIZE)
      expect(chartDrawHeight(12, 'pie')).toBe(CHART_SIZE)
    })

    // The point of sizing from bar count: consistent thickness across sections.
    // Stretching a 3-bar chart to a legend-sized card drew 40pt bars beside
    // Services' 15pt ones, on the same page.
    it('scales bar chart height with the bar count', () => {
      const three = chartDrawHeight(3, 'bar')
      const six = chartDrawHeight(6, 'bar')
      const nine = chartDrawHeight(9, 'bar')
      expect(six).toBeGreaterThan(three)
      // equal spacing per added bar — this is what keeps thickness constant
      expect(six - three).toBe(nine - six)
    })

    it('lets a short bar chart be shorter than the pie square', () => {
      // The CHART_SIZE floor exists so a square pie is never clipped. Applying it
      // to bars padded every short section with unusable whitespace.
      expect(chartDrawHeight(2, 'bar')).toBeLessThan(CHART_SIZE)
    })

    it('sizes the card to whichever of chart and legend is taller', () => {
      const manyRows = serviceRows(14)
      // legend-driven: 14 rows out-measure a 2-bar chart
      expect(chartContentHeight(manyRows, 2, 'bar')).toBeGreaterThan(chartDrawHeight(2, 'bar'))
      // chart-driven: 12 bars out-measure a 2-row legend
      const twoRows = serviceRows(2)
      expect(chartContentHeight(twoRows, 12, 'bar')).toBe(chartDrawHeight(12, 'bar'))
    })

    it('keeps the pie card on its original formula', () => {
      // max(CHART_SIZE, legend) — unchanged by the bar work, so pie exports are
      // byte-identical to before it.
      expect(chartContentHeight(ROWS, ROWS.length, 'pie')).toBe(CHART_SIZE)
      expect(chartContentHeight(serviceRows(20), 20, 'pie')).toBeGreaterThan(CHART_SIZE)
    })
  })

  // A bar report must produce a valid document, not just plausible numbers.
  it('builds a bar-mode report', async () => {
    const bytes = await buildMetricsPdf(report({
      serviceRequests: srBlock({
        views: {
          categories: { rows: ROWS, sliceCount: 2, chartType: 'bar', status: 'completed', emptyMessage: 'x' },
          services: { rows: ROWS, sliceCount: 2, chartType: 'bar', status: 'completed', category: 'all', emptyMessage: 'x' },
          outcomes: { rows: ROWS, sliceCount: 2, chartType: 'bar', emptyMessage: 'x' },
        },
      }),
    }))
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThanOrEqual(2)
  })
})
