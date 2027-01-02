# Brickhouse database

## PostgreSQL

The Express API uses database `brickhouse` and schema `brickhouse`. The primary database runs on Neon in AWS Singapore. The independent fallback runs on localhost port 1000. Both use PostgreSQL 17.

From `applications/server/`, run `npm ci`. Create the database first and set `DATABASE_URL` in the ignored profile files using `.env.example` as a template. Use a Neon connection string in `.env.neon` and a local connection string in `.env.local`. Keep database credentials in the server directory.

| Operation | Neon | Local |
|---|---|---|
| Initial JSON import | `npm run migrate` | `npm run migrate:local` |
| Compare with JSON | `npm run verify` | `npm run verify:local` |
| Check writes with rollback | `npm run check` | `npm run check:local` |
| Start API | `npm start` (5078) | `npm run start:local` (5078) |
| Start Vite in applications/client | `npm run dev` (5077) | `npm run dev` (5077) |

### Sequelize CLI

From `applications/server/`, run `npm run db:status` to inspect local migration status. The commands `npm run db:migrate` and `npm run db:seed` use the local profile. To target Neon explicitly, use `npx sequelize-cli db:migrate --env neon` and `npx sequelize-cli db:seed:all --env neon`.

The CLI tracks migrations and seeders in the public schema. The initial migration checks an existing registry or creates its 28 tables. The second adds `brickhouse.notifications` as table 29. Run both CLI migrations before starting the API. The seeder imports only into empty tables and verifies the JSON values. Automatic undo is disabled because these tables can contain user data.

### Registry import and verification

Migration reads the JSON files in `applications/server/database/`, creates a fresh schema and verifies every source field and array position before commit. An existing schema is checked without overwriting changes. Verification reports differences once the live registry diverges from the seed. Switching profiles requires restarting the server and reloading the browser. Changes stay in the selected database.

The 25 record tables store each row as JSONB with a position column and generated columns for IDs, references and selected fields. The 13 link tables provide 26 foreign keys. Nine direct references bring the total to 35. The remaining three tables hold categories, settings and ID sequences. Settings also tracks schema version, revision and registry metadata. Table names use snake case, for example `brickhouse.application_repositories`.

Static builds embed the JSON snapshot at build time and save changes in the browser.

## Registry snapshot

The checked-in schema v2 registry has 30 JSON files. The registry API handles 12 entity collections, 13 relationship collections and three objects for categories, settings and ID sequences. The schema version is read separately.

### Notifications

See [Notifications](notifications.md) for browser inbox import, backup receipts and bulk actions. Each browser profile and origin has its own legacy inbox.

Notifications are stored separately from registry JSON exports. To initialize an empty local inbox from Neon, run `npm run notifications:copy` in the server directory. For a full database copy, follow [Backup and local fallback](backup-and-fallback.md).

| Entity | Records | Entity | Records |
|---|---:|---|---:|
| Companies | 7 | Deployments | 1 |
| Applications | 43 | Reviews | 0 |
| Repositories | 34 | Commits | 1,690 |
| Components | 6 | Technologies | 39 |
| APIs | 12 | Infrastructure resources | 2 |
| Endpoints | 0 | Activities | 18 |

The snapshot contains 1,852 entity records and 114 relationship rows, for 1,966 records in Data Management. The UI counts the 18 activities separately from the 1,834 other entities. These counts describe the checked-in files and change as the registry is edited.

## Backup, restore and reset

- In **Data Management**, choose **Download Backup** to export the registry, settings, activity history and ID sequences as a single JSON file. Notification read state and credentials stay outside the backup.
- Use **Choose Backup File** to preview a restore. Schema v2 requires all current collections and objects. The app checks record structure and references, shows errors and warnings, and requires `RESTORE` before replacing the data.
- **Reset** requires `RESET`. In Vite dev and preview it uses the first successfully loaded registry snapshot in the current tab. A reload keeps the snapshot. A new tab can start with a different snapshot. Static builds use the bundled seed.
- In Vite dev and preview, a restore or reset updates the selected PostgreSQL database. The app reconstructs the most recent backup and restore details from the saved activity log on reload.

## Workbook import

The original seed came from `VSG_Repository_Registry_Git_Activity_CLEAN.xlsx`. The workbook contained 40 applications, 32 GitHub repositories, 12 APIs, six components and 23 commits. Subsequent registry edits and Git syncs account for the current snapshot.

The importer updates the JSON seed. Use JSON Restore with its output to replace an existing PostgreSQL registry. Download a backup of the current registry before re-importing. Run these commands from the repository root.

```bash
pip install openpyxl
python3 applications/server/scripts/import_workbook.py path/to/workbook.xlsx --backup brickhouse-import-backup.json
```

The importer checks repository counts against the workbook's OVERVIEW sheet and replaces the registry files, including settings and activity history. It preserves the technology catalog. The optional `--backup` file contains the newly imported data.

