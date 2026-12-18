import { describe, it, expect } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { pageTexts } from '../../VillageMetrics/lib/pdfText.test-helper.js'
import { buildMetaMetricsPdf, metaPdfSections, MAX_ROWS_PER_PAGE, srCards, stripCardsFor } from './metaMetricsPdf.js'
import {
  SUMMARY_SERIES, CONTACT_TYPE_SERIES, ACTIVITY_SERIES,
  summaryRows, contactTypeRows, activityRows, hubRow, overlapNote,
} from './friendsByVillage.js'
import { friendsFixture } from './friendsFixture.test-helper.js'
import { friendsStrip } from '../../VillageMetrics/lib/friendsView.js'
import { barSegments } from './barGeometry.js'
import { STATUS_SERIES } from './reduceCells.js'
import { CATEGORY_SERIES } from './byVillageCategory.js'

const OUTCOME_ROWS = [
  { villageId: '1', villageName: 'Barrington', completed: 866, cancelled: 134, unmatched: 2, total: 1002 },
  { villageId: '2', villageName: 'Warwick', completed: 731, cancelled: 78, unmatched: 46, total: 855 },
]

const CATEGORY_ROWS = [
  { villageId: '1', villageName: 'Barrington', Rides: 431, Errands: 97, 'Home Help': 66, 'Tech Support': 12, total: 606 },
  { villageId: '2', villageName: 'Warwick', Rides: 212, Errands: 13, 'Home Help': 18, 'Tech Support': 15, total: 258 },
]

const report = (over = {}) => ({
  start: '2026-01-01',
  end: '2026-08-21',
  strip: {
    villages: 13, requests: 6026, completed: 5161, cancelled: 614, unmatched: 251,
    completedPct: 85.6, cancelledPct: 10.2, unmatchedPct: 7.3,
    completedPctBase: 'of all', cancelledPctBase: 'of all', unmatchedPctBase: 'of not cancelled',
  },
  view: 'counts',
  sections: [
    { key: 'outcomes', title: 'Outcomes', note: 'Bars share one scale.', rows: OUTCOME_ROWS, series: STATUS_SERIES },
    { key: 'categories', title: 'Categories', note: 'Completed work only.', rows: CATEGORY_ROWS, series: CATEGORY_SERIES },
  ],
  ...over,
})

describe('metaPdfSections', () => {
  it('paginates a section that will not fit on one page', () => {
    const many = Array.from({ length: MAX_ROWS_PER_PAGE + 5 }, (_, i) => ({
      villageId: String(i), villageName: `V${i}`, completed: 10, cancelled: 1, unmatched: 0, total: 11,
    }))
    const pages = metaPdfSections([
      { key: 'outcomes', title: 'Outcomes', rows: many, series: STATUS_SERIES },
    ])
    expect(pages.length).toBe(2)
    expect(pages[0].rows).toHaveLength(MAX_ROWS_PER_PAGE)
    expect(pages[1].rows).toHaveLength(5)
  })

  // Both of these were real bugs, and neither was caught by asserting page
  // count and PDF validity: a multi-page section computed its bar scale and its
  // totals row from the PAGE's rows. Page 2's busiest village drew full width
  // whatever page 1 held, and the totals row printed the page's sum under a
  // bold "Total" — while the section note promised one shared scale.
  it('carries the whole section beside each page slice', () => {
    const many = Array.from({ length: MAX_ROWS_PER_PAGE + 5 }, (_, i) => ({
      villageId: String(i), villageName: `V${i}`, completed: 10, cancelled: 1, unmatched: 0, total: 11,
    }))
    const [p1, p2] = metaPdfSections([
      { key: 'outcomes', title: 'Outcomes', rows: many, series: STATUS_SERIES },
    ])
    expect(p1.allRows).toHaveLength(many.length)
    expect(p2.allRows).toHaveLength(many.length)
    // The offset is what lets a page take its own share of section-wide
    // geometry without searching for its rows by identity.
    expect(p1.rowOffset).toBe(0)
    expect(p2.rowOffset).toBe(MAX_ROWS_PER_PAGE)
  })

  it('scales a section’s bars identically on every page it spans', () => {
    // The busiest village is on page 1; an identical total on page 2 must draw
    // the same length. Scoped to the page, page 2 would rescale to its own max.
    const rows = Array.from({ length: MAX_ROWS_PER_PAGE + 3 }, (_, i) => ({
      villageId: String(i), villageName: `V${i}`,
      completed: 20, cancelled: 0, unmatched: 0, total: 20,
    }))
    rows[0] = { ...rows[0], completed: 500, total: 500 }   // page 1, the max
    const pages = metaPdfSections([
      { key: 'outcomes', title: 'Outcomes', rows, series: STATUS_SERIES },
    ])
    const widthOn = page => {
      const scope = page.allRows
      const { trackPct } = barSegments(scope, STATUS_SERIES, 'counts')
      return trackPct[page.rowOffset]   // this page's FIRST row
    }
    // Page 2's first row has total 20, same as page 1's second row.
    const { trackPct } = barSegments(pages[0].allRows, STATUS_SERIES, 'counts')
    expect(widthOn(pages[1])).toBeCloseTo(trackPct[1], 6)
    expect(widthOn(pages[1])).toBeCloseTo(20 / 500 * 100, 6)
  })

  it('marks a continued page so a reader knows the table did not restart', () => {
    const many = Array.from({ length: MAX_ROWS_PER_PAGE + 1 }, (_, i) => ({
      villageId: String(i), villageName: `V${i}`, completed: 1, cancelled: 0, unmatched: 0, total: 1,
    }))
    const pages = metaPdfSections([
      { key: 'outcomes', title: 'Outcomes', rows: many, series: STATUS_SERIES },
    ])
    expect(pages[0].continued).toBe(false)
    expect(pages[1].continued).toBe(true)
  })

  it('starts each section on its own page, never sharing one', () => {
    const pages = metaPdfSections(report().sections)
    expect(pages).toHaveLength(2)
    expect(pages[0].key).toBe('outcomes')
    expect(pages[1].key).toBe('categories')
  })

  it('drops a section with no rows rather than printing an empty table', () => {
    const pages = metaPdfSections([
      { key: 'outcomes', title: 'Outcomes', rows: [], series: STATUS_SERIES },
      { key: 'categories', title: 'Categories', rows: CATEGORY_ROWS, series: CATEGORY_SERIES },
    ])
    expect(pages).toHaveLength(1)
    expect(pages[0].key).toBe('categories')
  })
})

