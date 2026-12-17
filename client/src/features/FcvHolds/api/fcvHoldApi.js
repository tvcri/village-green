import { apiCall } from '../../../shared/api/apiClient.js'

// The JotForm sync's holds: what it left for staff (VG-202611-528). state is
// 'open' or 'closed'.
export const getFcvHolds = (state = 'open') => apiCall('getFcvSyncHolds', { state })

// Every stored report. The page draws each hold's reports from it.
export const getFcvSubmissions = () => apiCall('getFcvSyncSubmissions')

// The names staff have already answered. An answer stays here, and its hold
// stays open, until the sync's next pass carries it out.
export const getFcvNameMatches = () => apiCall('getFcvSyncNameMatches')

// Name hold: { personId }, { ignore: true } (the name), or { submissionId,
// ignore } (one of its reports; ignore false takes it back). Date hold:
// { accept: true } or { ignore: true }.
export const resolveFcvHold = (holdId, body) => apiCall('createFcvSyncHoldResolution', { holdId }, body)
