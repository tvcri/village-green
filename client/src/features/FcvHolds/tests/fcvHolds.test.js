import { describe, expect, it } from 'vitest'
import {
  allReportsIgnored, answerFor, daysLate, dateProblem, formatDate, indexNameMatches, initialSearch, mergeResults,
  reportTally, reportsFor, searchQueries, statusLine, withRole,
} from '../lib/fcvHolds.js'

const nameHold = (o = {}) => ({
  holdId: '1', kind: 'name', role: 'member', nameKey: 'mary major', villageId: '4', rawName: 'Mary  Major',
  submissionId: null, state: 'open', detail: { candidates: [], reportCount: 2, submissionIds: ['11', '12'] }, ...o,
})
const dateHold = (o = {}) => ({
  holdId: '2', kind: 'date', role: null, nameKey: null, villageId: null, rawName: null, submissionId: '13',
  state: 'open', detail: { visitDate: '2026-03-14', submittedAt: '2026-06-20 09:15:00', rule: 'behind' }, ...o,
})
const reports = new Map([
  ['11', { id: '11', villageId: '4', villageName: 'Barrington', decision: null }],
  ['12', { id: '12', villageId: '4', villageName: 'Barrington', decision: null }],
  ['13', { id: '13', villageId: '7', villageName: 'Wood River', decision: 'accept' }],
])

describe('answerFor', () => {
  it('finds a name answer by role, village and name key', () => {
    const m = indexNameMatches([{ role: 'member', villageId: '4', nameKey: 'mary major', personId: '90', ignore: false }])
    expect(answerFor(nameHold(), m, reports)).toEqual({ kind: 'match', personId: '90' })
  })
  it('reads a split name answer as several members', () => {
    const m = indexNameMatches([{ role: 'member', villageId: '4', nameKey: 'mary major', personId: '485', personIds: ['485', '486'], ignore: false }])
    expect(answerFor(nameHold(), m, reports)).toEqual({ kind: 'split', personIds: ['485', '486'] })
  })
  it('keeps a one-member personIds a plain match', () => {
    const m = indexNameMatches([{ role: 'member', villageId: '4', nameKey: 'mary major', personId: '90', personIds: ['90'], ignore: false }])
    expect(answerFor(nameHold(), m, reports)).toEqual({ kind: 'match', personId: '90' })
  })
  it('does not take an answer for another role or village', () => {
    const m = indexNameMatches([
      { role: 'volunteer', villageId: '4', nameKey: 'mary major', personId: '90', ignore: false },
      { role: 'member', villageId: '5', nameKey: 'mary major', personId: '91', ignore: false },
    ])
    expect(answerFor(nameHold(), m, reports)).toBeNull()
  })
  it('matches a hold with no village to an answer with no village', () => {
    const m = indexNameMatches([{ role: 'member', villageId: null, nameKey: 'mary major', personId: null, ignore: true }])
    expect(answerFor(nameHold({ villageId: null }), m, reports)).toEqual({ kind: 'ignore' })
  })
  it('reads a date answer from the report', () => {
    expect(answerFor(dateHold(), new Map(), reports)).toEqual({ kind: 'accept' })
    expect(answerFor(dateHold({ submissionId: '11' }), new Map(), reports)).toBeNull()
  })
})

describe('reportsFor', () => {
  it('lists a name hold’s reports from detail.submissionIds', () => {
    expect(reportsFor(nameHold(), reports).map(r => r.id)).toEqual(['11', '12'])
  })
  it('is null when the sync did not list them', () => {
    expect(reportsFor(nameHold({ detail: { reportCount: 2 } }), reports)).toBeNull()
  })
  it('gives a date hold its one report', () => {
    expect(reportsFor(dateHold(), reports).map(r => r.id)).toEqual(['13'])
  })
})

