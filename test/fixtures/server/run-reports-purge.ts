// Test-only: runs the reports retention task on demand, as the hourly schedule would.
export default defineEventHandler(async () => {
  const { result } = await runTask('reports:purge');
  return result;
});
