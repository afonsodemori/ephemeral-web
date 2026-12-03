// Test-only: runs the purge task on demand, as the hourly schedule would.
export default defineEventHandler(async () => {
  const { result } = await runTask('items:purge');
  return result;
});
