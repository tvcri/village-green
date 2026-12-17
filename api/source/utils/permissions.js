'use strict'

// RBAC permission catalog — the single source of truth for permission keys.
// A permission is meaningful only where a service checks it, so definitions
// live in code; the DB (role_permission) stores only role→permission
// assignments. NOTE: "permission" here is RBAC authorization — unrelated to
// the volunteer-skills `capability` table/domain.
const catalog = {
  'person:read':              { description: 'Read person records. Which persons is narrowed by village scope and by association: a person is visible if they have no member, volunteer or donor record, or if the caller can read at least one of them', requiresElevation: false },
  'person:write':             { description: 'Create/update person records', requiresElevation: false },
  'person:read_birth_date':   { description: 'See birth dates on person records', requiresElevation: false },
  'person:read_birth_month':  { description: 'See the birth month on person records, without the full birth date. person:read_birth_date implies it', requiresElevation: false },
  'person:read_demographics': { description: 'See gender, ethnicity, race and veteran status on person records', requiresElevation: false },
  'member:read':              { description: 'Read member rosters', requiresElevation: false },
  'member:write':             { description: 'Create/update member records', requiresElevation: false },
  'member:read_financial':    { description: 'See dues/financial columns in projections', requiresElevation: false },
  'member:read_sc_note':      { description: 'See the member scNotes column in projections', requiresElevation: false },
  'member:read_application':  { description: 'See the stored application-form extraction on member records (contains financial, birth-date and demographic answers)', requiresElevation: false },
  'volunteer:read':           { description: 'Read volunteer rosters', requiresElevation: false },
  'volunteer:write':          { description: 'Manage volunteer records (not VSS self-service)', requiresElevation: false },
  'volunteer:read_application': { description: 'See the stored application-form extraction on volunteer records (contains birth-date and demographic answers)', requiresElevation: false },
  'donor:read':               { description: 'Read donor data, and see persons whose only association is donor', requiresElevation: false },
  'donor:write':              { description: 'Create/replace/remove donor records (LGL import and integration; no UI)', requiresElevation: false },
  'sync:read':                { description: 'Read the LGL sync\'s memory, holds, runs and log, and the person change feed', requiresElevation: false },
  'sync:write':               { description: 'Write the LGL sync\'s memory, holds, runs and log', requiresElevation: false },
  'fcv_hold:read':            { description: 'Read the JotForm sync\'s reports, remembered names and holds', requiresElevation: false },
  'fcv_hold:write':           { description: 'Write Friendly Calls & Visits reports and holds as the JotForm sync', requiresElevation: false },
  'fcv_hold:resolve':         { description: 'Resolve the JotForm sync\'s holds: match a name to a person, ignore it, or accept a date', requiresElevation: false },
  'fcv_submission:import':    { description: 'Import Friendly Calls & Visits reports kept before JotForm (a one-off load; no UI)', requiresElevation: false },
  'training:admin':           { description: 'Manage the list of volunteer trainings', requiresElevation: false },
  'drop_reason:admin':        { description: 'Manage the lists of member and volunteer drop reasons', requiresElevation: false },
  'position:admin':           { description: 'Manage the list of volunteer positions', requiresElevation: false },
  'sr:read':                  { description: 'Read service requests', requiresElevation: false },
  'sr:write':                 { description: 'Create/update/assign service requests', requiresElevation: false },
  'friend:read':              { description: 'Read Friendly Calls & Visits submissions', requiresElevation: false },
  'friend:read_note':         { description: 'See the notes on Friendly Calls & Visits submissions. Decided per report: the permission in any village the report involves', requiresElevation: false },
  'friend:write':             { description: 'Create/update Friendly Calls & Visits submissions', requiresElevation: false },
  'village:read':             { description: 'Read village properties/settings', requiresElevation: false },
  'village:write':            { description: 'Update village properties/settings', requiresElevation: false },
  'village:create':           { description: 'Create villages', requiresElevation: true },
  'user:admin':               { description: 'Manage users', requiresElevation: true },
  'grant:admin':              { description: 'Assign/revoke role grants', requiresElevation: true },
  'app:admin':                { description: 'Operations endpoints: config, jobs, export/import, privacy rules', requiresElevation: true },
}

const WILDCARD = '*'
const elevatable = new Set(
  Object.entries(catalog)
    .filter(([, v]) => v.requiresElevation)
    .map(([k]) => k)
)

module.exports = { catalog, WILDCARD, elevatable, keys: Object.keys(catalog) }
