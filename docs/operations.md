# Operations runbook

How to act on abuse reports. There is no admin UI: the operator works with SQL on the VPS of the environment concerned. Rules: [docs/specs/abuse.md](specs/abuse.md#abuse-handling).

Each report arrives by email (subject `[ephemeral <app host>] Abuse report: <reason> <key>`) with the item's kind, status, target, paste preview or file details (name, type, size, content URL), and its creator's account number (`users.public_id`). The same report is in the `reports` table.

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
       i.file_name, i.mime_type, i.file_size,
       u.public_id AS creator, u.banned_at,
       datetime(i.expires_at / 1000, 'unixepoch') AS expires,
       i.disabled_at, i.deleted_at, i.purged_at
FROM items i LEFT JOIN users u ON u.id = i.created_by
WHERE i.key = 'abc1234';
```

Reports are deleted automatically after 90 days (`reports:purge`, hourly), as the Privacy Policy promises.

## Disable an item

```sql
UPDATE items SET disabled_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE key = 'abc1234' AND disabled_at IS NULL;
```

It takes effect at once: the short URL and the file's content URL answer 410, and the item's page says it was removed. A disabled item keeps its payload (evidence) only until it expires, when `items:purge` wipes it. A disabled file keeps its bytes on disk until then too: see [Remove a file's bytes at once](#remove-a-files-bytes-at-once).

## Files

Uploaded files are in the uploads folder (`NUXT_UPLOADS_DIR`, `/data/uploads` in the container), named by key: `uploads/<key>`. A video also has `uploads/<key>.poster.jpg` and, when it needed one, `uploads/<key>.transcoded.mp4` ([specs/files.md](specs/files.md#transcoding)). Bytes still being written are in `uploads/.partial/`: `<key>` for an upload in progress, `<key>.stripped` while its metadata is stripped, and the video files above while a job writes them. The original name is only in the database (`file_name`).

### Find a user's files

```sql
SELECT key, file_name, mime_type, file_size,
       datetime(created_at / 1000, 'unixepoch') AS created,
       datetime(uploaded_at / 1000, 'unixepoch') AS uploaded,
       datetime(expires_at / 1000, 'unixepoch') AS expires,
       disabled_at, purged_at
FROM items WHERE kind = 'file'
  AND created_by = (SELECT id FROM users WHERE public_id = 'Ab3dE5gH7k')
ORDER BY created_at DESC;
```

`uploaded` is empty while the bytes are still arriving. The hourly task gives up on an upload after 24 hours without a chunk.

### Remove a file's bytes at once

Disabling keeps the bytes until the file expires. When they must not stay on disk (illegal content), tombstone the row, then delete the file. First the row, so the file is never served again:

```sql
UPDATE items SET disabled_at = coalesce(disabled_at, CAST(strftime('%s', 'now') AS INTEGER) * 1000),
                 purged_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000,
                 file_name = NULL, mime_type = NULL, target_url = NULL, content = NULL,
                 password_hash = NULL, created_by = NULL,
                 transcode_status = NULL, original_playable = NULL, original_codecs = NULL,
                 needs_transcode = NULL, transcoded_at = NULL, poster_at = NULL
WHERE key = 'abc1234' AND purged_at IS NULL;
```

This wipes the creator too, so look them up first if you also want to ban them. It also takes a video out of the transcoding queue, as the app's own purge does. Then delete the bytes as uid 1000. Name each file: a key can be the start of another key, so a glob such as `abc1234*` could match another item's files.

```bash
u='<folder mounted at /data>/uploads'
sudo -u '#1000' rm -f "$u/abc1234" "$u/abc1234.poster.jpg" "$u/abc1234.transcoded.mp4" \
  "$u/.partial/abc1234" "$u/.partial/abc1234.stripped" "$u/.partial/abc1234.poster.jpg" "$u/.partial/abc1234.transcoded.mp4"
```

If you only run the SQL, the hourly task deletes the file within the hour: it removes every file whose item is tombstoned.

## Ban a user

```sql
UPDATE users SET banned_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE public_id = 'Ab3dE5gH7k' AND banned_at IS NULL;
```

A banned user can't sign in, and can't create or delete anything, even with a session that is still open. Banning doesn't disable their existing items: do that separately (below). Use the account number (`public_id`): it's what the report email and the user's account menu show. The internal `id` is only for joins.

To lift a ban: `UPDATE users SET banned_at = NULL WHERE public_id = 'Ab3dE5gH7k';`

## A user's other items

```sql
SELECT key, kind, target_url, substr(content, 1, 80) AS content,
       datetime(created_at / 1000, 'unixepoch') AS created,
       datetime(expires_at / 1000, 'unixepoch') AS expires,
       disabled_at, deleted_at, purged_at
FROM items WHERE created_by = (SELECT id FROM users WHERE public_id = 'Ab3dE5gH7k')
ORDER BY created_at DESC;
```

Disable all of their live items:

```sql
UPDATE items SET disabled_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE created_by = (SELECT id FROM users WHERE public_id = 'Ab3dE5gH7k')
  AND disabled_at IS NULL AND deleted_at IS NULL AND purged_at IS NULL;
```

Purged items no longer have a creator (`created_by` is wiped), so this only finds items that haven't expired yet.

## Admins

Admins are listed in `NUXT_ADMIN_USERS` as `provider:id` entries, comma-separated, e.g. `google:110248495921238986420`. The ID is the provider's account ID (Google's `sub`), never an email or a name. What admins can do: [specs/accounts.md](specs/accounts.md#auth).

To find your own entry, sign in once, open the account menu to read your account number, then:

```sql
SELECT provider || ':' || provider_user_id AS admin_entry FROM users WHERE public_id = 'Ab3dE5gH7k';
```

Set the value in that environment's configuration and restart the app. Each environment has its own database, but the entry is the same everywhere: it comes from Google, not from the database.
