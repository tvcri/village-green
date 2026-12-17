import { describe, it, expect } from 'vitest'
import { ref } from 'vue'
import { useFriendFilters, personName } from './useFriendFilters.js'

const jane = { personId: '1', fullName: 'Smith, Jane' }
const ann = { personId: '2', fullName: 'Jones, Ann' }
const bob = { personId: '3', fullName: 'Brown, Bob' }
const raw = { rawName: 'J Doe' }

const rows = ref([
  { friendId: 'a', member: jane, volunteer: bob, contactType: 'Phone', activityTypes: ['companionship'] },
  { friendId: 'b', member: ann, volunteer: bob, contactType: 'In-Person', activityTypes: ['outing', 'dining'] },
  { friendId: 'c', member: raw, volunteer: raw, contactType: 'Virtual', activityTypes: [] }
])
const ids = (f) => f.filteredRows.value.map(r => r.friendId)

describe('personName', () => {
  it('uses fullName for a matched person and the raw name otherwise', () => {
    expect(personName(jane)).toBe('Smith, Jane')
    expect(personName(raw)).toBe('J Doe')
    expect(personName(null)).toBe('—')
  })
})

describe('useFriendFilters', () => {
  it('shows every row with no filter', () => {
    expect(ids(useFriendFilters(rows))).toEqual(['a', 'b', 'c'])
  })

  it('offers sorted unique names, unmatched names included', () => {
    const f = useFriendFilters(rows)
    expect(f.memberNames.value).toEqual(['J Doe', 'Jones, Ann', 'Smith, Jane'])
    expect(f.volunteerNames.value).toEqual(['Brown, Bob', 'J Doe'])
  })

  it('filters by member and volunteer', () => {
    const f = useFriendFilters(rows)
    f.selectedMember.value = 'Jones, Ann'
    expect(ids(f)).toEqual(['b'])
    f.selectedMember.value = ''
    f.selectedVolunteer.value = 'J Doe'
    expect(ids(f)).toEqual(['c'])
  })

  it('shows rows matching any chosen contact type', () => {
    const f = useFriendFilters(rows)
    f.selectedContactTypes.value = ['Phone', 'Virtual']
    expect(ids(f)).toEqual(['a', 'c'])
  })

  it('shows rows with any chosen activity', () => {
    const f = useFriendFilters(rows)
    f.selectedActivities.value = ['companionship', 'dining']
    expect(ids(f)).toEqual(['a', 'b'])
  })

  it('counts each multi-select once and clears them all', () => {
    const f = useFriendFilters(rows)
    f.selectedMember.value = 'Jones, Ann'
    f.selectedContactTypes.value = ['Phone', 'In-Person']
    f.selectedActivities.value = ['dining']
    expect(f.activeFilterCount.value).toBe(3)
    f.clearAll()
    expect(f.activeFilterCount.value).toBe(0)
    expect(f.selectedContactTypes.value).toEqual([])
    expect(ids(f)).toEqual(['a', 'b', 'c'])
  })

  it('treats null rows as empty', () => {
    const f = useFriendFilters(ref(null))
    expect(f.filteredRows.value).toEqual([])
    expect(f.memberNames.value).toEqual([])
  })
})
