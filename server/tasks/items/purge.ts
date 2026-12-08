// Hourly (nuxt.config.ts, nitro.scheduledTasks). Spec: docs/specs/items.md (Item lifecycle),
// docs/specs/files.md (Lifecycle and disk).
export default defineTask({
  meta: {
    name: 'items:purge',
    description: 'Tombstone expired items and abandoned uploads, delete their files and any orphan files',
  },
  async run() {
    const db = useDb();
    const now = new Date();
    const { purged, fileKeys } = purgeExpired(db, now);
    const abandonedKeys = purgeAbandonedUploads(db, await idleUploadKeys(db, now), now);

    // The DB is updated first: a crash before the unlink leaves orphans, which the sweep removes.
    await Promise.all([...fileKeys, ...abandonedKeys].map(removeUpload));
    const orphans = await sweepOrphans(db, now);
    // Picks up video jobs left queued, for example for lack of disk space (#77).
    wakeVideoWorker();

    // Counts only: never log keys, names or content.
    const abandoned = abandonedKeys.length;
    console.info(
      `[items:purge] tombstoned ${purged} expired item(s) and ${abandoned} abandoned upload(s), deleted ${orphans} orphan file(s)`,
    );
    return { result: { purged, abandoned, orphans } };
  },
});
