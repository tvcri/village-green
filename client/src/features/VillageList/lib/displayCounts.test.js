import { describe, it, expect } from 'vitest'
import { toDisplayCounts, aggregateVillageCounts } from './displayCounts.js'

describe('toDisplayCounts', () => {
  it('folds `both` into each role', () => {
    expect(toDisplayCounts({ member: 10, volunteer: 4, both: 3 }))
      .toEqual({ members: 13, volunteers: 7, total: 17 })
  })

  it('counts a dual-role person once in the total, twice across the roles', () => {
    // Customer-requested, not an overcount: a dual-role person is a member
    // AND a volunteer, and counting them under both is the answer the
    // customer wants to each question. Subtracting `both` out of a role to
    // make the figures reconcile would make their membership figure wrong.
    const { members, volunteers, total } = toDisplayCounts({ member: 0, volunteer: 0, both: 5 })
    expect({ members, volunteers, total }).toEqual({ members: 5, volunteers: 5, total: 5 })
    expect(members + volunteers).toBeGreaterThan(total)
  })

  it('adds up exactly when nobody holds both roles', () => {
    const { members, volunteers, total } = toDisplayCounts({ member: 6, volunteer: 2, both: 0 })
    expect(members + volunteers).toBe(total)
  })

  it('treats missing counts as zero', () => {
    expect(toDisplayCounts({ member: 2 })).toEqual({ members: 2, volunteers: 0, total: 2 })
  })

  it('survives null and undefined rather than throwing', () => {
    // personCounts is a projection — absent unless requested, so the card
    // must render zeros instead of crashing.
    expect(toDisplayCounts(null)).toEqual({ members: 0, volunteers: 0, total: 0 })
    expect(toDisplayCounts(undefined)).toEqual({ members: 0, volunteers: 0, total: 0 })
  })
})

describe('aggregateVillageCounts', () => {
  const village = (member, volunteer, both, open, confirmed) => ({
    personCounts: { member, volunteer, both },
    srStatusCounts: { open, confirmed },
  })

  it('sums people and request counts across villages', () => {
    expect(aggregateVillageCounts([village(1, 2, 3, 4, 5), village(10, 20, 30, 40, 50)]))
      .toEqual({ member: 11, volunteer: 22, both: 33, open: 44, confirmed: 55 })
  })

  it('returns null for a single village', () => {
    // One village is already its own total, so the Meta card would duplicate it.
    expect(aggregateVillageCounts([village(1, 2, 3, 4, 5)])).toBeNull()
  })

  it('returns null for an empty list or a non-array', () => {
    expect(aggregateVillageCounts([])).toBeNull()
    expect(aggregateVillageCounts(null)).toBeNull()
    expect(aggregateVillageCounts(undefined)).toBeNull()
  })

  it('treats villages missing either projection as zeros', () => {
    expect(aggregateVillageCounts([{}, village(1, 1, 1, 1, 1)]))
      .toEqual({ member: 1, volunteer: 1, both: 1, open: 1, confirmed: 1 })
  })

  it('feeds toDisplayCounts to give the Meta card the same both-inclusive rule', () => {
    const agg = aggregateVillageCounts([village(4, 1, 2, 0, 0), village(3, 2, 1, 0, 0)])
    expect(toDisplayCounts(agg)).toEqual({ members: 10, volunteers: 6, total: 13 })
  })
})
