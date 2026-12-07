// URL view state for the Village Metrics page: which program the switch is on
// and which of its chart tabs is open. Pure — no Vue, no router.
//
// URL: ?view=sr|friends|people&tab=<tab>. Links from before the program switch
// carry only ?tab=categories|services|outcomes|people and must land on the same
// view, so a missing `view` is read from the old tab.

export const PROGRAM_TABS = {
  sr: ['categories', 'services', 'outcomes'],
  friends: ['contact-types', 'activities'],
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

function programFromQuery ({ view, tab }) {
  if (view in PROGRAM_TABS) return view
  if (view) return null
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

// People has no tabs; `tab: undefined` drops the key from the URL.
export function viewQuery (program, tab) {
  return { view: program, tab: tab || undefined }
}

// The Pie | Bar choice (?chart=). One shared preference: the page owns it and
// each pie-capable chart card shows the switch for it.
export const CHART_TYPE_OPTIONS = [
  { label: 'Pie', value: 'pie' },
  { label: 'Bar', value: 'bar' },
]
