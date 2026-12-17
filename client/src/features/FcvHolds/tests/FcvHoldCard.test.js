// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue'
import PrimeVue from 'primevue/config'
import FcvHoldCard from '../components/FcvHoldCard.vue'

vi.mock('../../PersonList/api/personApi.js', () => ({ getPersons: vi.fn(async () => []) }))

const nameHold = {
  holdId: '1', kind: 'name', role: 'member', nameKey: 'xxx', villageId: '4', rawName: 'XXX', submissionId: null,
  state: 'open', detail: { candidates: [], reportCount: 2, submissionIds: ['11', '12'], firstVisit: '2026-10-02', lastVisit: '2026-10-09' },
}
const dateHold = {
  holdId: '2', kind: 'date', role: null, nameKey: null, villageId: null, rawName: null, submissionId: '13',
  state: 'open', detail: { visitDate: '2026-03-14', submittedAt: '2026-06-20 09:15:00', rule: 'behind' },
}
const reports = [
  { id: '11', visitDate: '2026-10-02', submittedAt: '2026-10-03 10:00:00', rawVolunteerName: 'Jane Roe', rawMemberName: 'XXX', contactType: 'Phone', timeSpentMinutes: 20 },
  { id: '12', visitDate: '2026-10-09', submittedAt: '2026-10-10 10:00:00', rawVolunteerName: 'Jane Roe', rawMemberName: 'XXX', contactType: 'In-Person', timeSpentMinutes: 60 },
]

const mount = (props) => render(FcvHoldCard, {
  props: { villageName: 'Barrington', canResolve: true, act: vi.fn(async () => {}), ...props },
  global: { plugins: [PrimeVue] },
})

beforeEach(() => {
  window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener () {}, removeEventListener () {} }))
})
afterEach(() => cleanup())

