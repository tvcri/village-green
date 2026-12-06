// The village tag shown after a person's name in the Friends list. A report
// records a contact between people, and each person has their own village:
// in a village's list, anyone from another village is tagged with theirs; in
// the Hub list (no village context), everyone with a village is.
// Returns the village name to show, or null for no tag.
export function villageTagFor (person, contextVillageId) {
  if (!person?.personId || person.villageId == null || !person.villageName) return null
  if (contextVillageId != null && String(person.villageId) === String(contextVillageId)) return null
  return person.villageName
}
