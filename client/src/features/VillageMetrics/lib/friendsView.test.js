import { describe, it, expect } from 'vitest'
import { formatMinutes, friendsStrip, contactTypeChart, activityChart } from './friendsView.js'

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
    expect(s.map(x => x.label)).toEqual(['Reports', 'Time spent', 'Volunteers active', 'Members contacted'])
    expect(s.map(x => x.value)).toEqual(['2', '2 h', '1', '1'])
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
