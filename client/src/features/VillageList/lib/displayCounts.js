// Pure reductions for the village cards' people figures.

/**
 * Collapse the three role counts the API returns (member / volunteer / both)
 * into the two the card displays, each inclusive of `both`.
 *
 * The three figures answer three different questions, so they are not an
 * addition problem: "how many members?" does not mean "how many members who
 * are not also volunteers". A village with 83 members and 65 volunteers, some
 * of them the same people, has 132 participants — all three numbers true.
 * Each person is counted once per role they hold, and once in the total.
 * `both` is never displayed on its own.
 */
export function toDisplayCounts (counts) {
  const member = counts?.member ?? 0
  const volunteer = counts?.volunteer ?? 0
  const both = counts?.both ?? 0
  return {
    members: member + both,
    volunteers: volunteer + both,
    total: member + volunteer + both,
  }
}

/**
 * Sum every village's person and request counts into the Meta Village
 * aggregate. Returns null when there is no aggregate to show — a single
 * village is already its own total, so the card would just be a duplicate.
 */
export function aggregateVillageCounts (villages) {
  if (!Array.isArray(villages) || villages.length <= 1) return null
  return villages.reduce(
    (acc, v) => {
      acc.member += v.personCounts?.member ?? 0
      acc.volunteer += v.personCounts?.volunteer ?? 0
      acc.both += v.personCounts?.both ?? 0
      acc.open += v.srStatusCounts?.open ?? 0
      acc.confirmed += v.srStatusCounts?.confirmed ?? 0
      return acc
    },
    { member: 0, volunteer: 0, both: 0, open: 0, confirmed: 0 }
  )
}
