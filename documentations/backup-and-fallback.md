# Backup and local fallback

Brickhouse runs the frontend on port 5077 and the API on port 5078. The API selects one database at startup. Neon Singapore is the primary profile and PostgreSQL on localhost:1000 is the manual fallback. Each database keeps its own changes until a deliberate copy.

## Switch profiles

Stop the running API, then run the appropriate command from `applications/server/`. Keep the frontend on port 5077 and reload the browser after the switch.

| Profile | Command | Expected registry response |
|---|---|---|
| Neon | `npm start` | `Neon Singapore`, revision beginning with `neon-` |
| Local | `npm run start:local` | `PostgreSQL localhost:1000`, revision beginning with `local-` |

Check the [registry through Vite](http://localhost:5077/api/db/registry) and the [inbox](http://localhost:5077/api/notifications). The inbox should report the same profile. The [health endpoint](http://localhost:5078/api/health) checks database access.

## Choose a backup

**Data Management → Download Backup** exports registry JSON, including relationships, Git history, settings and the activity log. Use a PostgreSQL dump for a complete copy that also includes notifications, dismissals and read timestamps. Keep credentials in the ignored server profile files.

## Copy Neon to localhost once

The following procedure uses PostgreSQL 17 tools from `applications/server/`. Run it during a quiet period with the API stopped. Check both profiles and reconcile any local edits worth keeping before replacing local data. Both databases must have the same migrations and the 29 tables described in the [database guide](database.md).

1. Create a fresh directory under `backups/`. Use the host, port and user from each profile, with a PostgreSQL password file or interactive prompt. Replace the uppercase placeholders with the corresponding values. Use a TLS connection for Neon.

   ```powershell
   $folder = (New-Item -ItemType Directory -Path "backups/brickhouse-$(Get-Date -Format yyyyMMdd-HHmmss)").FullName
   pg_dump -h localhost -p 1000 -U LOCAL_USER -d brickhouse -Fc -f "$folder/local-before.dump"
   if ($LASTEXITCODE -ne 0) { throw 'Local backup failed' }
   pg_dump -h NEON_HOST -p 5432 -U NEON_USER -d brickhouse -Fc -f "$folder/neon-before.dump"
   if ($LASTEXITCODE -ne 0) { throw 'Neon backup failed' }
   pg_restore -l "$folder/local-before.dump"
   pg_restore -l "$folder/neon-before.dump"
   ```

   Check each command's exit status before continuing. Both archives should contain all 29 `brickhouse` table data entries, including `notifications`. Retain the local archive for recovery.

2. Extract only the data from the Neon archive. This keeps the local schema and avoids importing provider-specific column settings. Use the local connection for the remaining commands.

   ```powershell
   pg_restore --data-only --schema=brickhouse --no-owner --no-acl -f "$folder/neon-data.sql" "$folder/neon-before.dump"
   if ($LASTEXITCODE -ne 0) { throw 'Data extraction failed' }
   ```

3. In a local PostgreSQL transaction, truncate the 29 `brickhouse` tables together and load the extracted SQL. The following script lists the actual tables, checks the target and uses one transaction. Run it from the same PowerShell session.

   ```powershell
   $localDb = @('-X', '-h', 'localhost', '-p', '1000', '-U', 'LOCAL_USER', '-d', 'brickhouse', '-v', 'ON_ERROR_STOP=1')
   $tables = psql @localDb -At -c "SELECT format('%I.%I', schemaname, tablename) FROM pg_tables WHERE schemaname='brickhouse' ORDER BY tablename"
   if ($LASTEXITCODE -ne 0 -or $tables.Count -ne 29 -or $tables -notcontains 'brickhouse.notifications') { throw 'Check local schema' }
   $truncate = 'TRUNCATE ' + ($tables -join ', ') + ';'
   psql @localDb --single-transaction -c $truncate -f "$folder/neon-data.sql"
   if ($LASTEXITCODE -ne 0) { throw 'Local restore failed' }
   ```

   PostgreSQL rolls back the transaction on a restore error. The copy replaces local records, including the inbox. The local migration history remains in the public schema.

## Verify the result

Compare the two databases using the same time zone and UTF-8 encoding. Check every table's row count and all column values, including JSONB, positions, notification state and relationship IDs. Compare the 35 validated foreign keys by definition. The numeric revision should match immediately after copying.

For a registry comparison, run this read-only check in `applications/server/` with both profiles configured.

```js
import { isDeepStrictEqual } from 'node:util';
import { Sequelize } from 'sequelize';
import config from './config/database.cjs';
import { RegistryService, validate } from './services/registry.service.js';

const profiles = ['neon', 'local'];
const databases = profiles.map(profile => new Sequelize(config(profile).options));
try {
  const records = await Promise.all(databases.map((db, i) => new RegistryService(db, profiles[i]).read()));
  const [neon, local] = records;
  records.forEach(record => validate(record.dataset));
  const keys = new Set([...Object.keys(neon.dataset), ...Object.keys(local.dataset)]);
  const differences = [...keys].filter(key => !isDeepStrictEqual(neon.dataset[key], local.dataset[key]));
  const inboxes = await Promise.all(databases.map(db => db.query(
    'SELECT to_jsonb(n) AS row FROM brickhouse.notifications n ORDER BY id COLLATE "C"',
  )));
  if (!isDeepStrictEqual(inboxes[0][0], inboxes[1][0])) differences.push('notifications');
  console.log(neon.revision, local.revision);
  if (differences.length) {
    console.error('Different collections', differences.join(', '));
    process.exitCode = 1;
  } else {
    console.log('Registry and notifications match');
  }
} finally {
  await Promise.all(databases.map(db => db.close()));
}
```

Run the snippet as an ES module from the server directory. A difference returns exit code 1 and lists the affected collections without printing their contents. Then start the local profile and review application cards, logos, links and **Progress & Review**. Return to Neon with `npm start` and reload. Compare any edits made during fallback before the next copy.
