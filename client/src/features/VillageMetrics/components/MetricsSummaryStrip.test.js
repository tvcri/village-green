// @vitest-environment jsdom
import { render, screen, cleanup, within } from '@testing-library/vue'
import { describe, it, expect, afterEach } from 'vitest'
import MetricsSummaryStrip from './MetricsSummaryStrip.vue'

const SR = {
  label: 'Service Requests',
  accent: 'sr',
  stats: [
    { label: 'Requests', value: 42 },
    { label: 'Completed', value: 18 },
    { label: 'Cancelled', value: 5 },
    { label: 'Unmatched', value: 7 },
  ],
}
const FRIENDS = {
  label: 'Friendly Calls & Visits',
  accent: 'friends',
  stats: [
    { label: 'Reports', value: '48' },
    { label: 'Time spent', value: '41 h 30 m' },
    { label: 'Volunteers reporting', value: '5' },
    { label: 'Members contacted', value: '9' },
  ],
}

describe('MetricsSummaryStrip', () => {
  afterEach(() => {
    cleanup()
  })

  it('renders each group with its label and its labeled stats', () => {
    render(MetricsSummaryStrip, { props: { groups: [SR, FRIENDS] } })

    const sr = screen.getByRole('group', { name: 'Service Requests' })
    for (const [label, value] of [['Requests', '42'], ['Completed', '18'], ['Cancelled', '5'], ['Unmatched', '7']]) {
      expect(within(sr).getByText(label)).toBeTruthy()
      expect(within(sr).getByText(value)).toBeTruthy()
    }

    const fr = screen.getByRole('group', { name: 'Friendly Calls & Visits' })
    expect(within(fr).getByText('Time spent')).toBeTruthy()
    expect(within(fr).getByText('41 h 30 m')).toBeTruthy()
    expect(within(fr).getByText('Members contacted')).toBeTruthy()
  })

  it('tags each group with its program accent', () => {
    const { container } = render(MetricsSummaryStrip, { props: { groups: [SR, FRIENDS] } })
    const groups = container.querySelectorAll('.stat-group')
    expect(groups).toHaveLength(2)
    expect(groups[0].classList).toContain('accent-sr')
    expect(groups[1].classList).toContain('accent-friends')
  })

  it('renders a single group when only one program is present', () => {
    render(MetricsSummaryStrip, { props: { groups: [FRIENDS] } })
    expect(screen.getAllByRole('group')).toHaveLength(1)
    expect(screen.queryByText('Service Requests')).toBeNull()
  })

  it('renders zero counts rather than blanking them', () => {
    const zero = { ...SR, stats: SR.stats.map(s => ({ ...s, value: 0 })) }
    render(MetricsSummaryStrip, { props: { groups: [zero] } })
    expect(screen.getAllByText('0')).toHaveLength(4)
  })
})
