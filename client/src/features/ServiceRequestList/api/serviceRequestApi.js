import { apiCall } from '../../../shared/api/apiClient.js'

// Normalize each row with a single numeric `displayNumber` for the "#" column:
// legacy `requestNumber` if set, else the VG-created `serviceRequestId` as a
// number. Using `??` (not `||`) preserves a legitimate requestNumber of 0 and
// closes the undefined/NaN hole. Lets DataTable sort on one real field.
export const withDisplayNumber = (rows) =>
  (Array.isArray(rows) ? rows : []).map((r) => ({
    ...r,
    displayNumber: r.requestNumber ?? Number(r.serviceRequestId),
  }))

export const getVillageServiceRequests = (villageId, { status, serviceDateStart, serviceDateEnd } = {}) => {
  const params = { villageId }
  if (status?.length) params.status = status
  if (serviceDateStart) params.serviceDateStart = serviceDateStart
  if (serviceDateEnd) params.serviceDateEnd = serviceDateEnd
  return apiCall('getVillageServiceRequests', params).then(withDisplayNumber)
}

export const getServiceRequest = (serviceRequestId, projection = []) =>
  apiCall('getServiceRequest', { serviceRequestId, ...(projection.length && { projection }) })

export const getServiceRequests = ({ status, villageId, hasNotifications, serviceDateStart, serviceDateEnd, memberPersonId, volunteerPersonId } = {}) => {
  const params = {}
  if (memberPersonId) params.memberPersonId = memberPersonId
  if (volunteerPersonId) params.volunteerPersonId = volunteerPersonId
  if (status?.length) params.status = status
  if (villageId?.length) params.villageId = villageId
  if (hasNotifications === false) params.hasNotifications = false
  if (serviceDateStart) params.serviceDateStart = serviceDateStart
  if (serviceDateEnd) params.serviceDateEnd = serviceDateEnd
  return apiCall('getServiceRequests', params).then(withDisplayNumber)
}

export const createServiceRequest = (payload) =>
  apiCall('createServiceRequest', payload)

export const searchPlaces = (body) => apiCall('searchPlaces', {}, body)

export const updateServiceRequest = (serviceRequestId, payload, projection = []) =>
  apiCall('patchServiceRequest', { serviceRequestId, ...(projection.length && { projection }) }, payload)
