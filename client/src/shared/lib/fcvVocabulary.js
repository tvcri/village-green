// Friendly Calls & Visits vocabulary: the closed lists the API fixes
// (api FriendService). Order is the display order.
export const CONTACT_TYPES = ['In-Person', 'Phone', 'Virtual']

export const ACTIVITY_TYPES = [
  'companionship', 'activity', 'assistance', 'outdoors',
  'outing', 'dining', 'wellness', 'pet', 'other',
]

// Display label: the code with its first letter capitalized.
export function activityLabel (code) {
  return code ? code.charAt(0).toUpperCase() + code.slice(1) : ''
}
