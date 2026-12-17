import { describe, it, expect } from 'vitest'
import {
  SUMMARY_SERIES, CONTACT_TYPE_SERIES, ACTIVITY_SERIES,
  summaryRows, contactTypeRows, activityRows, hubRow, overlapNote,
} from './friendsByVillage.js'
import { friendsFixture } from './friendsFixture.test-helper.js'

const FRIENDS = friendsFixture()
const CT = ['In-Person', 'Phone', 'Virtual']
const ACT = ['companionship', 'activity', 'assistance', 'outdoors', 'outing', 'dining', 'wellness', 'pet', 'other']

describe('series', () => {
  it('Summary has four columns and formats time', () => {
    expect(SUMMARY_SERIES.map(s => s.label)).toEqual(['Reports', 'Time spent', 'Volunteers reporting', 'Members contacted'])
    expect(SUMMARY_SERIES[1].format(2490)).toBe('41 h 30 m')
    expect(SUMMARY_SERIES[1].csvLabel).toBe('Time spent (minutes)')
  })
  it('contact types and activities carry colours in fixed order', () => {
    expect(CONTACT_TYPE_SERIES.map(s => s.key)).toEqual(CT)
    expect(ACTIVITY_SERIES.map(s => s.key)).toEqual(ACT)
    expect(ACTIVITY_SERIES[0].label).toBe('Companionship')
    for (const s of [...CONTACT_TYPE_SERIES, ...ACTIVITY_SERIES]) expect(s.colorLight).toMatch(/^#/)
  })
})

describe('summaryRows', () => {
  it('one row per village with its own figures', () => {
    expect(summaryRows(FRIENDS)).toEqual([
      { villageId: '1', villageName: 'Quahog', reports: 2, timeSpentMinutes: 120, volunteersActive: 1, membersContacted: 1, total: 2 },
      { villageId: '2', villageName: 'Innsmouth', reports: 3, timeSpentMinutes: 140, volunteersActive: 1, membersContacted: 1, total: 3 },
    ])
  })
})

describe('contactTypeRows', () => {
  it('reads byContactType for All, with a row total', () => {
    const [q] = contactTypeRows(FRIENDS, 'all', 'reports')
    expect(q).toMatchObject({ 'In-Person': 1, Phone: 1, Virtual: 0, total: 2 })
  })
  it('reads cells for one activity, in time', () => {
    const [, i] = contactTypeRows(FRIENDS, 'companionship', 'time')
    expect(i).toMatchObject({ 'In-Person': 90, Phone: 30, Virtual: 0, total: 120 })
  })
})

describe('activityRows', () => {
  it('the total is the village\'s reports, not the sum of activities', () => {
    const [q] = activityRows(FRIENDS, 'all', 'reports')
    expect(q).toMatchObject({ companionship: 2, outing: 1, total: 2 })
  })
  it('for one contact type, the total is that contact type\'s reports', () => {
    const [, i] = activityRows(FRIENDS, 'Phone', 'reports')
    expect(i).toMatchObject({ companionship: 1, wellness: 1, outing: 0, total: 2 })
  })
})

describe('hubRow', () => {
  it('uses the Hub figures, never the village sum', () => {
    expect(hubRow(FRIENDS, 'summary')).toMatchObject({ reports: 3, timeSpentMinutes: 140, volunteersActive: 2, total: 3 })
    expect(hubRow(FRIENDS, 'contact-types', { activity: 'all', measure: 'reports' }))
      .toMatchObject({ 'In-Person': 1, Phone: 2, Virtual: 0, total: 3 })
    expect(hubRow(FRIENDS, 'activities', { contactType: 'Phone', measure: 'time' }))
      .toMatchObject({ companionship: 30, wellness: 20, total: 50 })
  })
})

describe('overlapNote', () => {
  it('says the rows add up to more when they do', () => {
    const rows = summaryRows(FRIENDS)
    expect(overlapNote(rows, hubRow(FRIENDS, 'summary'), 'reports'))
      .toBe('Some reports involve more than one village and count in each, so the rows add up to 5 reports, not 3.')
  })
  it('speaks in time for the time measure', () => {
    const rows = contactTypeRows(FRIENDS, 'all', 'time')
    expect(overlapNote(rows, hubRow(FRIENDS, 'contact-types', { activity: 'all', measure: 'time' }), 'time'))
      .toBe('Some reports involve more than one village and count in each, so the rows add up to 4 h 20 m, not 2 h 20 m.')
  })
  it('is empty when the rows add up to the Hub figure', () => {
    const rows = contactTypeRows(FRIENDS, 'wellness', 'reports')
    expect(overlapNote(rows, hubRow(FRIENDS, 'contact-types', { activity: 'wellness', measure: 'reports' }), 'reports')).toBe('')
  })
  it('formats large counts with separators', () => {
    expect(overlapNote([{ total: 1519 }], { total: 1445 }, 'reports')).toMatch(/1,519 reports, not 1,445\.$/)
  })
})
