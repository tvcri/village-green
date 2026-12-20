# Village Green — project guidance

## What this project is

Village Green serves **one customer** as **one deployment**. @csmig is the sole
developer. There is no fleet, no second install, no other team.

**This is not STIG Manager.** The two share a parent directory and a
Node/Express + MySQL + OIDC stack. Nothing else. Do not import STIG
Manager's assumptions — multi-deployment compatibility, fleet upgrade paths,
multi-developer coordination, hundreds of installs. Those are correct there
and actively wrong here. Reason about *this* deployment: the one snapshot
that exists is the one that is tested.

**This is not a licence to be sloppy.** Fewer deployments means fewer
*compatibility* constraints, not a lower correctness bar. Enforcement gaps
are defects to fix, tests are wanted, and review should be rigorous. What is
unwanted is effort spent on an environment that does not exist: hedging
migrations against other installs, fleet-safe rollout plans, or security
findings about inert scaffold.

User-facing PDFs (guides) go in `client/public/guides/`, linked via
`VG.Env.pathPrefix`. The API serves nothing at `/docs`; Swagger UI is at
`/api-docs`.

## Plans & specs go in `scratch/`

Superpowers artifacts — brainstorming specs, implementation plans, handoffs —
are written to **`scratch/superpowers/`**, never `docs/superpowers/`:

- Plans: `scratch/superpowers/plans/YYYY-MM-DD-<feature>.md`
- Specs: `scratch/superpowers/specs/YYYY-MM-DD-<topic>-design.md`

`scratch/` is gitignored working space. The superpowers skill defaults toward
`docs/`, so this needs deciding **before** the file is written, not corrected
after it is staged. `docs/superpowers/` is now gitignored as well, but five
legacy files there are already tracked — leave them; do not move or delete
them, and do not add new ones.

## Merge is deploy

A squash-merge to `main` is **in production within about a minute**: the merge
builds a container, Docker Hub fires an Azure webhook, and the app restarts on
the new image. There is no staging tier, no release train, no separate deploy
step to schedule or wait for.

Only merges that touch the image's inputs publish: `pub-docker.yml` filters on
`client/**`, `api/source/**`, `Dockerfile` and the workflow itself. A merge
that only touches `CLAUDE.md`, `test/`, `data/` or `docs/` builds nothing and
restarts nothing. If the Dockerfile ever copies a new path, add it to that
filter; a missing entry means a real change silently doesn't deploy.

Two consequences. **Merge date == production date** — when dating a feature's
go-live for reporting, the PR merge date is the answer. And **merging is the
risky moment**, not some later ceremony: a merged regression is live
immediately, which is why review happens before the merge rather than before a
release.

**Prod config is outside the merge.** A PR that adds a new `process.env.*`
read needs its App Service app setting in place at merge time. No test,
review or CI gate catches a missing one: PR #119 shipped with
`VG_GOOGLE_PLACES_REFERER` unset, and every Places lookup returned "No
matches". Any App Service config write (app settings, diagnostic settings,
health check path) **restarts the prod container**, so tell @csmig before
making one and batch changes into a single write.

**Dependabot PRs deploy too.** Merging one that touches `api/source` or
`client` restarts production like any other merge, even for a dev-only
package. Review it and wait for the checks to pass. Never enable auto-merge.

**Merge procedure** (when the user asks for a merge):
1. `git update-ref refs/archive/<branch> <branch>` **first**. Archive refs
   are local only, and `--delete-branch` deletes the local branch too.
2. `gh pr merge N --squash --delete-branch --subject "<PR title> (#N)" --body ""`.
   The squash message is one line; the PR body carries the prose.
3. `git checkout main && git pull --ff-only`.

Never `git merge` into local `main`.

## Interaction rules

**Questions are questions, not commands.** When the user asks a question — including "why", "how", "is this possible", "does X work" — answer it and stop. Do not make code changes, propose fixes, or begin implementation. The user will use imperative language ("fix", "change", "add", "update") when they want action.

**A named deliverable frames the conversation; it is not a work order.** "I
want a report for tomorrow" means discuss it. Draft, write files or publish
only on an explicit imperative ("build it", "give me a draft").

