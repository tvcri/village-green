// Maps the POST /applications/extract response onto the person/member form shapes.

import { todayCivilDate } from '../../../shared/lib/civilDate.js'

const s = v => v ?? ''

// Extraction extras that now have person-form fields (0027).
const EXTRA_FIELD_FOR = { pronouns: 'pronouns', gender: 'genderId', veteran: 'isVeteran' }

export function mapPersonForm (extraction, memberIndex) {
  const m = extraction.members[memberIndex]
  const p1 = memberIndex > 0 ? extraction.members[0] : {}
  const ec = extraction.emergencyContact
  return {
    firstName: s(m.firstName), middleInitial: s(m.middleInitial),
    lastName: s(m.lastName), nickname: s(m.nickname),
    street: s(m.street ?? p1.street), unit: s(m.unit ?? p1.unit),
    city: s(m.city ?? p1.city), state: s(m.state ?? p1.state), zip: s(m.zip ?? p1.zip),
    town: '',
    email: s(m.email),
    phone: s(m.phone ?? p1.phone), cell: s(m.cell),
    birthDate: s(m.birthDate),
    emergencyContactName: ec ? [ec.firstName, ec.middleInitial, ec.lastName].filter(Boolean).join(' ') : '',
    emergencyContactRelationship: s(ec?.relationship),
    emergencyContactPhone: s(ec?.phoneCell ?? ec?.phoneHome),
    emergencyContactEmail: s(ec?.email),
    villageId: extraction.application.village.villageId,
  }
}

const DISABILITY_NAMES_BY_FIELD = {
  difficultyHearing: 'Hearing',
  visionLimited: 'Vision',
  usesWalker: 'Walker',
  usesCane: 'Cane',
  usesWheelchair: 'Wheelchair',
}

// accessibilityNotes is a block of one-sentence-per-field explanations, but
// the model paraphrases the label freely ("Vision limited:", "Vision is
// limited:", "Limited vision:") rather than reproducing the prompt's example
// phrasing verbatim — matching on an exact label string is too brittle.
// Match each field by a keyword that's stable across phrasing instead.
const ACCESSIBILITY_KEYWORDS_BY_FIELD = {
  difficultyHearing: /hearing/i,
  visionLimited: /vision/i,
  usesWalker: /walker|rollator/i,
  usesCane: /\bcane\b/i,
  usesWheelchair: /wheelchair/i,
}

// Split accessibilityNotes into sentences and find the one mentioning this
// field's keyword, then return the text after its colon (or the whole
// sentence if there's no colon), trimmed of the trailing period.
function noteFromAccessibilityNotes (accessibilityNotes, keyword) {
  if (!accessibilityNotes) return null
  const sentences = accessibilityNotes.split(/(?<=\.)\s+/).filter(Boolean)
  const sentence = sentences.find(s => keyword.test(s))
  if (!sentence) return null
  const trimmed = sentence.replace(/\.\s*$/, '').trim()
  const colonIndex = trimmed.indexOf(':')
  return (colonIndex === -1 ? trimmed : trimmed.slice(colonIndex + 1).trim()) || null
}

// The prompt tells the model to fold a Yes/Sometimes-checkbox-conflict's
// explain text into accessibilityNotes and never flag it as uncertain — but
// in practice the model sometimes reports it as an uncertainFields entry on
// the accessibility.<field> path instead, with the explain text embedded in
// `reason` (quoted) and the checkbox's real value in `alternative`. Recover
// the note from that path so it isn't silently dropped.
function noteFromReason (reason) {
  const quoted = reason.match(/'([^']+)'/)
  return quoted ? quoted[1] : reason
}

export function personDisabilities (extraction, memberIndex) {
  const result = new Map()
  const accessibility = extraction.members[memberIndex].extras.accessibility
  if (!accessibility) return result
  const uncertainByField = new Map(
    (extraction.uncertainFields ?? [])
      .map(u => [u.path, u])
      .filter(([path]) => path.startsWith(`members[${memberIndex}].accessibility.`)),
  )
  const accessibilityNotes = extraction.members[memberIndex].extras.accessibilityNotes
  for (const [field, name] of Object.entries(DISABILITY_NAMES_BY_FIELD)) {
    const conflict = uncertainByField.get(`members[${memberIndex}].accessibility.${field}`)
    const answer = conflict?.alternative ?? accessibility[field]
    if (answer !== 'Yes' && answer !== 'Sometimes') continue
    const note = conflict
      ? noteFromReason(conflict.reason)
      : noteFromAccessibilityNotes(accessibilityNotes, ACCESSIBILITY_KEYWORDS_BY_FIELD[field])
    result.set(name, note)
  }
  return result
}

// member.householdDues is a MONTHLY amount, but the application form offers a
// monthly line and a yearly line. Prefer whichever the applicant filled in,
// converting a yearly figure to its monthly equivalent (rounded to cents, the
// column's precision) — never store the yearly amount verbatim.
function monthlyDues (d) {
  if (d.duesMonthly !== null && d.duesMonthly !== undefined) return d.duesMonthly
  if (d.duesYearly !== null && d.duesYearly !== undefined) return Math.round(d.duesYearly / 12 * 100) / 100
  return null
}

