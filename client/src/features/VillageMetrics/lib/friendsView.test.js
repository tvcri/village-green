import { describe, it, expect } from 'vitest'
import { formatMinutes, friendsStrip, contactTypeChart, activityChart, mergePeople, sortPeople } from './friendsView.js'

const totals0 = { reports: 0, timeSpentMinutes: 0, volunteersActive: 0, membersContacted: 0 }
const quahog = {
  totals: { reports: 2, timeSpentMinutes: 120, volunteersActive: 1, membersContacted: 1 },
  byContactType: [
    { contactType: 'In-Person', reports: 1, timeSpentMinutes: 90 },
    { contactType: 'Phone', reports: 1, timeSpentMinutes: 30 },
    { contactType: 'Virtual', reports: 0, timeSpentMinutes: 0 },
  ],
  byActivity: [],
  cells: [
    { contactType: 'In-Person', activityType: 'companionship', reports: 1, timeSpentMinutes: 90 },
    { contactType: 'In-Person', activityType: 'outing', reports: 1, timeSpentMinutes: 90 },
    { contactType: 'Phone', activityType: 'companionship', reports: 1, timeSpentMinutes: 30 },
  ],
}
const codes = ['companionship', 'activity', 'assistance', 'outdoors', 'outing', 'dining', 'wellness', 'pet', 'other']
const amounts = { companionship: [2, 120], outing: [1, 90], wellness: [1, 20] }
const innsmouth = {
  totals: { reports: 3, timeSpentMinutes: 140, volunteersActive: 1, membersContacted: 1 },
  byContactType: [
    { contactType: 'In-Person', reports: 1, timeSpentMinutes: 90 },
    { contactType: 'Phone', reports: 2, timeSpentMinutes: 50 },
    { contactType: 'Virtual', reports: 0, timeSpentMinutes: 0 },
  ],
  byActivity: codes.map(c => ({ activityType: c, reports: (amounts[c] || [0, 0])[0], timeSpentMinutes: (amounts[c] || [0, 0])[1] })),
  cells: [
    { contactType: 'In-Person', activityType: 'companionship', reports: 1, timeSpentMinutes: 90 },
    { contactType: 'In-Person', activityType: 'outing', reports: 1, timeSpentMinutes: 90 },
    { contactType: 'Phone', activityType: 'companionship', reports: 1, timeSpentMinutes: 30 },
    { contactType: 'Phone', activityType: 'wellness', reports: 1, timeSpentMinutes: 20 },
  ],
}

describe('formatMinutes', () => {
  it('reads h and m, dropping zero parts', () => {
    expect(formatMinutes(0)).toBe('0 m')
    expect(formatMinutes(45)).toBe('45 m')
    expect(formatMinutes(60)).toBe('1 h')
    expect(formatMinutes(2490)).toBe('41 h 30 m')
    expect(formatMinutes(75000)).toBe('1,250 h')
  })
})

describe('friendsStrip', () => {
  it('lists the four figures in order, time formatted', () => {
    const s = friendsStrip(quahog)
    expect(s.map(x => x.label)).toEqual(['Reports', 'Time spent', 'Volunteers reporting', 'Members contacted'])
    expect(s.map(x => x.value)).toEqual(['2', '2 h', '1', '1'])
  })
  it('groups thousands in every count', () => {
    const big = { totals: { reports: 1446, timeSpentMinutes: 81196, volunteersActive: 1020, membersContacted: 1550 } }
    expect(friendsStrip(big).map(x => x.value)).toEqual(['1,446', '1,353 h 16 m', '1,020', '1,550'])
  })
  it('handles an all-zero block', () => {
    expect(friendsStrip({ totals: totals0 }).map(x => x.value)).toEqual(['0', '0 m', '0', '0'])
  })
})

describe('contactTypeChart', () => {
  it('all activities reads byContactType; pct is share of the row total', () => {
    const { rows, slices } = contactTypeChart(quahog, 'all', 'reports')
    expect(rows.map(r => [r.label, r.value, r.pct])).toEqual([['In-Person', 1, 0.5], ['Phone', 1, 0.5], ['Virtual', 0, 0]])
    expect(slices.map(s => s.label)).toEqual(['In-Person', 'Phone'])
  })
  it('one activity reads cells, time displayed formatted', () => {
    const { rows } = contactTypeChart(quahog, 'outing', 'time')
    expect(rows.map(r => [r.label, r.value, r.pct, r.display])).toEqual([
      ['In-Person', 90, 1, '1 h 30 m'], ['Phone', 0, 0, '0 m'], ['Virtual', 0, 0, '0 m'],
    ])
  })
  it('keeps one color per contact type', () => {
    const a = contactTypeChart(quahog, 'all', 'reports').rows.map(r => r.color)
    const b = contactTypeChart(quahog, 'outing', 'time').rows.map(r => r.color)
    expect(a).toEqual(b)
  })
})

describe('activityChart', () => {
  it('all contact types: total from totals, pct overlaps past 1', () => {
    const c = activityChart(innsmouth, 'all', 'time')
    expect(c.total).toBe(140)
    expect(c.rows[0]).toMatchObject({ label: 'Companionship', value: 120, pct: 120 / 140, display: '2 h' })
    expect(c.rows.reduce((s, r) => s + r.pct, 0)).toBeGreaterThan(1)
    expect(c.slices.map(s => s.label)).toEqual(['Companionship', 'Outing', 'Wellness'])
  })
  it('one contact type: total is that type, values from cells', () => {
    const c = activityChart(innsmouth, 'Phone', 'reports')
    expect(c.total).toBe(2)
    const by = Object.fromEntries(c.rows.map(r => [r.label, r.value]))
    expect(by.Companionship).toBe(1)
    expect(by.Wellness).toBe(1)
    expect(by.Outing).toBe(0)
    expect(c.rows).toHaveLength(9)
  })
})