describe('buildMetaMetricsPdf', () => {
  it('produces a PDF', async () => {
    const bytes = await buildMetaMetricsPdf(report())
    expect(bytes).toBeInstanceOf(Uint8Array)
    // %PDF- magic number.
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
  })

  it('makes one page per section', async () => {
    const { PDFDocument } = await import('pdf-lib')
    const doc = await PDFDocument.load(await buildMetaMetricsPdf(report()))
    expect(doc.getPageCount()).toBe(2)
  })

  it('survives a report with no sections at all', async () => {
    const bytes = await buildMetaMetricsPdf(report({ sections: [] }))
    const { PDFDocument } = await import('pdf-lib')
    const doc = await PDFDocument.load(bytes)
    // Still a valid one-page document carrying the header and the strip.
    expect(doc.getPageCount()).toBe(1)
  })

  it('renders share view without throwing on percentage cells', async () => {
    const bytes = await buildMetaMetricsPdf(report({ view: 'percent' }))
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
  })

  it('does not throw on a village with no requests', async () => {
    const rows = [...OUTCOME_ROWS, {
      villageId: '3', villageName: 'Empty Harbor', completed: 0, cancelled: 0, unmatched: 0, total: 0,
    }]
    const bytes = await buildMetaMetricsPdf(report({
      sections: [{ key: 'outcomes', title: 'Outcomes', rows, series: STATUS_SERIES }],
    }))
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
  })

  it('prints a true zero as a middle dot and counts with separators', async () => {
    const rows = [...OUTCOME_ROWS, {
      villageId: '3', villageName: 'Empty Harbor', completed: 0, cancelled: 0, unmatched: 0, total: 0,
    }]
    const [p1] = await pageTexts(await buildMetaMetricsPdf(report({
      sections: [{ key: 'outcomes', title: 'Outcomes', rows, series: STATUS_SERIES }],
    })))
    const at = p1.indexOf('Empty Harbor')
    expect(p1.slice(at, at + 5)).toEqual(['Empty Harbor', '·', '·', '·', '·'])
    const all = p1.indexOf('All Villages')
    expect(p1.slice(all, all + 5)).toEqual(['All Villages', '1,597', '212', '48', '1,857'])
  })
})

describe('Friendly Calls & Visits pages', () => {
  const FRIENDS = friendsFixture(['Barrington', 'Warwick'])
  const FRIENDS_STRIP = friendsStrip(FRIENDS)
  const friendsSections = () => [
    { key: 'summary', program: 'friends', title: 'Friendly Calls & Visits — Summary', view: 'counts',
      overlap: overlapNote(summaryRows(FRIENDS), hubRow(FRIENDS, 'summary'), 'reports'),
      rows: summaryRows(FRIENDS), series: SUMMARY_SERIES, totalsRow: hubRow(FRIENDS, 'summary'), bars: false, showTotal: false },
    { key: 'contact-types', program: 'friends', title: 'Contact Types',
      rows: contactTypeRows(FRIENDS, 'all', 'reports'), series: CONTACT_TYPE_SERIES,
      totalsRow: hubRow(FRIENDS, 'contact-types', {}), totalHeader: 'Total' },
    { key: 'activities', program: 'friends', title: 'Activities',
      rows: activityRows(FRIENDS, 'all', 'reports'), series: ACTIVITY_SERIES,
      totalsRow: hubRow(FRIENDS, 'activities', {}), bars: false, totalHeader: 'Reports' },
  ]

  it('each page carries its own program\'s figures', () => {
    const r = report({ friendsStrip: FRIENDS_STRIP })
    expect(stripCardsFor(r, 'sr').map(c => c.label)).toEqual(['Requests', 'Completed', 'Cancelled', 'Unmatched'])
    expect(stripCardsFor(r, 'friends').map(c => c.label)).toEqual(['Reports', 'Time spent', 'Volunteers reporting', 'Members contacted'])
    expect(stripCardsFor(report({ strip: null, friendsStrip: FRIENDS_STRIP }), null)[0].label).toBe('Reports')
  })

  it('keeps the outcome percentages with their bases', () => {
    expect(srCards(report().strip)[3].note).toBe('7.3% of not cancelled')
  })

  it('builds both programs, in both views', async () => {
    for (const view of ['counts', 'percent']) {
      const bytes = await buildMetaMetricsPdf(report({
        view, friendsStrip: FRIENDS_STRIP, sections: [...report().sections, ...friendsSections()],
      }))
      const doc = await PDFDocument.load(bytes)
      expect(doc.getPageCount()).toBe(5)
    }
  })

  it('builds a Friends-only report', async () => {
    const bytes = await buildMetaMetricsPdf(report({ strip: null, friendsStrip: FRIENDS_STRIP, sections: friendsSections() }))
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(3)
  })
})
