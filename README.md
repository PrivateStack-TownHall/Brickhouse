# BRICKHOUSE – Application Registry

Brickhouse tracks VSG Group applications, their owners, repositories, components, APIs, technologies, infrastructure and deployments. Use the registry to inspect dependencies, review Git activity and manage the local inventory.

## Run locally

Use Node.js 24. Configure the server profiles as described in the [PostgreSQL guide](documentations/database.md#postgresql). Start the API from the repository root.

```bash
cd applications/server
npm ci
npm start
```

The API listens on 127.0.0.1 port 5078 for either database. To switch from Neon to PostgreSQL on localhost:1000, stop the API and run `npm run start:local` in the server directory. To return to Neon, stop it and run `npm start`. Reload the browser after switching. Start the client in a second terminal from the repository root.

```bash
cd applications/client
npm ci
npm run dev
```

Open [Brickhouse](http://localhost:5077/) or go directly to [an application](http://localhost:5077/#/applications/APP-001). Vite requires port 5077 for both profiles. Run npm commands from `applications/client/`.

## API documentation

With the API running, open [Swagger UI](http://127.0.0.1:5078/api/docs/) or download the [OpenAPI specification](http://127.0.0.1:5078/api/openapi.json). Swagger UI uses the active server profile. The registry POST replaces the full snapshot. Its example uses an invalid revision, so it returns HTTP 409 without saving changes.

## Build and preview

| Command | Result |
|---|---|
| `npm run build` | Static site in `dist/` |
| `npm run preview` | Serve the standard build locally with the PostgreSQL API and Git proxy |
| `npm run build:single` | Open `dist-single/index.html` directly from disk |

The client uses React 19, React Router, Vite, Bootstrap and Recharts. Hash routing works on static hosts and with the single-file build.

## Project structure

- `applications/client/` contains the React app, static assets and logo checks.
- `applications/server/` contains the Express API, Sequelize PostgreSQL models, CLI migrations and seeders, JSON source files and integration tests.
- `documentations/` contains the [architecture and page guide](documentations/architecture.md) and [database and workbook guide](documentations/database.md).
- For day-to-day operations, see [Git sync and Progress & Review](documentations/git-sync.md), [Notifications](documentations/notifications.md) and [Backup and local fallback](documentations/backup-and-fallback.md).

## Data

Vite dev and preview forward `/api/` requests to the local Express API. Registry changes are saved in the selected PostgreSQL database and cached in browser Local Storage. Neon and the local database are independent after import. A static deployment uses browser storage and the JSON snapshot embedded at build time.

Use **Data Management** to export a backup before replacing the registry. In Vite dev and preview, Reset restores the first snapshot loaded in the current tab. Static builds reset to the bundled snapshot. See [backup, restore and reset](documentations/database.md#backup-restore-and-reset).

## Dashboard data

Overview and Progress & Review use the saved Git history. GitHub sync also captures branches and pull requests. **Refresh data** reads the active database and **Sync now** contacts the configured providers. See [Git sync and Progress & Review](documentations/git-sync.md) for period filters, missing dates and partial results.

Deployment and infrastructure status comes from the registry.

## Git integrations

Open **Settings → Integrations → Add integration**. Give each account or organization its own
name, provider, namespace and API URL. You can add two or more entries for the same provider.
Existing provider configurations are retained when loading older registry data or backups.

Repositories must already be registered with a matching provider, HTTPS repository URL and
organization/user/group path. GitLab subgroups and self-hosted GitLab or GitHub Enterprise are
supported; self-hosted APIs must permit browser CORS access. Bitbucket uses the Cloud API.

For the local Git proxy, copy `.env.example` to `.env.local` in `applications/client/` and set the appropriate provider token. The proxy also reads `.env`. Use **Check .env** in Integrations to verify token availability.

Public repositories can sync without a token. Private repositories require a token with read access:
[GitHub Contents (read)](https://docs.github.com/en/rest/commits/commits),
[GitLab read_api](https://docs.gitlab.com/api/rest/authentication/), or
[Bitbucket repository read access](https://developer.atlassian.com/cloud/bitbucket/rest/api-group-commits/).
Choose **Sync GitHub data** or **Sync commits** on the integration card. The sync reads up to **500 recent primary-branch commits per matching repository**. Repeated syncs update matching SHAs and report individual failures. Existing commits remain available when a request fails or an integration is removed.

## Checks

Run these checks from the repository root after installing the client dependencies. The persistence tests use temporary copies of the registry.

```bash
node --test applications/server/scripts/test-git-integrations.mjs applications/server/scripts/test-json-persistence.mjs
node applications/client/scripts/test-application-logos.mjs
```
