// @vitest-environment jsdom
import { render, screen, cleanup, fireEvent } from '@testing-library/vue'
import { describe, it, expect, afterEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import DateRangeRow from '../DateRangeRow.vue'

afterEach(() => cleanup())

describe('DateRangeRow', () => {
  it('shows both bounds and the open-ended hint', () => {
    render(DateRangeRow, { props: { start: '2026-06-26', end: '' } })
    expect(screen.getByLabelText('From')).toHaveValue('2026-06-26')
    expect(screen.getByLabelText('To')).toHaveValue('')
    expect(screen.getByText('Leave “To” empty for no upper bound.')).toBeInTheDocument()
  })

  it('emits a bound only on change, not per keystroke', async () => {
    const { emitted } = render(DateRangeRow, { props: { start: '2026-06-26', end: '' } })
    const from = screen.getByLabelText('From')
    from.value = '2026-06-01'
    await fireEvent.input(from)
    expect(emitted()['update:start']).toBeUndefined()
    await fireEvent.change(from)
    expect(emitted()['update:start']).toEqual([['2026-06-01']])
    const to = screen.getByLabelText('To')
    to.value = '2026-07-01'
    await fireEvent.change(to)
    expect(emitted()['update:end']).toEqual([['2026-07-01']])
  })
})
