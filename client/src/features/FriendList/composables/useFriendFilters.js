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
 * useServiceRequestFilters. Name filters are '' when unset; the multi-selects
 * are [] when unset and match a row having any chosen value.
 * @param {import('vue').Ref<Array|null>} rows source rows (null while loading)
 */
export function useFriendFilters (rows) {
  const selectedMember = ref('')
  const selectedVolunteer = ref('')
  const selectedContactTypes = ref([])
  const selectedActivities = ref([])

  const safeRows = computed(() => Array.isArray(rows.value) ? rows.value : [])

  const memberNames = computed(() => sortedUniqueNames(safeRows.value, 'member'))
  const volunteerNames = computed(() => sortedUniqueNames(safeRows.value, 'volunteer'))

  const matches = (r) => {
    if (selectedMember.value && personName(r.member) !== selectedMember.value) return false
    if (selectedVolunteer.value && personName(r.volunteer) !== selectedVolunteer.value) return false
    if (selectedContactTypes.value.length && !selectedContactTypes.value.includes(r.contactType)) return false
    if (selectedActivities.value.length &&
        !(r.activityTypes ?? []).some(a => selectedActivities.value.includes(a))) return false
    return true
  }

  const filteredRows = computed(() => safeRows.value.filter(matches))

  // Each control counts once, however many values a multi-select holds.
  const activeFilterCount = computed(() =>
    [selectedMember, selectedVolunteer].filter(r => r.value).length +
    [selectedContactTypes, selectedActivities].filter(r => r.value.length).length)

  const clearAll = () => {
    selectedMember.value = ''
    selectedVolunteer.value = ''
    selectedContactTypes.value = []
    selectedActivities.value = []
  }

  return {
    selectedMember, selectedVolunteer, selectedContactTypes, selectedActivities,
    memberNames, volunteerNames,
    filteredRows, activeFilterCount, clearAll
  }
}
