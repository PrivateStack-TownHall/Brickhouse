# BRICKHOUSE – Application Registry

Brickhouse tracks VSG Group applications, their owners, repositories, components, APIs, technologies, infrastructure and deployments. Use the registry to inspect dependencies, review Git activity and manage the local inventory.

## Run locally

Install Node.js 24 and run these commands from the repository root.

```bash
cd applications/client
npm ci
npm run dev
```

Open [Brickhouse](http://localhost:5173/) or go directly to [an application](http://localhost:5173/#/applications/APP-001). Vite prints the actual address if port 5173 is occupied. Run npm commands from `applications/client/`.

## Build and preview

| Command | Result |
|---|---|
| `npm run build` | Static site in `dist/` |
| `npm run preview` | Serve the standard build locally with JSON persistence and the Git proxy |
| `npm run build:single` | Open `dist-single/index.html` directly from disk |

The client uses React 19, React Router, Vite, Bootstrap and Recharts. Hash routing works on static hosts and with the single-file build.

## Project structure

- `applications/client/` contains the React app, static assets and logo checks.
- `applications/server/` contains the JSON registry, Vite middleware, workbook importer and integration tests.
- `documentations/` contains the [architecture and page guide](documentations/architecture.md) and [database and workbook guide](documentations/database.md).

## Data

Vite dev and preview save changes to `applications/server/database/` through `/api/db/registry` and to browser Local Storage. A static deployment uses browser storage and the JSON snapshot embedded at build time.

Use **Data Management** to export a backup before replacing the registry. In Vite dev and preview, Reset restores the first snapshot loaded in the current tab. Static builds reset to the bundled snapshot. See [backup, restore and reset](documentations/database.md#backup-restore-and-reset).

## Dashboard data

Overview and Progress & Review use the saved commit history. GitHub sync can also capture branches and pull requests. The dashboard can generate illustrative values for missing branch, pull request and author data. See [Git snapshots](documentations/database.md#git-snapshots) for details.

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
Choose **Sync commits** on the integration card. Tokens entered in the UI stay in memory until you leave the page or reload. The sync reads up to **500 recent primary-branch commits per matching repository**. Repeated syncs update matching SHAs and report individual failures. Existing commits remain available when a request fails or an integration is removed.

## Checks

Run these checks from the repository root after installing the client dependencies. The persistence tests use temporary copies of the registry.

```bash
node --test applications/server/scripts/test-git-integrations.mjs applications/server/scripts/test-json-persistence.mjs
node applications/client/scripts/test-application-logos.mjs
```
