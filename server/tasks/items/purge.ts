// Hourly (nuxt.config.ts, nitro.scheduledTasks). Spec: docs/specs/mvp.md, Item lifecycle.
export default defineTask({
  meta: {
    name: 'items:purge',
    description: 'Tombstone expired items: wipe their payload, keep the row and key',
  },
  run() {
    const purged = purgeExpired(useDb());
    // TODO(files): once uploads exist (kind 'file'), also delete uploads/<key> for each purged file item.

    // Count only: never log keys or content.
    console.info(`[items:purge] tombstoned ${purged} expired item(s)`);
    return { result: { purged } };
  },
});
