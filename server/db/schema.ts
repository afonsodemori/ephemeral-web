import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// Data model: docs/specs/mvp.md (Data model, Item lifecycle).

export const ITEM_KINDS = ['link', 'paste', 'file'] as const;

const timestamp = (name: string) => integer(name, { mode: 'timestamp_ms' });

// One row per GitHub account that ever signed in. Upserted on login, never deleted.
export const users = sqliteTable('users', {
  // Numeric GitHub user ID: stable, unlike the login, which can change.
  githubId: integer('github_id').primaryKey(),
  login: text('login').notNull(),
  avatarUrl: text('avatar_url'),
  createdAt: timestamp('created_at')
    .notNull()
    .$defaultFn(() => new Date()),
  lastLoginAt: timestamp('last_login_at')
    .notNull()
    .$defaultFn(() => new Date()),
  // Set by the operator with SQL. Checked at login and by requireUser().
  bannedAt: timestamp('banned_at'),
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export const items = sqliteTable(
  'items',
  {
    id: integer('id').primaryKey(),
    key: text('key').notNull().unique(),
    kind: text('kind', { enum: ITEM_KINDS }).notNull(),
    // Payload: wiped when the item is purged (tombstoned).
    targetUrl: text('target_url'),
    content: text('content'),
    createdBy: integer('created_by').references(() => users.githubId),
    createdAt: timestamp('created_at')
      .notNull()
      .$defaultFn(() => new Date()),
    // Nullable so admin-only persistent items can come later. The MVP always sets it.
    expiresAt: timestamp('expires_at'),
    disabledAt: timestamp('disabled_at'),
    deletedAt: timestamp('deleted_at'),
    purgedAt: timestamp('purged_at'),
  },
  (t) => [
    index('items_expires_at_idx').on(t.expiresAt),
    index('items_created_by_idx').on(t.createdBy),
    check('items_kind_check', sql`${t.kind} IN ('link', 'paste', 'file')`),
  ],
);

export type Item = typeof items.$inferSelect;
export type NewItem = typeof items.$inferInsert;
