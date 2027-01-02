# Brickhouse architecture

The React client runs on port 5077 in `applications/client/`. Vite forwards `/api/` to Express on port 5078 for both database profiles. The [database guide](database.md) describes the registry files, workbook import and recovery steps.

## Pages

| Group | Page | Highlights |
|---|---|---|
| Workspace | Overview | Summary cards, lifecycle donut, Git commit activity chart (7, 30, 90 or 365 days), recently updated applications, Quick Access, Registry Health |
| Registry | Applications | Lifecycle summary, filters, table, 4-step Create/Edit wizard, tabbed detail (Overview, Repositories, APIs & Services, Technology Stack, Infrastructure, Deployments, Activity) |
| | Repositories | Provider and visibility summary, 3-step wizard, detail with apps, components and deployments |
| | Components | Layer and type summary, 3-step wizard (parent app, repos, techs with version, infra, APIs, dependencies) |
| | Deployments | Environment tabs, 3-step wizard and manually maintained deployment status |
| Services | APIs & Services | Provider vs. consumer, 3-step wizard, endpoint management (GET/POST/PUT/PATCH/DELETE) |
| Catalog | Technology Stack | Master catalog. Unused entries stay listed. Detail shows usage and version by usage |
| | Infrastructure | Full-width resource catalog with clickable provider counts above the filters |
| Visualization | Architecture Map | Ecosystem, Application, Infrastructure and Dependency views with zoom, search, filters and node details |
| Management | Progress & Review | All recorded activity by default, project and repository summaries, contributors, branches and pull requests. See [Git sync](git-sync.md) for refresh behavior and period filters. |
| | Activity Log | Append-only log of registry changes with date, type, resource and application filters |
| | Notifications | Filter by date, type and status. Select notifications for bulk read, unread and delete actions. |
| | Images | Inspect application logos, including bundled assets, uploads and external URLs |
| | Data Management | Data overview, datasets, entities, relationships, data-quality checks, change history, **backup / restore / reset** |
| | Settings | General settings, appearance, date and time formats, company profiles, registry options, Git integrations and system information |

## UI building blocks

| Component | Used for |
|---|---|
| `components/data/DataView` | Responsive catalog filters, table and grid views, sorting and pagination |
| `components/tables/FilterBar` | Search and clear actions, dropdowns, dates and view controls |
| `components/data/EntityCard` | Grid card for any record (avatar, title, status, ID chip, description, tags, meta, actions) |
| `components/tables/Table`, `TableFooter`, `DataTable` | Tables with sorting and "Rows per page" |
| `components/tables/RowActions` + `common/ActionMenu` | View (eye) + "…" menu with View / Edit / Delete, in tables and on cards |
| `common/StatCard` (`lg` / `md`), `SummaryCards`, `Trend`, `BrickPattern` | Metric tiles with trend line and the brick corner |
| `common/SectionCard` | Card header with orange icon, serif title, subtitle, actions |
| `common/Avatar`, `IdChip`, `SelectMenu`, `QuickLinkGrid`, `MetricList`, `ProgressBar`, `charts/StackedBar` | Shared controls, visual indicators and navigation |

## Source layout

```
applications/client/src/
  app/            App.jsx (providers), routes.jsx (hash router, breadcrumbs via route handles)
  components/     layout/ common/ forms/ tables/ charts/ dialogs/ badges/  (shared UI)
  features/       one folder per page / module
  hooks/          useRegistry (dataset context), useToast, useFormat, useFilters, useDeleteRecord
  services/       business logic, no React:
    schema.js                 entities, relationship collections, foreign keys, canonical values
    seed.js                   imports the JSON registry for static builds
    storage.service.js        Browser storage, disk loading, migrations and reset
    id-generator.service.js   PREFIX-001 IDs from persistent counters
    activity.service.js       Activity Log writer
    validation.service.js     record validation, data-quality scan, backup validation
    registry.service.js       create / update / delete, junction sync, dependency checks
    query.service.js          read-side lookups and relationship traversal
    export.service.js / import.service.js   backup and validated restore
    git-analytics.service.js  Commit summaries and generated fallback metrics
    git-integrations.service.js  Provider connections, sync and snapshot updates
  helpers/index.js  formatting helpers
  utils/options.js  select options built from registry records
applications/server/
  api.js          Express startup and shutdown
  config/         PostgreSQL profiles and Sequelize CLI configuration
  models/         Model definitions generated from the registry schema
  migrations/     Registry schema, foreign keys and notification storage
  seeders/        Import the JSON registry into empty tables
  routes/         Health, registry, notifications, Git and Swagger endpoints
  openapi/        OpenAPI operations and registry schemas
  controllers/    Request and response handling
  services/       Registry transactions, notification updates and Git requests
  middlewares/    Local access rules and error responses
  helpers/        Schema SQL, import verification and Git utilities
  database/       Original JSON seed for import and static builds
  scripts/        Verification, rollback checks, workbook importer and tests
```

## Runtime flow

1. `main.jsx` mounts the registry, notification and toast providers. The hash router resolves paths such as `#/applications/APP-001` without a server rewrite.
2. `RegistryProvider` loads browser storage, then checks `GET /api/db/registry` in HTTP mode. The UI waits for this check before mounting the editable pages. A successful response supplies the active dataset and the first snapshot for the tab.
3. Registry mutations call `run(serviceFn, ...args)`. The service returns a new dataset and a result. Restore and reset use `replaceDataset`. The provider updates the UI and browser storage, then queues a versioned API write in Vite dev and preview.
4. The registry controller passes `POST /api/db/registry` to `RegistryService`. A Sequelize transaction locks the settings row, checks the revision and writes the changed collections with parameterized PostgreSQL queries. A stale revision returns HTTP 409. Export pending edits before reloading. The Git proxy handles `/api/git/env-status` and `/api/git/proxy` using credentials from the client environment. Static builds use browser storage and direct provider requests.

The notification provider reads and updates `/api/notifications` separately from the registry. The first Neon session in each browser origin imports the legacy `brickhouse.notifications.v1` snapshot. Static builds retain browser storage.

## Data integrity

- IDs use `PREFIX-001` and never change. A new record takes the **lowest free number**, so a deleted
  ID is given out again and numbering never skips (delete APP-041 and the next application is APP-041
  again). Exceptions are **API** IDs, which the registry workbook locks ("never reuse"), and the
  append-only Activity Log. The policy lives in `LOCKED_ID_PREFIXES` in `services/schema.js`.
  IDs are never derived from array length.
- Deleting is blocked while a record is still referenced through a required foreign key (for example
  an application that still has components). The dialog lists the dependents. Junction links and
  optional references are unlinked in the same step, after confirmation.
- Unlinking a relationship from a detail page removes the link immediately and keeps both records.
- The Activity Log tracks registry edits, relationship changes, Git syncs, backups, restores and resets.
- Restore checks the backup structure, schema version and references before confirmation. Reset and restore follow the [recovery flow](database.md#backup-restore-and-reset).
