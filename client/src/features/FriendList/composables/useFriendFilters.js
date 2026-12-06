import { ref, computed } from 'vue'

// The name a row shows: the matched person's "Last, First", or the name as
// written on the report when no person was matched.
export function personName (person) {
  if (!person) return '—'
  return person.personId ? person.fullName : (person.rawName || '—')
}

const sortedUniqueNames = (rows, key) =>
  Array.from(new Set(rows.map(r => r[key]).filter(Boolean).map(personName).filter(n => n !== '—'))).sort()

/**
 * Client-side filtering for the Friends lists, on the model of
 * useServiceRequestFilters. Every filter is '' when unset.
 * @param {import('vue').Ref<Array|null>} rows source rows (null while loading)
 */
export function useFriendFilters (rows) {
  const selectedMember = ref('')
  const selectedVolunteer = ref('')
  const selectedContactType = ref('')
  const selectedActivity = ref('')

  const safeRows = computed(() => Array.isArray(rows.value) ? rows.value : [])

  const memberNames = computed(() => sortedUniqueNames(safeRows.value, 'member'))
  const volunteerNames = computed(() => sortedUniqueNames(safeRows.value, 'volunteer'))

  const matches = (r) => {
    if (selectedMember.value && personName(r.member) !== selectedMember.value) return false
    if (selectedVolunteer.value && personName(r.volunteer) !== selectedVolunteer.value) return false
    if (selectedContactType.value && r.contactType !== selectedContactType.value) return false
    if (selectedActivity.value && !(r.activityTypes ?? []).includes(selectedActivity.value)) return false
    return true
  }

  const filteredRows = computed(() => safeRows.value.filter(matches))

  const activeFilterCount = computed(() =>
    [selectedMember, selectedVolunteer, selectedContactType, selectedActivity].filter(r => r.value).length)

  const clearAll = () => {
    selectedMember.value = ''
    selectedVolunteer.value = ''
    selectedContactType.value = ''
    selectedActivity.value = ''
  }

  return {
    selectedMember, selectedVolunteer, selectedContactType, selectedActivity,
    memberNames, volunteerNames,
    filteredRows, activeFilterCount, clearAll
  }
}
