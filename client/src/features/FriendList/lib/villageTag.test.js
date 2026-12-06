import { describe, it, expect } from 'vitest'
import { villageTagFor } from './villageTag.js'

const warwick = { personId: '9', fullName: 'Smith, Jane', villageId: '7', villageName: 'Warwick' }

describe('villageTagFor', () => {
  it('tags a person from another village', () => expect(villageTagFor(warwick, '3')).toBe('Warwick'))
  it('does not tag a person from this village', () => expect(villageTagFor(warwick, '7')).toBeNull())
  it('tags everyone with a village in the Hub list', () => expect(villageTagFor(warwick, null)).toBe('Warwick'))
  it('never tags a person with no village', () =>
    expect(villageTagFor({ ...warwick, villageId: null, villageName: null }, '3')).toBeNull())
  it('never tags an unresolved name', () => expect(villageTagFor({ rawName: 'J Smith' }, '3')).toBeNull())
})
