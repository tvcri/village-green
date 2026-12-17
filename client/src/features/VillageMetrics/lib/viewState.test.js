import { describe, it, expect } from 'vitest'
import { resolveView, viewQuery } from './viewState.js'

const both = { sr: true, friends: true }
const friendsOnly = { sr: false, friends: true }
const srOnly = { sr: true, friends: false }

describe('resolveView', () => {
  it('defaults to Service Requests → Categories', () => {
    expect(resolveView({}, both)).toEqual({ program: 'sr', tab: 'categories' })
  })

  it('lands old ?tab=people links on People', () => {
    expect(resolveView({ tab: 'people' }, both)).toEqual({ program: 'people', tab: '' })
  })

  it('lands old ?tab=<sr tab> links on that Service Requests tab', () => {
    expect(resolveView({ tab: 'services' }, both)).toEqual({ program: 'sr', tab: 'services' })
    expect(resolveView({ tab: 'outcomes' }, both)).toEqual({ program: 'sr', tab: 'outcomes' })
    expect(resolveView({ tab: 'categories' }, both)).toEqual({ program: 'sr', tab: 'categories' })
  })

  it('reads ?view= and its tab', () => {
    expect(resolveView({ view: 'friends', tab: 'activities' }, both)).toEqual({ program: 'friends', tab: 'activities' })
    expect(resolveView({ view: 'sr', tab: 'outcomes' }, both)).toEqual({ program: 'sr', tab: 'outcomes' })
    expect(resolveView({ view: 'people' }, both)).toEqual({ program: 'people', tab: '' })
  })

  it('falls back to the first available program when the asked one is absent', () => {
    expect(resolveView({ view: 'sr' }, friendsOnly)).toEqual({ program: 'friends', tab: 'contact-types' })
    expect(resolveView({}, friendsOnly)).toEqual({ program: 'friends', tab: 'contact-types' })
    expect(resolveView({ tab: 'services' }, friendsOnly)).toEqual({ program: 'friends', tab: 'contact-types' })
    expect(resolveView({ view: 'friends', tab: 'activities' }, srOnly)).toEqual({ program: 'sr', tab: 'categories' })
  })

  it('keeps People whatever is available', () => {
    expect(resolveView({ view: 'people' }, friendsOnly)).toEqual({ program: 'people', tab: '' })
    expect(resolveView({ tab: 'people' }, srOnly)).toEqual({ program: 'people', tab: '' })
  })

  it('falls back to the program default tab for an unknown or foreign tab', () => {
    expect(resolveView({ view: 'friends', tab: 'banana' }, both)).toEqual({ program: 'friends', tab: 'contact-types' })
    expect(resolveView({ view: 'friends', tab: 'services' }, both)).toEqual({ program: 'friends', tab: 'contact-types' })
    expect(resolveView({ view: 'banana', tab: 'banana' }, both)).toEqual({ program: 'sr', tab: 'categories' })
  })
})

describe('viewQuery', () => {
  it('encodes a program and tab', () => {
    expect(viewQuery('friends', 'activities')).toEqual({ view: 'friends', tab: 'activities' })
    expect(viewQuery('sr', 'services')).toEqual({ view: 'sr', tab: 'services' })
  })

  it('encodes People with no tab', () => {
    expect(viewQuery('people', '')).toEqual({ view: 'people', tab: undefined })
  })

  it('round-trips through resolveView', () => {
    for (const [p, t] of [['sr', 'outcomes'], ['friends', 'contact-types'], ['people', '']]) {
      expect(resolveView(viewQuery(p, t), both)).toEqual({ program: p, tab: t })
    }
  })
})
