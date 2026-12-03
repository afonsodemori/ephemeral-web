# Operations runbook

How to act on abuse reports. There is no admin UI: the operator works with SQL on the VPS of the environment concerned. Rules: [docs/specs/mvp.md](specs/mvp.md) (Abuse handling).

Each report arrives by email (subject `[ephemeral <app host>] Abuse report: <reason> <key>`) with the item's kind, status, target or paste preview, and its creator's GitHub ID and login. The same report is in the `reports` table.

## Open the database

The database is the file at `NUXT_DATABASE_PATH` (`/data/db.sqlite` in the container), in the server folder mounted at `/data`. That folder belongs to the container's user (uid 1000). The image has no `sqlite3`, so use a client on the server and run it as uid 1000:

```bash
sudo -u '#1000' sqlite3 <folder mounted at /data>/db.sqlite
```

- Never open it as any other user, root included. SQLite would create `db.sqlite-wal`/`-shm` files the app can no longer open.
- The app can keep running: the database is in WAL mode. Keep write transactions short.
- Timestamps are milliseconds since the epoch. Read them with `datetime(col / 1000, 'unixepoch')`, and write "now" as `CAST(strftime('%s', 'now') AS INTEGER) * 1000`.

Helpful settings for the session:

```sql
.headers on
.mode box
```

## Reports

Recent reports:

```sql
SELECT id, item_key, reason, datetime(created_at / 1000, 'unixepoch') AS created,
       notified_at IS NOT NULL AS emailed, reporter_email, substr(details, 1, 80) AS details
FROM reports ORDER BY created_at DESC LIMIT 20;
```

Reports that weren't emailed (the email provider failed or isn't configured):

```sql
SELECT id, item_key, reason, datetime(created_at / 1000, 'unixepoch') AS created
FROM reports WHERE notified_at IS NULL ORDER BY created_at DESC;
```

The reported item and its creator:

```sql
SELECT i.key, i.kind, i.target_url, substr(i.content, 1, 200) AS content,
       i.created_by, u.login, u.banned_at,
       datetime(i.expires_at / 1000, 'unixepoch') AS expires,
       i.disabled_at, i.deleted_at, i.purged_at
FROM items i LEFT JOIN users u ON u.github_id = i.created_by
WHERE i.key = 'abc1234';
```

Reports are deleted automatically after 90 days (`reports:purge`, hourly), as the Privacy Policy promises.

## Disable an item

```sql
UPDATE items SET disabled_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE key = 'abc1234' AND disabled_at IS NULL;
```

It takes effect at once: the short URL answers 410 and the paste page says it was removed. A disabled item keeps its payload (evidence) only until it expires, when `items:purge` wipes it.

## Ban a user

```sql
UPDATE users SET banned_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE github_id = 4242 AND banned_at IS NULL;
```

A banned user can't sign in, and can't create or delete anything, even with a session that is still open. Banning doesn't disable their existing items: do that separately (below). Use the numeric GitHub ID, never the login, which can change.

To lift a ban: `UPDATE users SET banned_at = NULL WHERE github_id = 4242;`

## A user's other items

```sql
SELECT key, kind, target_url, substr(content, 1, 80) AS content,
       datetime(created_at / 1000, 'unixepoch') AS created,
       datetime(expires_at / 1000, 'unixepoch') AS expires,
       disabled_at, deleted_at, purged_at
FROM items WHERE created_by = 4242 ORDER BY created_at DESC;
```

Disable all of their live items:

```sql
UPDATE items SET disabled_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE created_by = 4242 AND disabled_at IS NULL AND deleted_at IS NULL AND purged_at IS NULL;
```

Purged items no longer have a creator (`created_by` is wiped), so this only finds items that haven't expired yet.
