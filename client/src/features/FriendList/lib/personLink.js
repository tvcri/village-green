// Where a person's name in the Friends list links to, or null for plain text.
// A report can involve people from villages the user holds no grant on, and
// the person pages are gated per village, so a village list links someone
// only when the user may read that person's own village.
//
// - Hub list (no village context): the Hub person page. The Hub list is
//   already behind Hub access.
// - Village list: the member or volunteer page in the person's own village,
//   when the user holds member:read / volunteer:read there. A person with no
//   village has no village page; Hub users get the Hub person page instead.
//
// role: 'member' | 'volunteer' (the person's role on the report).
// user: { hasPermission(permission, villageId), hasFederationAccess }.
export function personLink (person, role, contextVillageId, user) {
  if (!person?.personId) return null
  const hub = { name: 'meta-person-detail', params: { personId: String(person.personId) } }
  if (contextVillageId == null) return hub
  if (person.villageId == null) return user.hasFederationAccess ? hub : null
  const villageId = String(person.villageId)
  if (!user.hasPermission(`${role}:read`, villageId)) return null
  return { name: `${role}-detail`, params: { villageId, personId: String(person.personId) } }
}
