// Starts the video worker (#77): jobs a restart interrupted go back to the queue, then the
// worker runs whatever is queued. Runs after migrations.ts and uploads.ts (plugins load by name).
export default defineNitroPlugin(() => {
  restartVideoJobs(useDb());
  wakeVideoWorker();
});