describe('mergePeople', () => {
  const kingsport = { personId: '7', fullName: 'Kingsport, Kay', villageId: '3', villageName: 'Kingsport' }
  const local = { personId: '8', fullName: 'Local, Lou', villageId: '1', villageName: 'Testville' }

  it('joins a member in both programs into one row with both numbers', () => {
    const rows = mergePeople('member',
      [{ personId: '1', fullName: 'Arden, Ann', count: 5, completedRoundTrips: 2 }],
      [{ personId: '1', fullName: 'Arden, Ann', contacts: 3, timeSpentMinutes: 90, volunteers: [kingsport, local] }])
    expect(rows).toEqual([{
      personId: '1',
      fullName: 'Arden, Ann',
      completed: 5,
      friendsCount: 3,
      timeSpentMinutes: 90,
    }])
  })

  it('gives a service-request-only person null Friendly Calls & Visits cells', () => {
    const [row] = mergePeople('member', [{ personId: '1', fullName: 'Arden, Ann', count: 4, completedRoundTrips: 0 }], [])
    expect(row).toMatchObject({ completed: 4, friendsCount: null, timeSpentMinutes: null })
  })

  it('gives a Friendly Calls & Visits-only person a null Completed cell', () => {
    const [row] = mergePeople('volunteer', [],
      [{ personId: '2', fullName: 'Birch, Bo', reports: 6, timeSpentMinutes: 45, members: [local] }])
    expect(row).toMatchObject({ completed: null, friendsCount: 6, timeSpentMinutes: 45 })
  })

  it('reads reports for volunteers, contacts for members', () => {
    const friends = [{ personId: '2', fullName: 'Birch, Bo', contacts: 9, reports: 6, timeSpentMinutes: 45, members: [local], volunteers: [kingsport] }]
    expect(mergePeople('volunteer', null, friends)[0]).toMatchObject({ friendsCount: 6 })
    expect(mergePeople('member', null, friends)[0]).toMatchObject({ friendsCount: 9 })
  })

  it('accepts an absent program as null', () => {
    expect(mergePeople('member', null, null)).toEqual([])
    const [row] = mergePeople('member', [{ personId: '1', fullName: 'Arden, Ann', count: 2, completedRoundTrips: 0 }], null)
    expect(row.friendsCount).toBeNull()
  })

  it('sorts by fullName across both programs', () => {
    const rows = mergePeople('member',
      [{ personId: '3', fullName: 'Cole, Cy', count: 1, completedRoundTrips: 0 }, { personId: '1', fullName: 'Arden, Ann', count: 1, completedRoundTrips: 0 }],
      [{ personId: '2', fullName: 'Birch, Bo', contacts: 1, timeSpentMinutes: 5, volunteers: [] }])
    expect(rows.map(r => r.fullName)).toEqual(['Arden, Ann', 'Birch, Bo', 'Cole, Cy'])
  })
})

describe('sortPeople', () => {
  // Name order, as mergePeople hands it over. Birch and Dale tie on time.
  const ROWS = [
    { personId: '1', fullName: 'Arden, Ann', completed: 5, timeSpentMinutes: 90 },
    { personId: '2', fullName: 'Birch, Bo', completed: null, timeSpentMinutes: 30 },
    { personId: '3', fullName: 'Cole, Cy', completed: 12, timeSpentMinutes: null },
    { personId: '4', fullName: 'Dale, Di', completed: 3, timeSpentMinutes: 30 },
    { personId: '5', fullName: 'Eads, Ed', completed: null, timeSpentMinutes: 0 },
  ]
  const names = rows => rows.map(r => r.fullName)

  it('sorts a number field ascending with null rows last', () => {
    expect(sortPeople(ROWS, 'completed', 1).map(r => r.completed)).toEqual([3, 5, 12, null, null])
  })

  it('sorts a number field descending with null rows still last', () => {
    expect(sortPeople(ROWS, 'completed', -1).map(r => r.completed)).toEqual([12, 5, 3, null, null])
  })

  it('keeps ties, null rows included, in the incoming name order', () => {
    expect(names(sortPeople(ROWS, 'timeSpentMinutes', 1))).toEqual(['Eads, Ed', 'Birch, Bo', 'Dale, Di', 'Arden, Ann', 'Cole, Cy'])
    expect(names(sortPeople(ROWS, 'timeSpentMinutes', -1))).toEqual(['Arden, Ann', 'Birch, Bo', 'Dale, Di', 'Eads, Ed', 'Cole, Cy'])
    expect(names(sortPeople(ROWS, 'completed', -1)).slice(3)).toEqual(['Birch, Bo', 'Eads, Ed'])
  })

  it('sorts names either way', () => {
    const shuffled = [ROWS[2], ROWS[0], ROWS[4], ROWS[1], ROWS[3]]
    expect(names(sortPeople(shuffled, 'fullName', 1))).toEqual(names(ROWS))
    expect(names(sortPeople(shuffled, 'fullName', -1))).toEqual(names(ROWS).reverse())
  })

  it('returns the rows as given when there is no sort field', () => {
    const shuffled = [ROWS[2], ROWS[0], ROWS[4]]
    const out = sortPeople(shuffled, null, null)
    expect(out).toEqual(shuffled)
    expect(out).not.toBe(shuffled)
  })

  it('never mutates its input', () => {
    const input = [...ROWS]
    const out = sortPeople(input, 'completed', -1)
    expect(input).toEqual(ROWS)
    expect(out).not.toBe(input)
  })
})