describe('FcvHoldCard', () => {
  it('says what ignoring a name drops before doing it', async () => {
    const act = vi.fn(async () => {})
    const { getByRole, getByText } = mount({ hold: nameHold, reports, act })
    await fireEvent.click(getByRole('button', { name: 'Ignore this name' }))
    expect(getByText(/All 2 of its reports will be left out of every Friends list/)).toBeTruthy()
    expect(act).not.toHaveBeenCalled()
    await fireEvent.click(getByRole('button', { name: 'Ignore the name' }))
    expect(act).toHaveBeenCalledWith('ignore', undefined)
  })

  it('shows the hold’s visits', () => {
    const { getAllByText, getByText } = mount({ hold: nameHold, reports })
    expect(getAllByText('Jane Roe')).toHaveLength(2)
    expect(getByText('In-Person')).toBeTruthy()
  })

  it('ignores one report after saying the name stays', async () => {
    const act = vi.fn(async () => {})
    const { getByRole, getByText } = mount({ hold: nameHold, reports, act })
    await fireEvent.click(getByRole('button', { name: 'Ignore the Oct 9, 2026 report (Jane Roe with XXX)' }))
    expect(getByText(/“XXX” stays here for its other reports/)).toBeTruthy()
    expect(act).not.toHaveBeenCalled()
    await fireEvent.click(getByRole('button', { name: 'Ignore the report' }))
    expect(act).toHaveBeenCalledWith('ignoreReport', { submissionId: '12' })
  })

  it('marks an ignored report and offers to undo it', async () => {
    const act = vi.fn(async () => {})
    const ignored = [reports[0], { ...reports[1], decision: 'ignore' }]
    const { getByRole, getByText } = mount({ hold: nameHold, reports: ignored, act })
    expect(getByText('Ignored')).toBeTruthy()
    await fireEvent.click(getByRole('button', { name: 'Undo ignoring the Oct 9, 2026 report (Jane Roe with XXX)' }))
    expect(act).toHaveBeenCalledWith('unignoreReport', { submissionId: '12' })
  })

  it('says an all-ignored name has nothing waiting, and still offers Undo and Ignore the name', async () => {
    const both = reports.map(r => ({ ...r, decision: 'ignore' }))
    const { getByRole, getByText, getAllByText, queryByText } = mount({ hold: nameHold, reports: both })
    expect(getAllByText('All reports ignored').length).toBeGreaterThan(0)
    expect(getByText('0 reports waiting, 2 ignored')).toBeTruthy()
    expect(getByText(/Ignored reports stay listed, so they can be undone/)).toBeTruthy()
    expect(queryByText(/leave this list/)).toBeNull()
    expect(getByRole('button', { name: 'Undo ignoring the Oct 2, 2026 report (Jane Roe with XXX)' })).toBeTruthy()
    await fireEvent.click(getByRole('button', { name: 'Ignore this name' }))
    expect(getByText(/Nothing is waiting on this name: all its reports are ignored/)).toBeTruthy()
    expect(queryByText(/All 0 of its reports/)).toBeNull()
  })

  it('warns that ignoring the last waiting report leaves nothing waiting on the name', async () => {
    const oneLeft = [reports[0], { ...reports[1], decision: 'ignore' }]
    const { getByRole, getByText } = mount({ hold: nameHold, reports: oneLeft })
    await fireEvent.click(getByRole('button', { name: 'Ignore the Oct 2, 2026 report (Jane Roe with XXX)' }))
    expect(getByText(/That leaves nothing waiting on “XXX”/)).toBeTruthy()
  })

  it('offers no report-level ignore on a date hold or a closed hold', () => {
    const { queryByRole } = mount({ hold: { ...nameHold, state: 'closed' }, reports })
    expect(queryByRole('button', { name: /^Ignore the Oct/ })).toBeNull()
    cleanup()
    const date = mount({ hold: dateHold, reports: [{ ...reports[0], id: '13' }] })
    expect(date.queryByRole('button', { name: /^Ignore the Oct/ })).toBeNull()
  })

  it('closes a name hold without blaming JotForm', () => {
    const { getByText, queryByText } = mount({ hold: { ...nameHold, state: 'closed' }, reports })
    expect(getByText(/The sync no longer needs an answer for this name/)).toBeTruthy()
    expect(queryByText(/changed or was removed in JotForm/)).toBeNull()
  })

  it('accepts a date', async () => {
    const act = vi.fn(async () => {})
    const { getByRole, getByText } = mount({ hold: dateHold, reports: [], act })
    expect(getByText('Sent 98 days after the visit')).toBeTruthy()
    await fireEvent.click(getByRole('button', { name: 'Accept the date' }))
    expect(act).toHaveBeenCalledWith('accept', undefined)
  })

  it('shows an answer the sync has not carried out, and lets staff change it', async () => {
    const { getByText, getByRole, queryByRole } = mount({
      hold: nameHold, reports, answer: { kind: 'match', personId: '90' }, answerName: 'Mary Major',
    })
    expect(getByText('Matched to Mary Major.')).toBeTruthy()
    expect(queryByRole('button', { name: 'Ignore this name' })).toBeNull()
    await fireEvent.click(getByRole('button', { name: 'Change' }))
    await waitFor(() => expect(getByRole('button', { name: 'Ignore this name' })).toBeTruthy())
  })

  it('offers no answers without fcv_hold:resolve', () => {
    const { queryByRole } = mount({ hold: dateHold, reports: [], canResolve: false })
    expect(queryByRole('button', { name: 'Accept the date' })).toBeNull()
  })

  it('shows the error the API gives', async () => {
    const act = vi.fn(async () => { throw { body: { detail: 'person 9 is not a member' } } })
    const { getByRole, findByRole } = mount({ hold: dateHold, reports: [], act })
    await fireEvent.click(getByRole('button', { name: 'Accept the date' }))
    expect((await findByRole('alert')).textContent).toContain('person 9 is not a member')
  })

  it('names every member of a split answer', () => {
    const { getByText } = mount({
      hold: nameHold, reports,
      answer: { kind: 'split', personIds: ['485', '486'] }, answerNames: ['David Albrektson', 'Jeanne Albrektson'],
    })
    expect(getByText('Matched to David Albrektson and Jeanne Albrektson.')).toBeTruthy()
  })

  it('falls back to ids for a split whose names are not known yet', () => {
    const { getByText } = mount({ hold: nameHold, reports, answer: { kind: 'split', personIds: ['485', '486'] } })
    expect(getByText('Matched to person 485 and person 486.')).toBeTruthy()
  })
})
