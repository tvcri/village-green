import { todayCivilDate } from '../../../shared/lib/civilDate.js'

// The four choices on the January 2027 member application, in its order. The
// API's duesLevel enum (village-green.yaml) holds the same strings.
export const DUES_LEVELS = ['Sustaining', 'Standard', 'Partially Sponsored', 'Membership Assistance']

// Undiscounted monthly dues. For a price change, ADD a list with its start date;
// never edit an earlier one. Renewals go by join month, so a member keeps last
// year's amount until their own renewal.
//
// Sustaining is the Standard dues: the rest of what the household pays is a
// donation, which VG does not store. Membership Assistance has no price, because
// staff agree an amount with the household.
const PRICE_LISTS = [
  {
    from: '2027-01-01',
    rates: {
      Sustaining: { individual: 40, dual: 60 },
      Standard: { individual: 40, dual: 60 },
      'Partially Sponsored': { individual: 25, dual: 40 },
    },
  },
]

// The application prices a household as individual or dual; three or more people
// pay the dual price. null when the size is not known.
export function householdKind (size) {
  if (!size || size < 1) return null
  return size === 1 ? 'individual' : 'dual'
}

// Monthly dues for a level today, or null when it has no price or the household
// size is not known. Before the first list starts, the first list applies.
export function currentRate (level, size, today = todayCivilDate(), lists = PRICE_LISTS) {
  const list = lists.findLast(l => l.from <= today) ?? lists[0]
  return list.rates[level]?.[householdKind(size)] ?? null
}
