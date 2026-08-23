// Pure reductions for the village cards' people figures.

/**
 * Collapse the three role counts the API returns (member / volunteer / both)
 * into the two the card displays, each inclusive of `both`.
 *
 * `members` and `volunteers` deliberately sum to more than `total`: someone
 * holding both roles is counted once under each role, but only once in the
 * total. `both` is never displayed on its own.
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
