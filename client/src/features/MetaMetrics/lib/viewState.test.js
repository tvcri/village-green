import { describe, it, expect } from 'vitest'
import { PROGRAM_TABS, availablePrograms, resolveView } from './viewState.js'

const BOTH = { sr: true, friends: true }

describe('resolveView', () => {
  it('defaults to Service Requests, Outcomes', () => {
    expect(resolveView({}, BOTH)).toEqual({ program: 'sr', tab: 'outcomes' })
  })
  it('reads ?program and ?tab', () => {
    expect(resolveView({ program: 'friends', tab: 'activities' }, BOTH)).toEqual({ program: 'friends', tab: 'activities' })
    expect(resolveView({ program: 'friends' }, BOTH)).toEqual({ program: 'friends', tab: 'summary' })
  })
  it('lands old links on the same view', () => {
    expect(resolveView({ tab: 'people' }, BOTH)).toEqual({ program: 'people', tab: '' })
    expect(resolveView({ tab: 'categories' }, BOTH)).toEqual({ program: 'sr', tab: 'categories' })
    expect(resolveView({ tab: 'detail' }, BOTH)).toEqual({ program: 'sr', tab: 'detail' })
  })
  it('falls back from unknown or unavailable values', () => {
    expect(resolveView({ program: 'banana' }, BOTH)).toEqual({ program: 'sr', tab: 'outcomes' })
    expect(resolveView({ program: 'sr', tab: 'activities' }, BOTH)).toEqual({ program: 'sr', tab: 'outcomes' })
    expect(resolveView({ program: 'sr' }, { sr: false, friends: true })).toEqual({ program: 'friends', tab: 'summary' })
  })
  it('People is always offered', () => {
    expect(availablePrograms({ sr: false, friends: false })).toEqual(['people'])
    expect(PROGRAM_TABS.friends).toEqual(['summary', 'contact-types', 'activities'])
  })
})
