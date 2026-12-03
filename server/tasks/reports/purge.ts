// Hourly (nuxt.config.ts, nitro.scheduledTasks). Retention promised in the Privacy Policy.
export default defineTask({
  meta: {
    name: 'reports:purge',
    description: `Delete abuse reports older than ${legal.reportRetentionDays} days`,
  },
  run() {
    const cutoff = new Date(Date.now() - legal.reportRetentionDays * 24 * 60 * 60 * 1000);
    const deleted = deleteReportsBefore(useDb(), cutoff);

    // Count only: never log report contents.
    console.info(`[reports:purge] deleted ${deleted} report(s)`);
    return { result: { deleted } };
  },
});