describe('dates', () => {
  it('counts days on civil dates, whatever the local time zone', () => {
    expect(daysLate('2026-03-14', '2026-06-20 23:59:00')).toBe(98)
    expect(daysLate('2026-06-21', '2026-06-20 08:00:00')).toBe(-1)
  })
  it('words the problem', () => {
    expect(dateProblem(dateHold())).toBe('Sent 98 days after the visit')
    expect(dateProblem(dateHold({ detail: { visitDate: '2026-06-23', submittedAt: '2026-06-20 08:00:00' } })))
      .toBe('Visit dated 3 days after the report was sent')
  })
  it('formats a civil date without shifting it', () => {
    expect(formatDate('2026-03-01')).toBe('Mar 1, 2026')
    expect(formatDate('2026-03-01 00:30:00', { year: false })).toBe('Mar 1')
    expect(formatDate(null)).toBe('')
  })
})

describe('person search', () => {
  it('plans requests for what staff typed', () => {
    expect(searchQueries('a')).toEqual([])
    expect(searchQueries(' jdoe@example.org ')).toEqual([{ email: 'jdoe@example.org' }])
    expect(searchQueries('Doe')).toEqual([{ lastName: 'Doe' }, { firstName: 'Doe' }])
    expect(searchQueries('Jon  van Doe')).toEqual([
      { firstName: 'Jon', lastName: 'Doe' }, { lastName: 'Doe' }, { firstName: 'Jon' },
    ])
  })
  it('starts from the volunteer’s email, else the typed last word', () => {
    expect(initialSearch(nameHold({ role: 'volunteer', detail: { email: 'j@example.org' } }))).toBe('j@example.org')
    expect(initialSearch(nameHold({ detail: { email: 'j@example.org' } }))).toBe('Major')
    expect(initialSearch(nameHold({ rawName: '  ' }))).toBe('')
    expect(initialSearch(nameHold({ rawName: 'David and Jean Albrektson a' }))).toBe('Albrektson')
    expect(initialSearch(nameHold({ rawName: 'J. R.' }))).toBe('')
  })
  it('keeps only people with the hold’s role, Dropped included', () => {
    const rows = [
      { personId: '1', memberStatus: 'Dropped', volunteerStatus: null },
      { personId: '2', memberStatus: null, volunteerStatus: 'Active' },
    ]
    expect(withRole(rows, 'member').map(r => r.personId)).toEqual(['1'])
    expect(withRole(rows, 'volunteer').map(r => r.personId)).toEqual(['2'])
  })
  it('merges result lists without repeats, first list first', () => {
    expect(mergeResults([[{ personId: '2' }], [{ personId: 1 }, { personId: '2' }]]).map(r => String(r.personId)))
      .toEqual(['2', '1'])
  })
  it('describes a result', () => {
    expect(statusLine({ village: { name: 'Westerly' }, memberStatus: 'Dropped', deceased: true }, 'member'))
      .toBe('Westerly · Dropped member · Deceased')
  })
})

describe('reportTally / allReportsIgnored', () => {
  const r = (id, decision = null) => ({ id, decision })
  it('counts from the loaded reports, so an ignore shows before the next pass', () => {
    expect(reportTally(nameHold(), [r('11'), r('12', 'ignore')])).toEqual({ waiting: 1, ignored: 1 })
  })
  it('falls back to the sync\'s counts without reports', () => {
    expect(reportTally(nameHold({ detail: { reportCount: 0, ignoredCount: 3 } }), null)).toEqual({ waiting: 0, ignored: 3 })
  })
  it('is all-ignored only for an open name hold with ignores and nothing waiting', () => {
    const both = [r('11', 'ignore'), r('12', 'ignore')]
    expect(allReportsIgnored(nameHold(), both)).toBe(true)
    expect(allReportsIgnored(nameHold(), [r('11'), r('12', 'ignore')])).toBe(false)
    expect(allReportsIgnored(nameHold({ state: 'closed' }), both)).toBe(false)
    expect(allReportsIgnored(nameHold({ detail: { reportCount: 0 } }), null)).toBe(false)
  })
})
