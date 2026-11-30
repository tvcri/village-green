import { describe, it, expect } from 'vitest'
import { personExportColumns, personExportValues, formatLanguages, PERSON_EXPORT_COLUMNS } from './personExport.js'

const keys = cols => cols.map(c => c.key)

describe('personExportColumns', () => {
  it('a full-date viewer keeps every column but Birth Month', () => {
    const kept = keys(personExportColumns({ birthDate: true, birthMonth: true, demographics: true }))
    expect(kept).toEqual(keys(PERSON_EXPORT_COLUMNS).filter(k => k !== 'birthMonth'))
  })

  it('drops birth date, birth month and the four demographic columns, nothing else, without the gates', () => {
    const kept = keys(personExportColumns({ birthDate: false, demographics: false }))
    for (const k of ['birthDate', 'birthMonth', 'gender', 'ethnicity', 'races', 'isVeteran']) expect(kept).not.toContain(k)
    expect(kept).toHaveLength(PERSON_EXPORT_COLUMNS.length - 6)
  })

  it('Birth Month stands in for Birth Date for a month-only viewer', () => {
    const kept = keys(personExportColumns({ birthDate: false, birthMonth: true, demographics: false }))
    expect(kept).toContain('birthMonth')
    expect(kept).not.toContain('birthDate')
    expect(kept.indexOf('birthMonth')).toBe(kept.indexOf('town') + 1)
  })

  it('gates independently', () => {
    const kept = keys(personExportColumns({ birthDate: true, demographics: false }))
    expect(kept).toContain('birthDate')
    expect(kept).not.toContain('gender')
  })
})

describe('personExportValues', () => {
  const person = {
    firstName: 'Robert', middleInitial: 'A', lastName: 'Currie', suffix: 'Jr.',
    preferredContactMethod: { contactMethodId: '2', name: 'Cell' },
    languages: [{ name: 'Spanish', isPreferred: true }, { name: 'English', isPreferred: false }],
    gender: { name: 'Male' }, ethnicity: { name: 'Not Hispanic or Latino' },
    races: [{ name: 'Asian' }, { name: 'White' }], isVeteran: false,
    circles: [{ name: 'OakHill' }],
    disabilities: [{ name: 'Hearing', note: 'Slight' }, { name: 'Vision', note: null }],
  }

  it('writes the birth month as its name, blank when unknown', () => {
    expect(personExportValues({ ...person, birthMonth: 3 }).birthMonth).toBe('March')
    expect(personExportValues({ ...person, birthMonth: null }).birthMonth).toBe('')
    expect(personExportValues(person).birthMonth).toBe('')
  })

  it('flattens lookups and lists to text', () => {
    const v = personExportValues(person)
    expect(v.preferredContact).toBe('Cell')
    expect(v.languages).toBe('Spanish (preferred), English')
    expect(v.gender).toBe('Male')
    expect(v.races).toBe('Asian, White')
    expect(v.circles).toBe('OakHill')
    expect(v.disabilities).toBe('Hearing (Slight); Vision')
  })

  it('writes Veteran as Yes / No, and blank when unknown', () => {
    expect(personExportValues({ isVeteran: true }).isVeteran).toBe('Yes')
    expect(personExportValues({ isVeteran: false }).isVeteran).toBe('No')
    expect(personExportValues({ isVeteran: null }).isVeteran).toBe('')
    expect(personExportValues({}).isVeteran).toBe('')
  })

  it('leaves absent (permission-omitted) fields blank rather than throwing', () => {
    const v = personExportValues({ firstName: 'Ann' })
    expect(v.gender).toBe('')
    expect(v.races).toBe('')
    expect(v.languages).toBe('')
    expect(v.preferredContact).toBe('')
  })

  it('formatLanguages matches the detail card', () => {
    expect(formatLanguages([{ name: 'English', isPreferred: true }])).toBe('English (preferred)')
    expect(formatLanguages(undefined)).toBe('')
  })
})

describe('Deceased column', () => {
  it('sits immediately before Deceased Date and reads Yes/No', () => {
    const k = keys(PERSON_EXPORT_COLUMNS)
    expect(k.indexOf('deceased')).toBe(k.indexOf('deceasedDate') - 1)
    expect(PERSON_EXPORT_COLUMNS.find(c => c.key === 'deceased').header).toBe('Deceased')
    expect(personExportValues({ deceased: true }).deceased).toBe('Yes')
    expect(personExportValues({ deceased: false }).deceased).toBe('No')
  })
})
