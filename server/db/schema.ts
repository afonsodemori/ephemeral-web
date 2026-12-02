import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// Data model: docs/specs/mvp.md (Data model, Item lifecycle).

export const ITEM_KINDS = ['link', 'paste', 'file'] as const;

const timestamp = (name: string) => integer(name, { mode: 'timestamp_ms' });

export const items = sqliteTable(
  'items',
  {
    id: integer('id').primaryKey(),
    key: text('key').notNull().unique(),
    kind: text('kind', { enum: ITEM_KINDS }).notNull(),
    // Payload: wiped when the item is purged (tombstoned).
    targetUrl: text('target_url'),
    content: text('content'),
    // Becomes a reference to users.github_id in the GitHub login issue.
    createdBy: integer('created_by'),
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
