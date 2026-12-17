'use strict'

// Single source of truth for the per-audience parameter rules, shared by the
// 422 validator (validateLabelParams) and the query builder's
// defense-in-depth throws (buildQuery) so the two layers cannot drift.
// Adding an audience means adding one row here plus its predicate in
// buildQuery's switch — nothing else.
//
// memberOnly: the audience reads member columns through the m alias, so it
// exists only for role=member. requiresMonth: the audience filters on a
// month and is meaningless without one (and month is rejected without it).
// allowsDonors: the audience accepts donor in its role list. Only the full
// roster does; the other audiences filter on member or person columns that a
// donor-only recipient may not have a meaningful value for.
// renewal: each label also carries the renewal-letter fields (village, join
// date, monthly dues). The join-month run is the monthly renewal mailing
// (VG-202612-549). Only member-only audiences may set it: the fields read
// the m alias.
const AUDIENCE_RULES = {
  'roster': { memberOnly: false, requiresMonth: false, allowsDonors: true, renewal: false },
  'printed-newsletter': { memberOnly: true, requiresMonth: false, allowsDonors: false, renewal: false },
  'birthday-month': { memberOnly: false, requiresMonth: true, allowsDonors: false, renewal: false },
  'join-month': { memberOnly: true, requiresMonth: true, allowsDonors: false, renewal: true },
}

// The role values, in the fixed order the query ORs them and the client
// titles them. A request names any non-empty subset, in any order.
const ROLE_ORDER = ['member', 'volunteer', 'donor']

// Donor in the list brings donors into the recipient set (and so accepts a
// last-gift window and needs donor:read).
const includesDonor = (roles) => Array.isArray(roles) && roles.includes('donor')

module.exports = { AUDIENCE_RULES, ROLE_ORDER, includesDonor }
