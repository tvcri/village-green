// @vitest-environment jsdom
import { render, screen, cleanup, fireEvent } from '@testing-library/vue'
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import PrimeVue from 'primevue/config'
import MetricsChartCard from './MetricsChartCard.vue'
import { formatMinutes } from '../lib/friendsView.js'
import * as csvUtils from '../../../shared/lib/csvUtils.js'

// Captures the props Chart was rendered with, so tests can assert on chart
// type and options without a canvas. Reset in beforeEach.
let chartProps = null
const ChartStub = {
  name: 'Chart',
  props: ['type', 'data', 'options'],
  setup (props) {
    chartProps = props
    return () => null
  },
}

const SLICES = [
  { label: 'Rides', value: 8, color: '#22c55e' },
  { label: 'Errands', value: 2, color: '#f59e0b' },
]

const ROWS = [
  { label: 'Rides', value: 8, color: '#22c55e', pct: 0.8 },
  { label: 'Errands', value: 2, color: '#f59e0b', pct: 0.2 },
]

function mountCard (props) {
  return render(MetricsChartCard, {
    props: { slices: SLICES, rows: ROWS, emptyMessage: 'No data in this range.', ...props },
    global: { plugins: [PrimeVue], stubs: { Chart: ChartStub } },
  })
}

describe('MetricsChartCard', () => {
  beforeEach(() => {
    window.matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })
    chartProps = null
  })

  afterEach(() => cleanup())

  it('renders one row per rows entry with label, value, and formatted pct', () => {
    mountCard({})
    expect(screen.getByText('Rides')).toBeTruthy()
    expect(screen.getByText('Errands')).toBeTruthy()
    expect(screen.getByText('8')).toBeTruthy()
    expect(screen.getByText('2')).toBeTruthy()
    expect(screen.getByText('80%')).toBeTruthy()
    expect(screen.getByText('20%')).toBeTruthy()
  })

  it('shows emptyMessage in place of the chart when slices is empty, but still renders rows', () => {
    mountCard({ slices: [] })
    expect(screen.getByText('No data in this range.')).toBeTruthy()
    // rows table still renders even though there are no slices
    expect(screen.getByText('Rides')).toBeTruthy()
    expect(screen.getByText('80%')).toBeTruthy()
  })

  it('renders the chart when slices are present', () => {
    mountCard({})
    expect(chartProps).not.toBeNull()
  })

  it('tolerates a single-slice pie (serviceChart "Other" collapse edge case)', () => {
    mountCard({
      slices: [{ label: 'Other', value: 10, color: '#94a3b8' }],
      rows: [{ label: 'Other', value: 10, color: '#94a3b8', pct: 1 }],
    })
    expect(screen.getByText('Other')).toBeTruthy()
    expect(screen.getByText('100%')).toBeTruthy()
    expect(chartProps).not.toBeNull()
  })

  it('renders a pie chart by default', () => {
    mountCard({})
    expect(chartProps.type).toBe('pie')
    expect(chartProps.options.indexAxis).toBeUndefined()
  })

  it('renders a horizontal bar chart when chartType is bar', () => {
    mountCard({ chartType: 'bar' })
    expect(chartProps.type).toBe('bar')
    expect(chartProps.options.indexAxis).toBe('y')
  })

  // Time spent must never read as raw minutes, the value axis included.
  it('formats the bar value axis with a supplied formatValue', () => {
    mountCard({ chartType: 'bar', formatValue: v => `${v} min-fmt` })
    expect(chartProps.options.scales.x.ticks.callback(90)).toBe('90 min-fmt')
  })

  it('keeps value-axis ticks to whole numbers, counts and minutes alike', () => {
    mountCard({ chartType: 'bar' })
    expect(chartProps.options.scales.x.ticks.precision).toBe(0)
    mountCard({ chartType: 'bar', formatValue: formatMinutes })
    expect(chartProps.options.scales.x.ticks.precision).toBe(0)
  })

  it('caps the legend at the default height unless tallLegend is set', () => {
    mountCard({})
    expect(document.querySelector('.legend-table-wrap').classList.contains('tall')).toBe(false)
    cleanup()
    mountCard({ tallLegend: true })
    expect(document.querySelector('.legend-table-wrap').classList.contains('tall')).toBe(true)
  })

  it('leaves plain-count bar ticks to Chart.js', () => {
    mountCard({ chartType: 'bar' })
    expect(chartProps.options.scales.x.ticks.callback).toBeUndefined()
  })

  // ---- bar entry animation ----
  // Chart.js's default numeric animations are pie/line-oriented (x, y,
  // borderWidth, radius, tension) and the bar controller overrides them, so
  // bars appeared fully drawn while the pie swept in. The explicit animations.x
  // is what restores the grow-in. It reads as decorative config — pinning it so
  // a tidy-up of chartOptions cannot silently delete it, since the loss is
  // invisible in review and only shows in a browser.
  it('animates bar length from the axis origin', () => {
    mountCard({ chartType: 'bar' })
    const x = chartProps.options.animations?.x
    expect(x).toBeTruthy()
    expect(x.type).toBe('number')
    expect(x.duration).toBe(1000)
  })

  it('adds no bar animation config to a pie', () => {
    mountCard({})
    expect(chartProps.options.animations).toBeUndefined()
  })

  // `from` applies ONLY to the initial render. Without the mode check, every
  // status-filter or legs change would collapse the bars to zero and regrow
  // them instead of sliding to the new values.
  it('starts the initial bar render at the axis zero', () => {
    mountCard({ chartType: 'bar' })
    const ctx = {
      type: 'data',
      mode: 'default',
      chart: { scales: { x: { getPixelForValue: v => (v === 0 ? 42 : 999) } } },
    }
    expect(chartProps.options.animations.x.from(ctx)).toBe(42)
  })

  it('leaves later bar updates to animate from their previous value', () => {
    mountCard({ chartType: 'bar' })
    const scales = { x: { getPixelForValue: () => 42 } }
    // a non-initial update: undefined means "animate from where you are"
    expect(chartProps.options.animations.x.from({ type: 'data', mode: 'resize', chart: { scales } })).toBeUndefined()
    expect(chartProps.options.animations.x.from({ type: 'dataset', mode: 'default', chart: { scales } })).toBeUndefined()
  })

  it('hides the built-in chart legend in both modes', () => {
    mountCard({ chartType: 'bar' })
    expect(chartProps.options.plugins.legend.display).toBe(false)
  })

  // Chart.js sets context.parsed to a NUMBER for a pie but an OBJECT for a
  // bar; with indexAxis:'y' the value is on .x. Reading the wrong one puts
  // "[object Object]" in the tooltip.
  it('formats the pie tooltip from a numeric parsed value', () => {
    mountCard({})
    const ctx = { label: 'Rides', parsed: 8, dataset: { data: [8, 2] } }
    expect(chartProps.options.plugins.tooltip.callbacks.label(ctx)).toBe('Rides: 8 (80%)')
  })

  it('formats the bar tooltip from parsed.x', () => {
    mountCard({ chartType: 'bar' })
    const ctx = { label: 'Rides', parsed: { x: 8, y: 0 }, dataset: { data: [8, 2] } }
    expect(chartProps.options.plugins.tooltip.callbacks.label(ctx)).toBe('Rides: 8 (80%)')
  })

  // Mirrors the PDF legend's Total line (see `legend` in metricsPdf.js).
  it('renders a Total row summing the displayed values', () => {
    mountCard({})
    const foot = document.querySelector('.legend-table tfoot')
    expect(foot).toBeTruthy()
    expect(foot.textContent).toContain('Total')
    expect(foot.textContent).toContain('10') // 8 + 2
  })

  it('sums the rows as displayed, including a merged Other row', () => {
    mountCard({
      slices: [{ label: 'Rides', value: 5, color: '#22c55e' }],
      rows: [
        { label: 'Rides', value: 5, color: '#22c55e', pct: 0.5 },
        { label: 'Other', value: 5, color: '#94a3b8', pct: 0.5 },
      ],
    })
    expect(document.querySelector('.legend-table tfoot').textContent).toContain('10')
  })

  it('omits the Total row entirely when there are no rows', () => {
    mountCard({ slices: [], rows: [] })
    expect(document.querySelector('.legend-table tfoot')).toBeNull()
    expect(screen.queryByText('Total')).toBeNull()
  })

  it('shows no download button without a csvFilename', () => {
    mountCard({ csvFilename: '' })
    expect(screen.queryByRole('button', { name: /download csv/i })).toBeNull()
  })

  it('downloads the legend rows as CSV', async () => {
    const spy = vi.spyOn(csvUtils, 'downloadCsv').mockImplementation(() => {})
    mountCard({
      rows: [
        { label: 'Rides', value: 704, color: '#22c55e', pct: 0.8009 },
        { label: 'Errands', value: 53, color: '#f59e0b', pct: 0.0603 },
      ],
      csvFilename: 'sample-categories-2026-01-01-2026-07-30.csv',
    })

    await fireEvent.click(screen.getByRole('button', { name: /download csv/i }))

    expect(spy).toHaveBeenCalledTimes(1)
    const [csv, filename] = spy.mock.calls[0]
    expect(filename).toBe('sample-categories-2026-01-01-2026-07-30.csv')
    expect(csv.split('\n')[0]).toBe('Label,Value,Pct')
    expect(csv).toContain('Rides,704,80%')
    spy.mockRestore()
  })

  it('labels a time export by minutes and the card pct header, keeping raw minutes', async () => {
    const spy = vi.spyOn(csvUtils, 'downloadCsv').mockImplementation(() => {})
    mountCard({
      rows: [{ label: 'Phone', value: 2490, color: '#111', pct: 0.5, display: '41 h 30 m' }],
      csvFilename: 'x.csv',
      formatValue: formatMinutes,
      valueHeader: 'Time spent (minutes)',
      pctHeader: '% of time',
    })
    await fireEvent.click(screen.getByRole('button', { name: /download csv/i }))
    const [csv] = spy.mock.calls[0]
    expect(csv.split('\n')[0]).toBe('Label,Time spent (minutes),% of time')
    expect(csv).toContain('Phone,2490,50%')
    spy.mockRestore()
  })

  it('labels a reports export Reports', async () => {
    const spy = vi.spyOn(csvUtils, 'downloadCsv').mockImplementation(() => {})
    mountCard({ csvFilename: 'x.csv', valueHeader: 'Reports', pctHeader: '% of reports' })
    await fireEvent.click(screen.getByRole('button', { name: /download csv/i }))
    expect(spy.mock.calls[0][0].split('\n')[0]).toBe('Label,Reports,% of reports')
    spy.mockRestore()
  })

  it('does not apply bar-mode layout for a pie', () => {
    mountCard({})
    expect(document.querySelector('.chart-card.bar-mode')).toBeNull()
  })

  it('applies bar-mode layout for a bar chart', () => {
    mountCard({ chartType: 'bar' })
    expect(document.querySelector('.chart-card.bar-mode')).toBeTruthy()
  })

  // A FLOOR, not a height: the chart is a flex sibling of the legend, so it
  // stretches to the legend's height for free. min-height only bites when the
  // bar count needs more room than that. 2 bars * 44 + 48 = 136.
  //
  // On mobile the card stacks, there is no sibling to stretch against, and this
  // floor becomes the ACTUAL height — which is why the per-bar band is 44 and
  // not the 28 that sufficed while desktop's legend always won.
  it('floors the bar chart container height at the slice count', () => {
    mountCard({ chartType: 'bar' })
    expect(document.querySelector('.chart-container').style.minHeight).toBe('136px')
  })

  it('grows the floor with each additional bar', () => {
    mountCard({
      chartType: 'bar',
      slices: [
        { label: 'A', value: 3, color: '#111' },
        { label: 'B', value: 2, color: '#222' },
        { label: 'C', value: 1, color: '#333' },
      ],
    })
    // 3 bars * 44 + 48 = 180 — one band more than the two-bar case above
    expect(document.querySelector('.chart-container').style.minHeight).toBe('180px')
  })

  // Setting `height` would opt the chart out of the flex row's stretch, which
  // is exactly what left a 3-bar chart in a stub of a box beside a tall table.
  it('sets no fixed height in bar mode, so the column can stretch', () => {
    mountCard({ chartType: 'bar' })
    expect(document.querySelector('.chart-container').style.height).toBe('')
  })

  // No bars to measure — an empty container must not collapse to zero, or the
  // empty message has nowhere to render.
  it('falls back to a fixed floor for an empty bar chart', () => {
    mountCard({ chartType: 'bar', slices: [] })
    expect(document.querySelector('.chart-container').style.minHeight).toBe('280px')
  })

  // The pie keeps its CSS-driven square; no inline sizing at all.
  it('leaves the pie container height to CSS', () => {
    mountCard({})
    expect(document.querySelector('.chart-container').style.height).toBe('')
    expect(document.querySelector('.chart-container').style.minHeight).toBe('')
  })

  // ---- overlapping categories and formatted values ----
  describe('total, formatValue, pctHeader and note', () => {
    const TIME_ROWS = [
      { label: 'Phone', value: 120, color: '#111', pct: 120 / 140, display: '2 h' },
      { label: 'Visit', value: 60, color: '#222', pct: 60 / 140, display: '1 h' },
    ]
    const timeProps = {
      rows: TIME_ROWS,
      slices: TIME_ROWS.map(({ label, value, color }) => ({ label, value, color })),
      total: 140,
      formatValue: formatMinutes,
      pctHeader: '% of time',
      note: 'Activities overlap; shares can exceed 100%.',
    }

    it('shows the given total through formatValue instead of the row sum', () => {
      mountCard(timeProps)
      expect(document.querySelector('.legend-table tfoot').textContent).toContain('2 h 20 m')
      expect(document.querySelector('.legend-table tfoot').textContent).not.toContain('180')
    })

    it('renders the pct header and the note', () => {
      mountCard(timeProps)
      expect(screen.getByText('% of time')).toBeTruthy()
      expect(screen.queryByText('Pct')).toBeNull()
      expect(screen.getByText('Activities overlap; shares can exceed 100%.')).toBeTruthy()
    })

    it("shows each row's own display text and pct", () => {
      mountCard(timeProps)
      expect(screen.getByText('2 h')).toBeTruthy()
      expect(screen.getByText('86%')).toBeTruthy()
    })

    it('formats a row value with formatValue when it has no display', () => {
      mountCard({ rows: [{ label: 'Phone', value: 90, color: '#111', pct: 1 }], formatValue: formatMinutes })
      expect(document.querySelector('.legend-table tbody').textContent).toContain('1 h 30 m')
    })

    it('uses the row pct and formatted value in the tooltip', () => {
      mountCard(timeProps)
      const ctx = { label: 'Phone', parsed: 120, dataset: { data: [120, 60] } }
      expect(chartProps.options.plugins.tooltip.callbacks.label(ctx)).toBe('Phone: 2 h (86%)')
    })

    it('leaves an existing render unchanged without the new props', () => {
      mountCard({})
      expect(screen.getByText('Pct')).toBeTruthy()
      expect(document.querySelector('.legend-table tfoot').textContent).toContain('10')
      expect(document.querySelector('.legend-note')).toBeNull()
    })
  })
})
