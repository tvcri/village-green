'use strict';

const SmError = require('../utils/error')
const FriendService = require('../service/FriendService')
const FcvSyncService = require('../service/FcvSyncService')
const { hasPermission } = require('../utils/authz')

module.exports.getFriends = async function getFriends (req, res, next) {
  try {
    const { villageId, volunteerPersonId, memberPersonId, dateStart, dateEnd, contactType, activityType, volunteerName, memberName } = req.query
    if (villageId?.length) {
      if (!villageId.every(vid => hasPermission(req.userObject, 'friend:read', { villageId: vid }))) {
        throw new SmError.PrivilegeError()
      }
    }
    else if (!hasPermission(req.userObject, 'friend:read')) {
      // No village filter = federation-wide query: requires a federation read.
      throw new SmError.PrivilegeError()
    }
    const villageIdsGranted = hasPermission(req.userObject, 'friend:read')
      ? null // federation read: unrestricted
      : Object.keys(req.userObject.grants).filter(
          vid => hasPermission(req.userObject, 'friend:read', { villageId: vid })
        )
    const noteVillageIds = hasPermission(req.userObject, 'friend:read_note')
      ? null // federation grant: every report's notes
      : Object.keys(req.userObject.grants).filter(
          vid => hasPermission(req.userObject, 'friend:read_note', { villageId: vid })
        )
    const response = await FriendService.getFriends({
      villageIdsGranted,
      noteVillageIds,
      villageId,
      volunteerPersonId,
      memberPersonId,
      dateStart,
      dateEnd,
      contactType,
      activityType,
      volunteerName,
      memberName
    })
    res.json(response)
  }
  catch (err) {
    next(err)
  }
}

// The one-off import of the reports kept in a spreadsheet before JotForm.
module.exports.importFriends = async function importFriends (req, res, next) {
  try {
    if (!hasPermission(req.userObject, 'fcv_submission:import')) throw new SmError.PrivilegeError()
    res.json(await FcvSyncService.importSubmissions(req.body.reports))
  }
  catch (err) {
    next(err)
  }
}
