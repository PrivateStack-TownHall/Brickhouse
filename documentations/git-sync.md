# Git sync and Progress & Review

Use [Progress & Review](http://localhost:5077/#/progress) to inspect the Git history saved in the active database. The page shows the database name and the most recent sync time for the selected repositories.

## Choose the right action

| Action | What happens |
|---|---|
| Open Progress & Review or return to its browser tab | Brickhouse checks the active registry for a newer revision. |
| **Refresh data** | Reads the registry again, preserving the project and period filters. This works without contacting GitHub. |
| **Sync now** | Fetches Git data for every configured integration with matching repositories and saves successful results. |
| **Settings → Integrations → Sync GitHub data** | Runs a sync for one account or organization and displays its report. |
| **Repository detail → Sync GitHub** | Updates one GitHub repository. |

If a refresh fails, the dashboard keeps the data already displayed and shows an error. A profile change requires a browser reload. If a write failed or another tab changed the revision, export pending edits before reloading.

## Connect an account

1. Register each repository with its HTTPS URL and primary branch. Check the owner in the URL, especially after a transfer or rename.
2. Open **Settings → Integrations**. Add an entry for each organization or user. For GitHub, enter the owner as the namespace and use `https://api.github.com` for GitHub.com.
3. Put the read token in `applications/client/.env.local` or `applications/client/.env`. The local API reads both files and gives `.env.local` priority. A namespace-specific token takes precedence over the provider default.
4. Choose **Check .env** and **Test connection**. Confirm that the integration lists the expected number of matching repositories. The token check displays a masked value.

For example, `PrivateStack-TownHall` uses `BRICKHOUSE_GITHUB_TOKEN_PRIVATESTACK_TOWNHALL`. The provider-wide fallback is `BRICKHOUSE_GITHUB_TOKEN`. Keep tokens out of registry records, screenshots and Git.

## Read the results

The sync requests up to 500 recent commits from the primary branch of each matched repository. GitHub also supplies repository metadata, branches and pull requests in all states. Each list uses pages of up to 100 items.

| Record | Identity and display |
|---|---|
| Commit | Repository and SHA. A repeated sync updates a matching commit. The same SHA in two different repositories counts once in each. |
| Branch | Repository and branch name. The last commit date comes from the matching SHA or a saved date for that branch head. A dash indicates that the date is unavailable. |
| Pull request | Repository and PR number. The dashboard distinguishes open, merged and closed PRs. |

**All recorded** includes the full history saved in Brickhouse. Select a project to narrow the repository list, then choose a repository to filter every tab by its ID. This avoids partial matches in branch names. Changing these filters clears the table searches. **Sync now** still updates all configured repositories.

A period filter limits commits by commit date and PRs by opening date. Branches reflect the latest saved list. The **Last 1 Year** option covers 365 days. Overview groups that period by month.

For a shared repository, each linked project can show the same commits. Use **By Repository** to reconcile the dashboard total. A successful sync with zero new commits can still update branch heads and PR statuses.

## Resolve incomplete results

- **No matching repositories** — compare the integration namespace, provider and host with the repository URL.
- **HTTP 403 or 429** — check the report for a quota reset time. If quota remains, verify repository access and token permissions.
- **Partial sync** — open the affected repository from the warning in Progress & Review. Brickhouse retains prior branch or PR lists when their replacement is incomplete. The successful commit updates can still be saved.
- **Repository moved** — the API reports redirects without forwarding credentials. Confirm the new owner and repository, then edit the existing record to preserve its ID and links. Run **Sync now** again.
- **Unexpected totals** — select **All projects** and **All recorded**. In **By Repository**, search by name, ID or owner and check **Last Git sync** for each row. The banner shows the latest timestamp across the selection. Progress & Review only displays recorded data.

For a local fallback, the Git sync writes to the selected database. See [backup and fallback](backup-and-fallback.md) before replacing the local copy.
