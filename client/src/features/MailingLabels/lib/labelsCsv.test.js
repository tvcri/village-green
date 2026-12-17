import { describe, it, expect } from 'vitest'
import { toCsv } from '../../../shared/lib/csvUtils.js'
import { labelCsvColumns, labelCsvColumnsFor, labelRowsForCsv, formatJoinDate, formatDues } from './labelsCsv.js'

const label = {
  name: 'Barbara and Robert Miller',
  salutations: {
    firstName: 'Barbara and Robert',
    nickname: 'Barb and Bob',
    fullName: 'Barbara and Robert Miller',
  },
  street: '12 Elm St',
  unit: null,
  city: 'Warren',
  state: 'RI',
  zip: '02885',
  sortLastName: 'Miller',
}

describe('label CSV', () => {
  it('leads with the three salutations and keeps the zip leading zero', () => {
    const [header, row] = toCsv(labelRowsForCsv([label]), labelCsvColumns).split('\n')
    expect(header).toBe('Salutation,Salutation Nickname,Salutation Full Name,Name,Street,Unit,City,State,Zip')
    expect(row).toBe('Barbara and Robert,Barb and Bob,Barbara and Robert Miller,Barbara and Robert Miller,12 Elm St,,Warren,RI,02885')
  })

  it('does not export the internal sort key', () => {
    expect(labelCsvColumns.map(c => c.key)).not.toContain('sortLastName')
  })

  it('keeps the base columns when labels carry no renewal fields', () => {
    expect(labelCsvColumnsFor([label])).toBe(labelCsvColumns)
  })

  it('adds Village, Join Date and Monthly Dues after the salutations for a renewal run', () => {
    const renewing = { ...label, renewal: { villageName: 'Bristol-Warren', joinDate: '2020-05-01', monthlyDues: 40 } }
    const [header, row] = toCsv(labelRowsForCsv([renewing]), labelCsvColumnsFor([renewing])).split('\n')
    expect(header).toBe('Salutation,Salutation Nickname,Salutation Full Name,Village,Join Date,Monthly Dues,Name,Street,Unit,City,State,Zip')
    expect(row).toBe('Barbara and Robert,Barb and Bob,Barbara and Robert Miller,Bristol-Warren,"May 1, 2020",40,Barbara and Robert Miller,12 Elm St,,Warren,RI,02885')
  })

  it('leaves Monthly Dues out when the API sent none', () => {
    const renewing = { ...label, renewal: { villageName: 'Bristol-Warren', joinDate: '2020-05-01' } }
    expect(labelCsvColumnsFor([renewing]).map(c => c.header)).not.toContain('Monthly Dues')
  })

  it('formats civil join dates and bare dues amounts', () => {
    expect(formatJoinDate('2020-12-31')).toBe('December 31, 2020')
    expect(formatJoinDate(null)).toBe('')
    expect(formatDues(8.33)).toBe('8.33')
    expect(formatDues(12.5)).toBe('12.50')
    expect(formatDues(null)).toBe('')
  })
})
