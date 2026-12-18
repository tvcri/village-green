import { describe, it, expect } from 'vitest'
import { srStatusCounts, friendTotals } from './historySummary.js'

describe('srStatusCounts', () => {
  it('counts each stored status in lifecycle order, dropping zeros', () => {
    const rows = ['Completed', 'Member cancelled', 'Completed', 'Open', 'Hub cancelled', 'Unmatched']
      .map(status => ({ status }))
    expect(srStatusCounts(rows)).toEqual([
      { status: 'Open', count: 1 },
      { status: 'Completed', count: 2 },
      { status: 'Unmatched', count: 1 },
      { status: 'Member cancelled', count: 1 },
      { status: 'Hub cancelled', count: 1 }
    ])
  })
  it('keeps the three cancels apart', () => {
    const rows = ['Member cancelled', 'Volunteer cancelled', 'Hub cancelled'].map(status => ({ status }))
    expect(srStatusCounts(rows).map(c => c.status)).toEqual(['Member cancelled', 'Volunteer cancelled', 'Hub cancelled'])
  })
  it('still counts an unknown status, last', () => {
    expect(srStatusCounts([{ status: 'Mystery' }, { status: 'Completed' }]))
      .toEqual([{ status: 'Completed', count: 1 }, { status: 'Mystery', count: 1 }])
  })
  it('is empty for no rows', () => {
    expect(srStatusCounts([])).toEqual([])
    expect(srStatusCounts(null)).toEqual([])
  })
})

describe('friendTotals', () => {
  it('counts a report once even when it has a row per member', () => {
    const rows = [
      { submissionId: '1', timeSpentMinutes: 60 },
      { submissionId: '1', timeSpentMinutes: 60 },
      { submissionId: '2', timeSpentMinutes: 30 }
    ]
    expect(friendTotals(rows)).toEqual({ reports: 2, minutes: 90 })
  })
  it('treats a missing time as zero', () => {
    expect(friendTotals([{ submissionId: '1', timeSpentMinutes: null }])).toEqual({ reports: 1, minutes: 0 })
  })
})