### How the workbook maps to BRICKHOUSE

| Workbook | BRICKHOUSE |
|---|---|
| Registry ID (MAIN-01, APP-WEB-01, API-01, ECO-01, TPL-01, …) | Application `code`, unchanged (BRICKHOUSE IDs are APP-001 …) |
| Category (Main Applications, Learning & Experimental, …) | Application category |
| API-01 … API-12 | API records API-001 … API-012 (same number, same order, `code` = API-01 …) + an application of the same name that provides it, tagged with its core (Commerce / Operations / Rental Core) |
| Supporting UI repositories UI-01 … UI-05 | UI components of the matching API application that **consume** the API. They are never stored as the API repository |
| GitHub Repository / URL / Default Branch / Repository Role | Repository (+ `role` on the application→repository link) |
| Access Status | Repository `accessStatus` (accessible / inaccessible) |
| "Not provided" / "Not supplied" repositories | No repository record. The application description says the repository was not supplied |
| Git Activity rows | `core/git-commits.json` (recorded commits; prefix GC) |

### Import defaults
- Lifecycle: every application starts as `development`.
- Ownership: only name-evident projects are mapped (Orange LMS, Orange Kode Company Profile and
  Orange Scrolls → Orange Kode; Sadino Technology Company Profile → Sadino Technology;
  Sekolah Stack, Protein Shack and Cookiefy → their companies). All others are assigned to Orange
  Kode and tagged `owner-to-confirm`. Search for that tag in Applications.
- Repository visibility is `unknown`, language is empty, and API protocol/auth default to REST / None.

## Layout

```
core/        entity records (companies, applications, repositories, components, apis,
             endpoints, deployments, reviews, commits)
catalog/     master catalogs (technologies, infrastructure) and option lists (categories)
relationships/  junction collections – the only place many-to-many links live
system/      activities, settings, schema-version, id-sequences, notifications
```

## Rules

- Every record has a stable `PREFIX-001` ID. A new record takes the lowest free number for its
  prefix, so IDs freed by a delete are reused and numbering has no gaps. API and Activity IDs are
  never reused (see `LOCKED_ID_PREFIXES`). `system/id-sequences.json` records the highest number
  issued per prefix.
- Entities never embed relationship arrays. Direct, single-valued foreign keys stay on the record:
  `applications.ownerId`, `components.applicationId`, `endpoints.apiId`,
  and the repository reference on each commit and review.
- A deployment can reference an application, component, repository and infrastructure directly.
- Technology **version and role** live on the relationship record, never on the catalog entry.
- Lifecycle values are canonical lowercase: `planning, development, testing, active, maintenance, archived`.
- Schema v2 (current) added `commits` and `repositories.accessStatus`. Stored v1 data is migrated
  automatically, and existing records are kept.

## Relationship collections

| File | Prefix | Meaning |
|---|---|---|
| application-repositories.json | AR | Application uses repository (`role`) |
| application-components.json | ACU | Application uses a **shared** component owned by another application. A component's own parent is `components.applicationId`, so this file never duplicates it. |
| component-repositories.json | CR | Component source lives in repository (`path` optional) |
| component-technologies.json | CT | Component uses technology (`role`, `version`) |
| component-infrastructure.json | CI | Component uses infrastructure resource (`resourceName`) |
| component-services.json | CS | Component → component dependency (`relationshipType`: depends_on, calls, publishes_to, extends) |
| application-apis.json | AA | Application **provides** API (one provider per API) |
| api-consumers.json | AC | API **consumed by** application |
| component-deployments.json | CD | Additional component included in a deployment (e.g. a bundled shared library). The primary component is `deployments.componentId`. |

### Documented extensions

Added because the specification's wizards capture these links and they need a normalized home:

| File | Prefix | Why |
|---|---|---|
| component-apis.json | CA | "Component provides or consumes APIs" (`role`: provider / consumer) |
| api-infrastructure.json | PI | Infrastructure selected in the Add API & Service wizard |
| application-technologies.json | AT | Technology choices in Create Application → Technical Details (`role`, `version`) |
| application-infrastructure.json | AI | Infrastructure linked directly in Create Application → Relations |

Extra record fields beyond the spec's examples (e.g. `applications.architecture`,
`apis.serviceType`, `deployments.name`) hold values entered in the wizards.

## Git snapshots

`core/git-commits.json` stores each commit's repository, SHA, message, URL and timestamp. Provider syncs can also include the author. Deleting a repository removes its commits.

GitHub sync saves branches and pull requests on each repository record. Progress & Review uses recorded data when commits or branch and PR lists exist. Missing details remain unavailable. Sample activity appears only when there is no recorded Git data. See [Git sync and Progress & Review](git-sync.md) for the dashboard rules.

## Reviews

`core/reviews.json` (prefix `REV`) is reserved for optional review snapshots. Progress & Review reads its Git data from the repository and commit collections.
