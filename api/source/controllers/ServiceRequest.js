'use strict';

const SmError = require('../utils/error')
const ServiceRequestService = require('../service/ServiceRequestService')
const PersonService = require('../service/PersonService')
const { hasPermission } = require('../utils/authz')

// A volunteer's whole request history may be read from the volunteer's home
// village (VG-202612-566), as with Friends reports. An unknown person or one
// with no village answers false, so a village caller gets the usual 403.
async function canReadVolunteerHistory (userObject, volunteerPersonId) {
  if (!volunteerPersonId) return false
  const villageId = await PersonService.getHomeVillageId(volunteerPersonId)
  return hasPermission(userObject, 'sr:read', { villageId })
}

module.exports.getServiceRequests = async function getServiceRequests (req, res, next) {
  try {
    const status = req.query.status
    const villageId = req.query.villageId
    const hasNotifications = req.query.hasNotifications
    const serviceDateStart = req.query.serviceDateStart
    const serviceDateEnd = req.query.serviceDateEnd
    const { memberPersonId, volunteerPersonId } = req.query
    let volunteerHistory = false
    if (villageId?.length) {
      if (!villageId.every(vid => hasPermission(req.userObject, 'sr:read', { villageId: vid }))) {
        throw new SmError.PrivilegeError()
      }
    }
    else if (!hasPermission(req.userObject, 'sr:read')) {
      // No village filter = federation-wide query: requires a federation read,
      // or naming a volunteer from a village the caller reads.
      volunteerHistory = await canReadVolunteerHistory(req.userObject, volunteerPersonId)
      if (!volunteerHistory) throw new SmError.PrivilegeError()
    }
    const villageIdsGranted = hasPermission(req.userObject, 'sr:read')
      ? null // federation read: unrestricted
      : Object.keys(req.userObject.grants).filter(
          vid => hasPermission(req.userObject, 'sr:read', { villageId: vid })
        )
    const response = await ServiceRequestService.getServiceRequests({
      villageIdsGranted,
      status,
      villageId,
      hasNotifications,
      serviceDateStart,
      serviceDateEnd,
      memberPersonId,
      volunteerPersonId,
      volunteerHistory
    })
    res.json(response)
  }
  catch (err) {
    next(err)
  }
}

module.exports.createServiceRequest = async function createServiceRequest (req, res, next) {
  try {
    const body = req.body
    if (!hasPermission(req.userObject, 'sr:write', { villageId: body.villageId })) {
      throw new SmError.PrivilegeError()
    }
    // The service commits in a transaction and returns the new id; fetch the
    // full record afterward so the read sees committed data.
    const serviceRequestId = await ServiceRequestService.createServiceRequest(req.body, req.userObject.userId)
    const response = await ServiceRequestService.getServiceRequest(serviceRequestId)
    res.status(201).json(response)
  }
  catch (err) {
    next(err)
  }
}

module.exports.getServiceRequest = async function getServiceRequest (req, res, next) {
  try {
    const serviceRequestId = req.params.serviceRequestId
    const projections = req.query.projection ?? []
    const response = await ServiceRequestService.getServiceRequest(serviceRequestId, projections)
    if (!response) {
      throw new SmError.NotFoundError()
    }
    if (!hasPermission(req.userObject, 'sr:read', { villageId: response.villageId })) {
      throw new SmError.PrivilegeError()
    }
    res.json(response)
  }
  catch (err) {
    next(err)
  }
}

module.exports.patchServiceRequest = async function patchServiceRequest (req, res, next) {
  try {
    const serviceRequestId = req.params.serviceRequestId

    const existing = await ServiceRequestService.getServiceRequest(serviceRequestId)
    if (!existing) {
      throw new SmError.NotFoundError()
    }
    // Gate on the existing record's village, not the patch body's — the
    // resource being mutated is what determines the required grant.
    if (!hasPermission(req.userObject, 'sr:write', { villageId: existing.villageId })) {
      throw new SmError.PrivilegeError()
    }

    // The service commits in a transaction and returns the id; fetch the full
    // record afterward so the read sees committed data.
    const patched = await ServiceRequestService.patchServiceRequest(serviceRequestId, req.body, req.userObject.userId)
    if (!patched) {
      throw new SmError.NotFoundError()
    }
    const projections = req.query.projection ?? []
    const response = await ServiceRequestService.getServiceRequest(serviceRequestId, projections)
    res.json(response)
  }
  catch (err) {
    next(err)
  }
}

module.exports.deleteServiceRequest = async function deleteServiceRequest (req, res, next) {
  try {
    const serviceRequestId = req.params.serviceRequestId

    const existing = await ServiceRequestService.getServiceRequest(serviceRequestId)
    if (!existing) {
      throw new SmError.NotFoundError()
    }
    if (!hasPermission(req.userObject, 'sr:write', { villageId: existing.villageId })) {
      throw new SmError.PrivilegeError()
    }

    const deleted = await ServiceRequestService.deleteServiceRequest(serviceRequestId, req.userObject.userId)
    if (!deleted) {
      throw new SmError.NotFoundError()
    }
    // Spec (deleteServiceRequest 200) returns the deleted ServiceRequest. We
    // already fetched it as `existing` above; return that rather than {} (the
    // empty body violated the response schema — required serviceRequestId).
    res.json(existing)
  }
  catch (err) {
    next(err)
  }
}
