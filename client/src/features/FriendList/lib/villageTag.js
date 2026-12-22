// Village tags shown after names in the Friends list. A report records a
// contact between people, and each person has their own village. Each list
// tags names relative to the village it already shows:
// - a village's list: anyone from outside that village is tagged with theirs;
// - the Hub list: the Village column shows the member's village, so members
//   are never tagged, and a volunteer is tagged when their village differs
//   from the member's.
// Each returns the village name to show, or null for no tag.

function villageOf (person) {
  if (!person?.personId || person.villageId == null || !person.villageName) return null
  return { id: String(person.villageId), name: person.villageName }
}

function outsideVillage (person, villageId) {
  const v = villageOf(person)
  if (!v) return null
  return villageId != null && v.id === String(villageId) ? null : v.name
}

export function memberVillageTag (member, contextVillageId) {
  if (contextVillageId == null) return null
  return outsideVillage(member, contextVillageId)
}

export function volunteerVillageTag (volunteer, member, contextVillageId) {
  if (contextVillageId != null) return outsideVillage(volunteer, contextVillageId)
  return outsideVillage(volunteer, villageOf(member)?.id ?? null)
}

// The same tags for a service request row, whose people are flat columns. The
// request's village is its member's village.
export function requestMemberVillageTag (row, contextVillageId) {
  return villageNameUnless(row.villageId, row.villageName, contextVillageId)
}

export function requestVolunteerVillageTag (row, contextVillageId) {
  return villageNameUnless(row.volunteerVillageId, row.volunteerVillageName, contextVillageId)
}

function villageNameUnless (villageId, villageName, contextVillageId) {
  if (contextVillageId == null || villageId == null || !villageName) return null
  return String(villageId) === String(contextVillageId) ? null : villageName
}
