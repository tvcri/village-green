'use strict';

const SmError = require('../utils/error')
const MetricsService = require('../service/MetricsService')
const FriendService = require('../service/FriendService')
const { hasPermission } = require('../utils/authz')
const { resolveMetricsRange, todayCivil } = require('../utils/metricsRange')
const config = require('../utils/config')

// Scope derives from grants rather than a query param. This diverges from
// GET /service-requests, which demands an explicit villageId list from a
// non-federation caller — that strictness suits an endpoint returning rows,
// but a metrics chart has no filter UI through which a user could name
// villages, and pushing enumeration to the client would put scope
// determination there. See the design spec, "The endpoint".
// Returns null for a federation read (unrestricted), else the granted ids
// (possibly empty).
function villageScopeFor (userObject, permission) {
  return hasPermission(userObject, permission)
    ? null
    : Object.keys(userObject.grants).filter(
        vid => hasPermission(userObject, permission, { villageId: vid })
      )
}

const isEmpty = scope => scope !== null && scope.length === 0

// The service-request scope; 403 when the caller has none.
function callerVillageScope (userObject) {
  const villageIds = villageScopeFor(userObject, 'sr:read')
  if (isEmpty(villageIds)) throw new SmError.PrivilegeError()
  return villageIds
}

// Each program's fields need its own read permission (as on the village
// page): the service-request fields with sr:read, `friends` with
// friend:read. Either one admits; neither is a 403.
module.exports.getMetaMetrics = async function getMetaMetrics (req, res, next) {
  try {
    const today = todayCivil(config.settings.civilTimeZone)
    const { start, end } = resolveMetricsRange(req.query.start, req.query.end, today)
    const srScope = villageScopeFor(req.userObject, 'sr:read')
    const friendScope = villageScopeFor(req.userObject, 'friend:read')
    if (isEmpty(srScope) && isEmpty(friendScope)) throw new SmError.PrivilegeError()
    const [sr, friendVillages] = await Promise.all([
      isEmpty(srScope) ? null : MetricsService.getMetaMetrics({ villageIds: srScope, start, end }),
      isEmpty(friendScope) ? null : MetricsService.getScopeVillages(friendScope)
    ])
    const response = sr ?? { range: { start, end } }
    if (friendVillages?.length) {
      response.friends = await FriendService.getHubFriendMetrics(friendVillages, start, end)
    }
    res.json(response)
  }
  catch (err) {
    next(err)
  }
}

module.exports.getMetaMetricsPersons = async function getMetaMetricsPersons (req, res, next) {
  try {
    const today = todayCivil(config.settings.civilTimeZone)
    const { start, end } = resolveMetricsRange(req.query.start, req.query.end, today)
    const villageIds = callerVillageScope(req.userObject)
    const villageId = req.query.villageId
    if (villageId !== undefined && villageIds !== null && !villageIds.includes(villageId)) {
      throw new SmError.PrivilegeError()
    }
    const personVillageIds = villageId !== undefined ? [villageId] : villageIds
    // Friends columns only when friend:read covers every listed village.
    const friendScope = villageScopeFor(req.userObject, 'friend:read')
    const includeFriends = friendScope === null ||
      (personVillageIds !== null && personVillageIds.every(v => friendScope.includes(v)))
    const response = await MetricsService.getMetaMetricsPersons({ villageIds, personVillageIds, start, end, includeFriends })
    res.json(response)
  }
  catch (err) {
    next(err)
  }
}
