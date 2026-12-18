// URL view state for the Hub Metrics page: which program the switch is on and
// which of its tabs is open. Pure — no Vue, no router. Mirrors VillageMetrics'
// viewState.js, except the program lives in ?program= because ?view= already
// holds this page's Counts | Percent choice.
//
// Links from before the switch carry only ?tab=outcomes|categories|detail|people
// and land on the same view.

export const PROGRAM_TABS = {
  sr: ['outcomes', 'categories', 'detail'],
  friends: ['summary', 'contact-types', 'activities'],
  people: [],
}

// The programs the switch offers, in switch order. People is always there.
export function availablePrograms (available) {
  return [
    ...(available.sr ? ['sr'] : []),
    ...(available.friends ? ['friends'] : []),
    'people',
  ]
}

function programFromQuery ({ program, tab }) {
  if (program in PROGRAM_TABS) return program
  if (program) return null
  if (tab === 'people') return 'people'
  if (PROGRAM_TABS.sr.includes(tab)) return 'sr'
  return null
}

// Unknown, foreign or unavailable values fall back (first available program,
// its first tab) rather than being corrected, so a bad link renders sanely.
export function resolveView (query, available) {
  const programs = availablePrograms(available)
  const asked = programFromQuery(query)
  const program = programs.includes(asked) ? asked : programs[0]
  const tabs = PROGRAM_TABS[program]
  const tab = tabs.includes(query.tab) ? query.tab : (tabs[0] ?? '')
  return { program, tab }
}
