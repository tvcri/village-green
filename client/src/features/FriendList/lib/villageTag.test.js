import { describe, it, expect } from 'vitest'
import { memberVillageTag, volunteerVillageTag, requestMemberVillageTag, requestVolunteerVillageTag } from './villageTag.js'

const warwick = { personId: '9', fullName: 'Smith, Jane', villageId: '7', villageName: 'Warwick' }
const edgewood = { personId: '4', fullName: 'Jones, Ann', villageId: '3', villageName: 'Edgewood' }
const warwickMember = { personId: '8', fullName: 'Lee, Pat', villageId: '7', villageName: 'Warwick' }
const noVillage = { personId: '5', fullName: 'Hub, Vol', villageId: null, villageName: null }
const unresolved = { rawName: 'J Smith' }

describe('village list: tag names from outside this village', () => {
  it('tags a member from another village', () =>
    expect(memberVillageTag(warwick, '3')).toBe('Warwick'))
  it('does not tag a member from this village', () =>
    expect(memberVillageTag(warwick, '7')).toBeNull())
  it('tags a volunteer from another village', () =>
    expect(volunteerVillageTag(warwick, edgewood, '3')).toBe('Warwick'))
  it('does not tag this village\'s volunteer, even with a member from elsewhere', () =>
    expect(volunteerVillageTag(warwick, edgewood, '7')).toBeNull())
  it('never tags a person with no village', () => {
    expect(memberVillageTag(noVillage, '3')).toBeNull()
    expect(volunteerVillageTag(noVillage, edgewood, '3')).toBeNull()
  })
  it('never tags an unresolved name', () => {
    expect(memberVillageTag(unresolved, '3')).toBeNull()
    expect(volunteerVillageTag(unresolved, edgewood, '3')).toBeNull()
  })
})

describe('Hub list: the Village column shows the member\'s village', () => {
  it('never tags members', () =>
    expect(memberVillageTag(warwick, null)).toBeNull())
  it('tags a volunteer whose village differs from the member\'s', () =>
    expect(volunteerVillageTag(warwick, edgewood, null)).toBe('Warwick'))
  it('does not tag a volunteer from the member\'s village', () =>
    expect(volunteerVillageTag(warwick, warwickMember, null)).toBeNull())
  it('tags the volunteer when the member has no village to compare', () => {
    expect(volunteerVillageTag(warwick, noVillage, null)).toBe('Warwick')
    expect(volunteerVillageTag(warwick, unresolved, null)).toBe('Warwick')
  })
  it('never tags a volunteer with no village or an unresolved one', () => {
    expect(volunteerVillageTag(noVillage, edgewood, null)).toBeNull()
    expect(volunteerVillageTag(unresolved, edgewood, null)).toBeNull()
  })
})

describe('service request rows', () => {
  const row = { villageId: '7', villageName: 'Warwick', volunteerVillageId: '3', volunteerVillageName: 'Edgewood' }
  it('tags whoever is from outside the context village', () => {
    expect(requestMemberVillageTag(row, '3')).toBe('Warwick')
    expect(requestVolunteerVillageTag(row, '3')).toBeNull()
    expect(requestMemberVillageTag(row, '7')).toBeNull()
    expect(requestVolunteerVillageTag(row, '7')).toBe('Edgewood')
  })
  it('tags nobody without a context village, a volunteer or a volunteer\'s village', () => {
    expect(requestMemberVillageTag(row, null)).toBeNull()
    expect(requestVolunteerVillageTag(row, null)).toBeNull()
    expect(requestVolunteerVillageTag({ ...row, volunteerVillageId: null, volunteerVillageName: null }, '7')).toBeNull()
  })
})
