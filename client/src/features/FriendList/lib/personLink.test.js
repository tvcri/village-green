import { describe, it, expect } from 'vitest'
import { personLink } from './personLink.js'

const quahogMember = { personId: '10', fullName: 'Griffin, Peter', villageId: '1', villageName: 'Quahog' }
const innsmouthVol = { personId: '20', fullName: 'Marsh, Obed', villageId: '2', villageName: 'Innsmouth' }
const hubVol = { personId: '30', fullName: 'Hub, Vol', villageId: null, villageName: null }
const unresolved = { rawName: 'J Doe' }

// A user holding member:read and volunteer:read on Quahog only.
const quahogUser = {
  hasPermission: (perm, villageId) => String(villageId) === '1' && ['member:read', 'volunteer:read'].includes(perm),
  hasFederationAccess: false
}
const hubUser = { hasPermission: () => true, hasFederationAccess: true }

describe('personLink — village list', () => {
  it('links a member to their member page in their own village', () =>
    expect(personLink(quahogMember, 'member', '1', quahogUser))
      .toEqual({ name: 'member-detail', params: { villageId: '1', personId: '10' } }))

  it('links a volunteer to their volunteer page', () =>
    expect(personLink({ ...quahogMember, personId: '11' }, 'volunteer', '1', quahogUser))
      .toEqual({ name: 'volunteer-detail', params: { villageId: '1', personId: '11' } }))

  it('does not link someone from a village the user cannot read', () =>
    expect(personLink(innsmouthVol, 'volunteer', '1', quahogUser)).toBeNull())

  it('links someone from another village when the user may read it', () =>
    expect(personLink(innsmouthVol, 'volunteer', '1', hubUser))
      .toEqual({ name: 'volunteer-detail', params: { villageId: '2', personId: '20' } }))

  it('checks the permission for the role on the report', () => {
    const memberOnly = { hasPermission: (perm) => perm === 'member:read', hasFederationAccess: false }
    expect(personLink(quahogMember, 'volunteer', '1', memberOnly)).toBeNull()
  })

  it('links a person with no village to the Hub page, for Hub users only', () => {
    expect(personLink(hubVol, 'volunteer', '1', hubUser)).toEqual({ name: 'meta-person-detail', params: { personId: '30' } })
    expect(personLink(hubVol, 'volunteer', '1', quahogUser)).toBeNull()
  })
})

describe('personLink — Hub list', () => {
  it('links everyone matched to the Hub person page', () =>
    expect(personLink(innsmouthVol, 'volunteer', null, hubUser)).toEqual({ name: 'meta-person-detail', params: { personId: '20' } }))
})

describe('personLink — unmatched names', () => {
  it('never links a name that matched no person', () => {
    expect(personLink(unresolved, 'member', '1', hubUser)).toBeNull()
    expect(personLink(unresolved, 'member', null, hubUser)).toBeNull()
  })
})
