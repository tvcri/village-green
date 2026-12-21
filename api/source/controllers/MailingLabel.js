'use strict'

const SmError = require('../utils/error')
const { hasPermission } = require('../utils/authz')
const { queryRecipients } = require('../service/mailingLabels/buildQuery')
const config = require('../utils/config')
const { todayCivil } = require('../utils/metricsRange')
const { civilYearsAgo } = require('../utils/civilDate')
const { includesDonor, AUDIENCE_RULES } = require('../service/mailingLabels/audienceRules')
const { validateLabelParams } = require('../service/mailingLabels/validateLabelParams')
const { groupByAddress } = require('../service/mailingLabels/groupByAddress')

// Members who have reached this birthday get no renewal letter (VG-202612-567).
const RENEWAL_AGE_LIMIT = 100

// Mailing labels are federation-only: hasPermission with no villageId option
// is the federation-wide check — passes only for a federation-scoped grant or
// the '*' wildcard (utils/authz.js; same pattern as controllers/Person.js).
// The villageId query param is a filter, not an access boundary.
module.exports.getMailingLabels = async function getMailingLabels (req, res, next) {
  try {
    if (!hasPermission(req.userObject, 'person:read')) throw new SmError.PrivilegeError()

    // OAS has already enum-checked and coerced these (typed query params are
    // always coerced by express-openapi-validator — never string-compare).
    // role is an exploded array param, so a lone ?role=member arrives as
    // ['member'].
    const { audience, role: roles, villageId, month, lastGiftWithinYears } = req.query

    // Donor data is gated separately from person:read. Checked before
    // validation so a caller without donor:read gets 403, not a 422 that
    // would confirm the role exists for their audience.
    if (includesDonor(roles) && !hasPermission(req.userObject, 'donor:read')) {
      throw new SmError.PrivilegeError()
    }
    validateLabelParams({ audience, roles, month, lastGiftWithinYears })

    // The birthday-month audience reveals each recipient's birth month, so it
    // additionally requires the birth-date key (federation form: this
    // endpoint is federation-only). person:read_birth_month (0038) is
    // deliberately NOT accepted yet: relaxing this gate to it is card
    // VG-202611-544, pending a staff decision on bulk birth-month access.
    if (audience === 'birthday-month' && !hasPermission(req.userObject, 'person:read_birth_date')) {
      throw new SmError.PrivilegeError()
    }

    // The window is a civil-date cutoff in the deployment's zone; absent
    // means any time (null), which keeps donors with no recorded gift.
    const lastGiftSince = lastGiftWithinYears
      ? civilYearsAgo(todayCivil(config.settings.civilTimeZone), lastGiftWithinYears)
      : null
    // Renewal mailing only: someone born on the cutoff turns 100 today and is
    // left out.
    const bornAfter = AUDIENCE_RULES[audience].renewal
      ? civilYearsAgo(todayCivil(config.settings.civilTimeZone), RENEWAL_AGE_LIMIT)
      : null
    const rows = await queryRecipients({ audience, roles, villageId, month, lastGiftSince, bornAfter })
    // Renewal labels carry monthly dues only for a caller who may read them
    // (federation form, like person:read above).
    const { labels, summary, unmailable } = groupByAddress(rows, {
      renewal: AUDIENCE_RULES[audience].renewal,
      includeDues: hasPermission(req.userObject, 'member:read_financial'),
    })
    res.json({ audience, labels, summary, warnings: { unmailable } })
  }
  catch (err) {
    next(err)
  }
}
