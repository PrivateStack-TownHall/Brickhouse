# Notifications

The [Notifications page](http://localhost:5077/#/notifications) displays Git sync results, registry activity and alerts. In local development and preview, the inbox uses the database selected by the API. Static builds use browser storage.

## Filter and manage the inbox

1. Search titles or messages, choose a status or type, and set **From** and **To** dates. The range includes both dates in the browser's local time zone.
2. Use the checkboxes to select individual notifications. **Select page** selects the visible page. **Select all results** covers every matching page.
3. Choose **Mark as read**, **Mark as unread** or **Delete**. Confirm deletion when prompted. Changing filters clears the selection.
4. Reload and check the unread count. Opening a notification marks it as read.

**Mark all read**, **Clear read** and **Clear all** apply to the entire inbox. For a filtered subset, select the results and use the bulk actions.

## Import a browser inbox

Run the [database migrations](database.md#sequelize-cli) for the target profile before starting the API. The inbox lives in `brickhouse.notifications` and has its own API and backup process.

1. Start the Neon profile and open Brickhouse in the browser profile and origin holding the legacy `brickhouse.notifications.v1` key. The hostname and port matter. For example, `localhost:5173` and `localhost:5077` have separate storage.
2. Let the inbox load. If the original origin is still available, use it with the Brickhouse API connected to Neon. Repeat for other profiles or origins with legacy data.
3. Verify the import receipt at `brickhouse.notifications.v1.neon-import` in browser storage. It records the item count, unique IDs, hidden items, read-state conflicts and backup hash.
4. Match the hash to the JSON backup in `applications/server/backups/browser-notifications/`. Keep the legacy data until the receipt and backup are verified.

The server backs up the incoming snapshot and inserts by notification ID. Existing records keep their read state, and dismissals take precedence. A repeated import of the same ID does not create another row. The original browser snapshot remains available.

## API behavior

Use [Swagger UI](http://127.0.0.1:5078/api/docs/) for request and response examples. `GET /api/notifications` returns the active profile, visible items, unread count, dismissed IDs and clear cutoff. Each `POST /api/notifications` includes the current `profile` and an `action`.

| Action | Payload and effect |
|---|---|
| `create` | Add the supplied `items` by ID. |
| `generate` | Add registry alerts and optionally retire resolved alerts with `expiredIds`. |
| `read`, `unread`, `delete` | Apply the action to the supplied `ids`. Delete records a dismissal. |
| `clear` | Dismiss the entire inbox and set a cutoff for generated alerts. |
| `import` | Import a browser `snapshot` into Neon and return the backup hash. |

For example, this request marks one existing notification as read.

```json
{
  "profile": "neon",
  "action": "read",
  "ids": ["example-1"]
}
```

HTTP 409 indicates that the profile changed. Reload the page and check the database before retrying. HTTP 422 indicates an invalid action or payload.

## Local fallback

Run `npm run notifications:copy` from `applications/server/` to initialize an empty local inbox from Neon. The command verifies identical inboxes and stops if existing local rows differ. For a full copy, follow [backup and fallback](backup-and-fallback.md). Registry JSON exports exclude the inbox.