export function mapMemberForm (extraction, memberIndex, primaryPersonId) {
  const d = extraction.memberDefaults
  return {
    // The wizard walks members in application order: the first is the Primary
    // member, any later one is Secondary tied to that Primary.
    memberLevel: memberIndex > 0 ? 'Secondary' : 'Primary',
    // joinDate is the day the member record is created, not the application date.
    joinDate: todayCivilDate(),
    printedNewsletter: !!d.printedNewsletter,
    householdSize: extraction.application.householdType === 'Dual' ? 2 : 1,
    // Household dues live on the Primary's record only. A second copy would go
    // stale when the Primary's dues change; the notes still carry the form's figure.
    householdDues: memberIndex > 0 ? null : monthlyDues(d),
    primaryPersonId: memberIndex > 0 ? primaryPersonId : '',
    miscNotes: composeNotes(extraction, memberIndex),
  }
}

export function composeNotes (extraction, memberIndex) {
  const { extras } = extraction.members[memberIndex]
  const { preferences: prefs, memberDefaults: d, application: app } = extraction
  const lines = ['Imported from application PDF']
  const push = (label, value) => { if (value !== null && value !== undefined && value !== '') lines.push(`${label}: ${value}`) }
  push('Application date', app.applicationDate)
  push('Ambassador', app.ambassador)
  push('Accessibility notes', extras.accessibilityNotes)
  // Cell was preferred for the emergencyContactPhone form field; keep the home
  // number on record when both were extracted.
  const ec = extraction.emergencyContact
  if (ec?.phoneCell && ec?.phoneHome) push('Emergency contact home phone', ec.phoneHome)
  push('Wants volunteer info', prefs.wantsVolunteerInfo)
  push('Circle of Pride preferred', prefs.circleOfPridePreferred)
  push('Payment method', d.paymentMethod)
  push('Dues (monthly)', d.duesMonthly)
  push('Dues (yearly)', d.duesYearly)
  push('Invoice mailed', d.invoiceMailed)
  return lines.join('\n')
}

// extraction path → person-form field, per member index
function personFieldForPath (path, memberIndex) {
  const memberMatch = path.match(/^members\[(\d+)\]\.(\w+)$/)
  if (memberMatch) {
    if (Number(memberMatch[1]) !== memberIndex) return null
    const field = memberMatch[2]
    // accessibility.* extras have no form field; pronouns/gender/veteran do.
    // Keep in sync with the keys returned by mapPersonForm / the PersonFormFields
    // form shape — a person field missing here silently loses its uncertainty flag.
    const personFields = ['firstName', 'middleInitial', 'lastName', 'nickname', 'street', 'unit',
      'city', 'state', 'zip', 'email', 'phone', 'cell', 'birthDate']
    if (EXTRA_FIELD_FOR[field]) return EXTRA_FIELD_FOR[field]
    return personFields.includes(field) ? field : null
  }
  if (path === 'application.villageName') return 'villageId'
  const ecMatch = path.match(/^emergencyContact\.(\w+)$/)
  if (ecMatch) {
    const map = {
      firstName: 'emergencyContactName', middleInitial: 'emergencyContactName', lastName: 'emergencyContactName',
      phoneHome: 'emergencyContactPhone', phoneCell: 'emergencyContactPhone',
      email: 'emergencyContactEmail', relationship: 'emergencyContactRelationship',
    }
    return map[ecMatch[1]] ?? null
  }
  return null
}

function memberFieldForPath (path) {
  // Only these extraction paths map onto member-form fields today; other
  // member-form fields can never carry an uncertainty flag.
  const map = {
    'preferences.newsletterPrint': 'printedNewsletter',
    'preferences.duesMonthly': 'householdDues',
    'preferences.duesYearly': 'householdDues',
    'preferences.paymentMethod': 'miscNotes',
    'preferences.invoiceMailed': 'miscNotes',
  }
  return map[path] ?? null
}

function buildUncertainMap (extraction, resolver) {
  const out = {}
  for (const u of extraction.uncertainFields ?? []) {
    const field = resolver(u.path)
    if (field && !out[field]) out[field] = { reason: u.reason, alternative: u.alternative }
  }
  return out
}

export function uncertainMapForPerson (extraction, memberIndex) {
  const map = buildUncertainMap(extraction, path => personFieldForPath(path, memberIndex))
  // The server returns villageId null when the extracted village name didn't
  // resolve — surface that as an uncertainty even when the model read the
  // name confidently, since the member step requires a home village.
  const village = extraction.application.village
  if (!map.villageId && village.villageName && village.villageId === null) {
    map.villageId = {
      reason: `"${village.villageName}" did not match any village — select one`,
      alternative: null,
    }
  }
  return map
}

export function uncertainMapForMember (extraction, _memberIndex) {
  return buildUncertainMap(extraction, memberFieldForPath)
}

