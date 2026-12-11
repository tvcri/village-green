import { describe, it, expect } from 'vitest'
import { DUES_LEVELS, householdKind, currentRate } from './duesLevels.js'

describe('householdKind', () => {
  it.each([[null, null], [undefined, null], [0, null], [1, 'individual'], [2, 'dual'], [3, 'dual']])(
    'size %s is %s', (size, kind) => { expect(householdKind(size)).toBe(kind) })
})

describe('currentRate', () => {
  it.each([
    ['Sustaining', 1, 40], ['Sustaining', 2, 60],
    ['Standard', 1, 40], ['Standard', 2, 60], ['Standard', 3, 60],
    ['Partially Sponsored', 1, 25], ['Partially Sponsored', 2, 40],
    ['Membership Assistance', 1, null], ['Membership Assistance', 2, null],
    ['Standard', null, null], ['Standard', 0, null], [null, 1, null],
  ])('%s for a household of %s is %s', (level, size, rate) => {
    expect(currentRate(level, size, '2027-03-01')).toBe(rate)
  })

  it('uses the first list before it starts', () => {
    expect(currentRate('Standard', 1, '2026-12-14')).toBe(40)
  })

  it("switches on a new list's start date", () => {
    const lists = [
      { from: '2027-01-01', rates: { Standard: { individual: 40, dual: 60 } } },
      { from: '2028-01-01', rates: { Standard: { individual: 45, dual: 65 } } },
    ]
    expect(currentRate('Standard', 1, '2027-12-31', lists)).toBe(40)
    expect(currentRate('Standard', 1, '2028-01-01', lists)).toBe(45)
  })
})

it('offers the levels in the order the application lists them', () => {
  expect(DUES_LEVELS).toEqual(['Sustaining', 'Standard', 'Partially Sponsored', 'Membership Assistance'])
})
