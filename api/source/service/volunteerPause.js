'use strict'

// Volunteer pause helpers. A pause only stops the open-request emails (the
// email sidecar reads volunteer_pause); it never blocks assigning the
// volunteer to a request.

// Scalar subquery for a volunteer read: the pause object, or NULL.
function pauseJsonSql (volunteerAlias) {
  return `(SELECT JSON_OBJECT(
      'startDate', DATE_FORMAT(vpz.startDate, '%Y-%m-%d'),
      'endDate', DATE_FORMAT(vpz.endDate, '%Y-%m-%d'),
      'scope', vpz.scope)
    FROM volunteer_pause vpz WHERE vpz.volunteerId = ${volunteerAlias}.id)`
}

module.exports = { pauseJsonSql }