## Project board

The tvcri project board (<https://github.com/orgs/tvcri/projects/1>) is the
**system of record** for Village Green work. The team sets its sequence at a
weekly review run by the project manager. A card on the board is official, so
its Status must match reality.

- **Adding items:** when the user asks to add a draft issue ("add this to the
  board", "make a draft issue", or similar), use the **`/add-draft-issue`**
  slash command. Follow its titling, field triage and helper script; don't
  hand-write GraphQL. Bodies get a **bold** lead sentence, blank-line
  paragraphs and `-` bullets, never a wall of text. Show the body to the user
  before running the helper.
- **Keeping Status current:** when a session works a tracked item, move it
  along `Unrefined → Refining → Refined → Scheduled → In Progress → In Review
  → Done`. Set In Progress when work starts, In Review when the PR opens,
  and Done at merge, or when existing code is confirmed to cover the item.
  Don't invent Status changes for work with no card, and don't rename or
  reorder the Status options.
- **Refined means no remaining questions.** A card with any open question
  stays in Refining, whatever its priority, and nothing with open questions
  sits right of Refined. Urgency is Priority (P0 = this round's focus), never
  Status.
- **Some cards are real Issues, not drafts.** The helper's `--show` prints an
  empty body for them and can't edit it. Check the content `__typename`
  first and use `gh issue` for those; field moves through the helper still
  work.

`.claude/todo.md` is a **frozen pre-board backlog**. Don't add to it or treat
it as current. Items in it that have no card get raised with the user during
board cleanup.

## Database migrations & the fresh-install scaffold

`api/source/service/migrations/sql/current/10-vg-tables.sql` and
`20-vg-static.sql` are **generated** — never hand-edit them (and during a
merge conflict always `git checkout --ours`). They are how a fresh install
builds its schema, and the `test/api` harness boots off them too.

They are **not** regenerated automatically. After adding a migration:

1. Migrate a DB to head — see "Verifying a new migration" below.
2. Run `api/source/service/migrations/sql/generateSchema.sh --container
   [name]` (defaults to `village-green-orch-db-1`, or set
   `VG_SCHEMA_DB_CONTAINER`). The flag re-execs the script inside the
   container so `mysqldump` matches the server version. Any container name
   works, including the `test/api` stack's — set `VG_SCHEMA_DB_NAME` when the
   source database isn't named `vg`, e.g. `vg_test` for that harness.
3. Commit both regenerated files.

### Verifying a new migration

A new migration gets **two** runs before review, and both are agent work:

1. **The `test/api` harness.** It brings up its own MySQL (port 3307,
   database `vg_test`) and its own API from `test/api/docker-compose.yml`.
   Its scaffold marks `0001`–`00NN` executed, so a *new* migration runs its
   real `up()` there against fixture data. `npm run test:keep` leaves the DB
   container up afterward, so the scaffold can be regenerated from it. Run
   `docker compose -f test/api/docker-compose.yml down -v` first: a reused
   container with stale `_migrations` silently skips the migration.
2. **Production data.** Load the newest production dump into a side
   database in the orch container (see the next section) and call the
   migration's `up(pool)` on it. Check what it did: row counts, backfills,
   seeds and views, against what the spec expects. The harness's fixtures
   cannot tell you how the migration treats real rows. The same applies
   after an already-applied (unmerged) migration is edited in place: re-run
   it end to end on a fresh load, not just the edited statements.

**Never ask the user to restore a dump, restart an API, or migrate a stack
for migration work.** Both runs above are self-serve.

If the migration seeds **catalog rows**, also add its table(s) to
`static_data_tables` in `generateSchema.sh`. Otherwise the dump marks the
migration executed in `_migrations` while carrying none of its rows, and a
fresh install comes up with that catalog empty — how the 0013 role catalog
went missing until PR #69 (every `role_grant` insert hit
`fk_role_grant_role`). Per-install *data migrations* (e.g. 0013's
`role_grant` / `village_grant` backfill) stay out of the list: dumping them
would ship one deployment's rows to every other.

Any edited SQL string in `api/source` is run once before commit against a
database loaded from a recent production dump: a side database, or the
preview stack's. That covers app SELECTs, not just DDL; substitute
literal values for the binds. Never write dev-DB state into specs or plans.

**Scheduled jobs act as a task user.** A system-initiated write (a MySQL
EVENT) is audited under a real `user_data` row with `status: 'unavailable'`,
looked up by `taskName`, never by id. `user_data` can't go in
`static_data_tables`, so `generateSchema.sh` appends that seed INSERT by
hand. Keep it in step with the migration. **MySQL does not wrap an EVENT body
in a transaction:** write `START TRANSACTION`/`COMMIT` with an `EXIT HANDLER
… ROLLBACK; RESIGNAL`. Create DB objects that land in the dump using the
pool's collation (`utf8mb4_0900_ai_ci`).

### The preview stack

**"The preview stack"** is @csmig's name for a local Village Green that an
**agent starts on request**. It runs the current branch's working tree
against the newest production dump, so @csmig can click through a change.
Vite runs on 5199, the API on 14100 and mockOidc on 14180. @csmig signs in as
`manual` with the scope `village-green vg`. "Start the preview stack" and
"stop the preview stack" mean exactly this. It is not the playground, which
is the ngrok demo stack for other people.

**@csmig no longer keeps a dev API running** in a VS Code debug session
(since 2026-12): agentic work rarely needs line-by-line stepping. Don't assume
one is up and don't tell @csmig "your dev API needs a restart". Check what is
listening: STIG Manager often holds :8080, :64002 and :5173 here. Offer the
preview stack instead.

The agent that starts a preview stack owns it:

- Client edits hot-reload.
- API edits need the agent to restart the API, since there is no hot reload
  and migrations run only at startup.
- Stop it when asked by killing the pids (never `pkill -f`) and the database
  container, then confirm the ports are free.

The start recipe uses `scratch/e2e-spike/boot-prod-hub.mjs` against a
throwaway `mysql:8.4` container loaded with the newest dump. The views in
the dump need a `'vg'@'%'` user as their definer.

### The orch database container and production dumps

Terms: `village-green-orch-db-1` is one MySQL **server** (host port 60001;
root password from `docker exec village-green-orch-db-1 printenv
MYSQL_ROOT_PASSWORD`). **It is often stopped.** An agent may `docker start`
it when it needs a side database; leave `village-green-orch-auth-1` alone.
A throwaway `mysql:8.4` container loaded with a dump works just as well. The
server holds several **databases** (MySQL's word; also "schemas"):

- `vg` is the database the VS Code dev API used, back when one ran.
- `kc` is the dev Keycloak's database.
- `vg_*` side copies such as `vg_sep01` and `vg_mig_verify`.

Production `vg` dumps land in `~/vg-backups` every 15 minutes as
`vg_<date>_<time>.sql`, pulled by `pull-vg-backup.sh`. Use the newest
unless a specific point in time is needed. Its `_migrations` table shows
which migrations production has run. The dumps contain no `USE` statement,
so a dump loads under any database name.

- **Side databases are yours.** Create, load, migrate and drop them freely,
  without asking:
  ```bash
  C=village-green-orch-db-1; P=$(docker exec $C printenv MYSQL_ROOT_PASSWORD)
  docker exec $C mysql -uroot -p"$P" -e "DROP DATABASE IF EXISTS vg_mig_verify; CREATE DATABASE vg_mig_verify"
  docker exec -i $C mysql -uroot -p"$P" vg_mig_verify < "$(ls -t ~/vg-backups/vg_*.sql | head -1)"
  ```
  Then run the migration from `api/source` with a `mysql2/promise` pool on
  `127.0.0.1:60001`, database `vg_mig_verify`:
  `await require('./service/migrations/<file>').up(pool)`. Drop the side
  database when done.
- **You may also reload `vg` itself:** `yes |
  /home/csmig/dev/tvcri/vg-utils/mysql-dump/mysql-apply-dump <dumpfile>`.
  It drops and recreates the database named in the dump header. Nothing in
  `vg` is precious, since a new dump arrives every 15 minutes. If a dev API
  is running on it, it errors until restarted, so tell @csmig. For migration
  validation, use a side database instead.
- **Leave `kc` and the `kc_*` dumps alone.** Reloading them breaks dev
  login.
- **Agents never restart an API that @csmig started.** Nothing above needs
  it. A preview stack an agent started is the agent's to restart and stop.

## Service request statuses — the seven

`service_request.status` is **`varchar(50)`, not a MySQL enum**, and no
single file lists all seven values. Do not infer the vocabulary from any
list you happen to find — several deliberately-narrowed subsets exist and
each one looks authoritative on its own. The complete set is:

| Status | Written by | Notes |
|---|---|---|
| `Open` | derived | no volunteer assigned |
| `Confirmed` | derived | volunteer assigned |
| `Completed` | client | end state |
| `Unmatched` | scheduled event | end state |
| `Member cancelled` | client | end state |
| `Volunteer cancelled` | client | end state |
| `Hub cancelled` | client | end state |

**Seven values.** Some views roll the three cancels into a single
"Cancelled" bucket — that is a presentation choice, never the vocabulary.
`Open` and `Confirmed` are **never posted** —
`deriveStatus()` in `ServiceRequestService.js` computes them from
`volunteerPersonId`, which is why the OAS `status` enum lists only the four
client-writable values. `evt_auto_complete_service_requests` rewrites
in-flight rows to `Completed`/`Unmatched` the day after `serviceDate`.

**The narrowed subsets, and why each is narrow.** Reading one of these as
the vocabulary is a real mistake that has been made:

- `dbUtils.TERMINAL_SR_STATUSES` (`utils.js`) — **four**: excludes
  `Open`/`Confirmed` because they are still in flight and the auto-complete
  event rewrites them, making a report irreproducible; excludes
  `Hub cancelled` because those are treated as if the request never existed.
  This is a *metrics reporting* rule, **not** the status vocabulary.
- OAS `status` enum — **four**: the client-*writable* subset only.
- `CANCELLED_STATUSES` / `END_STATES` / `NON_NOTIFIABLE_STATUSES`
  (`ServiceRequestService.js`) — behavioral groupings, not vocabularies.
- `metricsView.js` `STATUS_ORDER` — the four terminal keys in camelCase;
  a `byStatus` payload structurally cannot carry `open`/`confirmed`.

**Consequence for dashboards:** any view that wants in-flight counts
(`Open`, `Confirmed`) cannot be built on `/village/metrics`. That endpoint
excludes them by design, and the exclusion is a considered reproducibility
rule — widening it is a decision to raise with the user, not a bug to fix.

## Service request dates & times

`service_request.serviceDate` (DATE) and the four TIME columns
(`startTime`, `finishTime`, `apptTime`, `returnTime`) are **wall-clock
civil values**, not instants. They pass through API and client as plain
strings (`YYYY-MM-DD`, `HH:MM:SS`). Never construct a JS `Date` from
them and never timezone-convert them — use the helpers in
`client/src/features/ServiceRequestList/lib/timeFields.js`.
`timesFlexible` records "no specific times" explicitly. `createdAt`
and other event timestamps remain UTC instants.

**Times are a Rides-only concept.** Of the `serviceName` values, only the
five `Ride: *` services have times; Errand, Home Help, and Tech Support
requests display no time inputs at all. `ServiceRequestCreateEdit.vue`
sets `timesFlexible: isRideService ? form.timesFlexible : true`, nulling
the TIME columns for every non-Ride. This hardcode is **correct, not a
bug** — a "complete" non-Ride request has no times and is not missing
anything. Do not flag it, and do not propose time inputs for non-Ride
services.

## Person name display

Inside running text (sentences, dialogs, toasts) a name reads
**"First Last"**; tables and labeled card fields keep **"Last, First"**
(exactly `person.fullName`, the stored generated column
`CONCAT_WS(', ', lastName, firstName, suffix)`: "Currie, Robert, Jr.").
Never string-unparse `fullName` to get the informal form. Serve
`displayName` alongside it: the stored "First Last Suffix" form ("Robert
Currie Jr."). Since 0027, `suffix` is its own column and no longer part of
`lastName`, so composing `firstName` + `lastName` drops it; don't. Mailing
labels compose from the name parts and include `suffix`. Emergency-contact
names are free-text and exempt.

## Who's who — coordinator vs volunteer vs member

Three distinct roles that are easy to conflate in user-facing copy. Getting
these wrong reads as a category error to the customer, and a grep won't
catch it.

- **Service coordinator** — enters and manages service requests. This is the
  person at the keyboard in any create/edit screen. Recorded as
  `service_request.createdUserId` (a `user_data` row), **not** as a person
  on the request. There are only ~12 of them across 8,600+ requests.
- **Volunteer** — *drives*. Assigned to a request as
  `volunteerPersonId`; sees ride details, never the entry form.
- **Member** — the person receiving the service. `memberPersonId`.

So: a coordinator *picks a destination*; a volunteer *drives to it*. Copy
about search results, form fields, or data entry says **coordinator**; copy
about what someone sees on the road says **volunteer**. Dual-role people
exist (member and volunteer both), which is why
[village role counts overlap by design].

**Volunteers are persons, and the vocabulary is simple.** A volunteer with no
village is just a **volunteer**. A volunteer with a village
(`person.villageId`) is a **village volunteer**, and one who belongs to a
circle can be called a **circle volunteer**. These describe belonging, not
different kinds of volunteer; don't coin more terms. Positions have their own
scope (Hub, village); a village position requires the volunteer's village or
an associate village. Associate villages are a VG invention, so when staff say
"volunteers from the village", read it as *eligible*: home village or an
associate village.

**Service requests are created and managed at the federation level.**
Coordinators are not attached to a local village — they handle requests
across all 13. Local coordination may be supported eventually; it is not
how it works today. Do not scope coordinator-facing features by "their"
village. Any village scoping derives from the **member on the request**,
never from who is logged in.

## UI vocabulary vs data vocabulary

Two terms deliberately differ between what the UI displays and what the
code/schema calls them. Both are **intentional — do not "fix" either by
renaming one side to match the other**, and when adding related code, keep
the split.

- **`town` → UI says "Municipality".** The `person.town` column,
  `TownResolutionService.js`, and `POST /op/geocode/town` all keep `town`.
  Every user-facing string says *Municipality*: the form label, the
  detail-card label, and the Member/Volunteer CSV + Google Sheets column
  header. Reason: the roster's municipalities include seven RI cities
  (Providence, Cranston, Warwick, Pawtucket, Newport, Woonsocket, Central
  Falls) alongside towns, and the value stored is Census's `BASENAME` — the
  name with its type suffix already removed. "Municipality" is the only term
  correct for both. The field is free-form and read-only in the UI; it is
  calculated from the person's address.
- **`federation` → UI says "Hub" or "TVCRI", depending on audience.** API
  vocabulary is unchanged. The display term is **three-way**, and picking
  between the two UI words is about who is being addressed:
  - `federation` — code, schema, API. Never user-facing.
  - **Hub** — when a village refers to the federation it belongs to. An
    inward, relational term: the hub this village is part of.
  - **TVCRI** — when the text addresses or describes the organization to
    outsiders, or reports on the organization as a whole. Advocacy copy,
    outreach, and org-wide report titles say TVCRI; to a civic leader or a
    funder the organization has a name, and "the Hub" is internal
    vocabulary leaking out.

  Getting this wrong is invisible to a grep for either word, so decide by
  audience whenever new user-facing text names the federation.

Because the UI term is unguessable from the code term, grepping the display
word finds only a handful of lines. Search the data term when tracing these
features end to end.

## API conventions

- **Transaction read-back:** a `retryOnDeadlock2` `transactionFn` returns
  only the new/affected id — never the fetched record. Helpers like
  `getServiceRequest()` run on a separate pool connection, so a read-back
  inside the open transaction returns `null` under REPEATABLE READ and
  serializes as an empty response body. The controller fetches after
  commit.
- **Always-include vs `?projection=`:** if a response field is
  structurally required by one specific consumer (e.g. bootstrap), include
  it unconditionally. Reserve opt-in projection params for fields that are
  genuinely expensive or genuinely optional across multiple callers.
- **`*Detail` projections query base tables** (`member`, `volunteer`),
  never the `active_*` views — detail pages are exactly where an admin
  looks up a dropped member or inactive volunteer, and the view's status
  filter makes that data silently vanish. `*Info` projections
  intentionally use the views.
- **`active_member`/`active_volunteer` are `SELECT *` views** and MySQL
  expands `*` at view-creation time. Any migration adding columns to
  `member` or `volunteer` must end with the corresponding
  `CREATE OR REPLACE VIEW active_... AS SELECT * FROM ...` or the new
  column reads as NULL through the view with no error.
- **`?projection=X` adds an optional root property named `X`.** It never
  reshapes or swaps the row schema (no `oneOf`). Fields already on the base
  row stay out of it.
- **Audit registry:** new columns on audited entity tables are captured
  automatically. A new column on a set-source table (`role_grant`, vettings,
  …), or a new table referencing an audited entity, must be declared, folded
  or listed in `relatedTables` in `service/audit/shapes.js`. Otherwise boot
  validation fails and the API serves 503.
- **`VG.Env`** is generated at startup and served as `GET /Env.js`
  (`getClientEnv()` in `bootstrap/client.js`). To expose a variable, add it
  in `utils/config.js` and then in the `getClientEnv()` template. It needs
  an API restart.

## RBAC permission naming

Permission keys are `object:verb[_qualifier]`, and the **object names the
table the data lives on**, not the service that enforces the check. The
qualifier is always singular: `read_financial`, `read_inactive`,
`read_sc_note` — never a plural.

`member:read_sc_note` was `person:read_confidential` until 0025. It gated
`member.scNotes` but was namespaced `person:*` because `PersonService`
enforces it on the `getPerson` member projection. Naming a permission after
its enforcement site rather than its data is how that mismatch happened;
don't repeat it.

`role_permission.permission` is a plain `varchar(100)` with **no FK to a
catalog table** — the catalog lives in code (`api/source/utils/permissions.js`)
and the DB stores only role→permission strings. So renaming a permission is a
one-line `UPDATE role_permission SET permission = ...` in a migration, plus
the catalog key and its call sites. Already-applied seeding migrations
(0013) are never edited; the new migration carries the change forward.

Admin holds the `'*'` wildcard (`WILDCARD` in `permissions.js`), which is
checked before specific keys. A new catalog key reaches Admin as soon as it
exists, so only narrower roles need a grant migration.

## MySQL / OAS traps

- `JSON_ARRAYAGG(DISTINCT ...)` is MariaDB-only; MySQL throws
  `ER_PARSE_ERROR`. Use `dbUtils.jsonArrayAggDistinct('col')`; it returns
  NULL (not `[]`) for zero rows — wrap in `COALESCE(..., JSON_ARRAY())`
  when the schema requires an array.
- Bare `TRUE`/`FALSE` inside `JSON_OBJECT(...)` serialize as JSON integers
  0/1 and fail OAS `boolean` validation. Fix: `CAST('true' AS JSON)` /
  `CAST('false' AS JSON)` per branch, or produce the value as a comparison
  expression. `CAST(<bool-expr> AS JSON)` does NOT fix it.
- Reason about driver behavior from **this app's pool**
  (`getPoolConfig()` in `api/source/service/utils.js`), never a bare
  mysql2 connection: the pool sets `decimalNumbers: true` (so `SUM()`
  returns a number — no CAST needed), a BIT(1)→boolean `typeCast` (the
  mysql CLI renders BIT as a non-printing byte — check with `HEX(col)`),
  `group_concat_max_len=10000000`, and `timezone: 'Z'`.
- `coerceTypes: false` in middlewares.js affects **request bodies only**.
  Path/query params with typed schemas are always coerced by
  express-openapi-validator — never write `=== 'true'`-style string
  comparisons for them in controllers.
- `JSON_EXTRACT(col, '$.id') = ?` bound to a **string** matches zero rows,
  silently (`vgCall` ids are strings). Bind `Number(id)`, and confirm that a
  positive case counts a real row before trusting a negative assertion.
- OAS 3.0 `nullable: true` does **not** let NULL pass an `enum`; add `null`
  as a literal enum member. This bites every new nullable enum column, since
  old rows are NULL.