export function buildPersonCreatePayload (form) {
  const payload = {}
  Object.entries(form).forEach(([k, v]) => {
    if (v === '' || v === null || v === undefined) return
    payload[k] = v
  })
  return payload
}

export function mapVolunteerPersonForm (extraction) {
  const p = extraction.person
  const ec = extraction.emergencyContact
  return {
    firstName: s(p.firstName), middleInitial: s(p.middleInitial),
    lastName: s(p.lastName), nickname: s(p.nickname),
    street: s(p.street), unit: s(p.unit),
    city: s(p.city), state: s(p.state), zip: s(p.zip),
    town: '',
    email: s(p.email),
    phone: s(p.phone), cell: s(p.cell),
    birthDate: s(p.birthDate),
    emergencyContactName: ec ? [ec.firstName, ec.middleInitial, ec.lastName].filter(Boolean).join(' ') : '',
    emergencyContactRelationship: s(ec?.relationship),
    emergencyContactPhone: s(ec?.phoneCell ?? ec?.phoneHome),
    emergencyContactEmail: s(ec?.email),
    villageId: extraction.application.village.villageId,
  }
}

export function volunteerCapabilityNames (extraction) {
  return new Set(extraction.capabilityNames)
}

// extraction path -> volunteer-person-form field (no members[] index — a
// volunteer application describes exactly one person)
function volunteerPersonFieldForPath (path) {
  const personMatch = path.match(/^person\.(\w+)$/)
  if (personMatch) {
    const personFields = ['firstName', 'middleInitial', 'lastName', 'nickname', 'street', 'unit',
      'city', 'state', 'zip', 'email', 'phone', 'cell', 'birthDate']
    if (EXTRA_FIELD_FOR[personMatch[1]]) return EXTRA_FIELD_FOR[personMatch[1]]
    return personFields.includes(personMatch[1]) ? personMatch[1] : null
  }
  if (path === 'application.villageName') return 'villageId'
  const ecMatch = path.match(/^emergencyContact\.(\w+)$/)
  if (ecMatch) {
    const map = {
      firstName: 'emergencyContactName', middleInitial: 'emergencyContactName', lastName: 'emergencyContactName',
      phoneHome: 'emergencyContactPhone', phoneCell: 'emergencyContactPhone',
      email: 'emergencyContactEmail', relationship: 'emergencyContactRelationship',
    }
    return map[ecMatch[1]] ?? null
  }
  return null
}

export function uncertainMapForVolunteerPerson (extraction) {
  return buildUncertainMap(extraction, volunteerPersonFieldForPath)
}

// The stored record of what the form said: the extract response minus the
// billing `usage`. A dual household writes the same extraction to both member
// rows; memberIndex says which person each row is. Volunteers pass null.
// The server-stamped keys live only at the envelope's top level, never also
// inside `extraction`.
export function buildApplicationEnvelope (extraction, memberIndex) {
  const { applicationType, schemaVersion, extractedAt, ...rest } = extraction
  delete rest.usage
  return { applicationType, schemaVersion, extractedAt, memberIndex, extraction: rest }
}

// "Are you a U.S. Veteran?" -> person.isVeteran. Blank or unreadable stays
// unset (undefined = omit from the payload), never false.
export function veteranAnswer (value) {
  if (value === 'Yes') return true
  if (value === 'No') return false
  return undefined
}

// Pronouns and veteran prefill person fields directly; gender needs the
// catalog (matchGender). A blank or unreadable veteran answer stays null
// (unknown), never false. An uncertain veteran read is prefilled too — the
// field is visible now, and its warning icon lets the coordinator decide.
export function personExtrasFields ({ pronouns, veteran } = {}) {
  return { pronouns: s(pronouns), isVeteran: veteranAnswer(veteran) ?? null }
}

// The extraction reads gender as free text. Only an exact (case-insensitive)
// catalog name fills the field; anything else stays blank and is flagged so
// the coordinator chooses — "F" is never guessed to mean Female.
export function matchGender (text, genders) {
  const t = (text ?? '').trim()
  if (!t) return { genderId: null, uncertain: null }
  const hit = genders.find(g => g.name.toLowerCase() === t.toLowerCase())
  if (hit) return { genderId: hit.genderId, uncertain: null }
  return { genderId: null, uncertain: { reason: `form said "${t}"; no matching option`, alternative: null } }
}

// Member applications only: a Yes to "join the Circle of Pride?" pre-ticks the
// circle for every person on the application (the question is asked once per
// application). The coordinator confirms or unticks before saving.
export function initialCircleNames (extraction) {
  return new Set(extraction.preferences?.circleOfPrideJoin === 'Yes' ? ['Circle of Pride'] : [])
}

// Service preference for a Circle of Pride responder. Only a Yes adds; the
// wizard never removes a preference a coordinator set. undefined = send nothing.
export function mergeCirclePreferences (existingIds, prideId, answer) {
  if (answer !== 'Yes' || !prideId) return undefined
  return existingIds.includes(prideId) ? [...existingIds] : [...existingIds, prideId]
}
