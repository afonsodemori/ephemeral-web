import { readdirSync, renameSync, unlinkSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Db } from '../db/client';
import {
  countQueuedVideoJobs,
  failVideoJob,
  finishVideoJob,
  markPosterReady,
  requeueRunningJobs,
  returnVideoJob,
  takeNextVideoJob,
  type VideoJob,
} from './items';
import {
  derivedPath,
  hasDiskSpace,
  PARTIAL_DIR,
  parseUploadName,
  partialDerivedPath,
  trackVideoJob,
  unlinkIfExists,
  untrackVideoJob,
  uploadPath,
  uploadsDir,
} from './uploads';
import {
  durationSeconds,
  inputFormatFor,
  jobDoneLine,
  jobFailedLine,
  jobKind,
  pictureInfo,
  planTranscode,
  POSTER_TIMEOUT_MS,
  posterArgs,
  posterTime,
  ProcessError,
  probeVideo,
  runProcess,
  STALL_MS,
  transcodeArgs,
  transcodeTimeoutMs,
  type JobStats,
} from './video';

// The video worker (#77, docs/specs/files.md, Transcoding): one job at a time, in this process.
// A video is live as soon as it's uploaded; its job adds a poster, then the transcoded MP4,
// next to the original. A failed job leaves the original live and marks the job `failed`.

let running = false;
let wakeAgain = false;

/**
 * Starts the worker if it's idle; if it's busy, it looks at the queue again once it's done.
 * Called when a job is queued, at startup, and by the hourly task.
 */
export function wakeVideoWorker(): void {
  if (running) {
    wakeAgain = true;
    return;
  }
  running = true;
  drainQueue()
    .catch((error: Error) => console.error(`[video] worker stopped: ${error.message}`))
    .finally(() => {
      running = false;
      if (wakeAgain) {
        wakeAgain = false;
        wakeVideoWorker();
      }
    });
}

/** Runs queued jobs, oldest first, until there's none, or until the disk is too full for the next. */
async function drainQueue(): Promise<void> {
  const db = useDb();
  do {
    wakeAgain = false;
    for (let job = takeNextVideoJob(db); job; job = takeNextVideoJob(db)) {
      if (!(await runVideoJob(db, job))) return;
    }
  } while (wakeAgain);
}

/**
 * At startup no job runs: puts `running` jobs back in the queue and deletes the
 * partial files they left. Then the worker picks them up again.
 */
export function restartVideoJobs(db: Db): void {
  requeueRunningJobs(db);
  const partialDir = join(uploadsDir(), PARTIAL_DIR);
  for (const name of readdirSync(partialDir)) {
    const parsed = parseUploadName(name);
    if (parsed && parsed.file !== 'original') unlinkSync(join(partialDir, name));
  }
}

/** An error for one log line: never a key or a file name, so paths are cut out of ffmpeg's message. */
function redactedReason(key: string, error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const detail = error instanceof ProcessError && error.stderrLine ? `: ${error.stderrLine}` : '';
  return `${message}${detail}`.split(uploadsDir()).join('<uploads>').split(key).join('<key>');
}

function logFailure(what: string, key: string, error: unknown): void {
  console.warn(`[video] ${what} (${redactedReason(key, error)})`);
}

async function removeDerivedFiles(key: string): Promise<void> {
  await Promise.all([unlinkIfExists(derivedPath(key, 'transcoded')), unlinkIfExists(derivedPath(key, 'poster'))]);
}

/**
 * Runs one job. False when it went back to the queue because the disk lacks room for it:
 * the next wake-up tries again. Deleting the file meanwhile kills ffmpeg (removeUpload()).
 */
async function runVideoJob(db: Db, { key, mimeType, needsTranscode }: VideoJob): Promise<boolean> {
  const input = uploadPath(key);
  const posterPartial = partialDerivedPath(key, 'poster');
  const transcodedPartial = partialDerivedPath(key, 'transcoded');

  // The original's size estimates the transcoded version's; the reserve stays free either way.
  // A poster alone needs next to nothing.
  let size: number;
  try {
    ({ size } = await stat(input));
  } catch (error) {
    if (failVideoJob(db, key)) logFailure('the original is missing', key, error);
    return true;
  }
  if (!(await hasDiskSpace(needsTranscode ? size : 0))) {
    returnVideoJob(db, key);
    console.warn('[video] not enough free disk space for the next job: it stays queued');
    return false;
  }

  const signal = trackVideoJob(key);
  const inputFormat = inputFormatFor(mimeType);
  const started = Date.now();
  // Filled once the original is probed: the numbers of the job's log line.
  let stats: Omit<JobStats, 'output' | 'outputBytes' | 'elapsedMs' | 'queued'> | null = null;
  try {
    const probe = await probeVideo(input, mimeType);
    const plan = planTranscode(mimeType, probe);
    if (!plan) throw new Error('no video stream');
    stats = {
      kind: jobKind(plan, needsTranscode),
      input: pictureInfo(probe),
      durationSeconds: durationSeconds(probe),
      originalBytes: size,
    };

    try {
      const args = posterArgs(plan, posterTime(probe), { input, output: posterPartial, inputFormat });
      await runProcess('ffmpeg', args, { maxMs: POSTER_TIMEOUT_MS, signal, nice: true });
      renameSync(posterPartial, derivedPath(key, 'poster'));
      if (!markPosterReady(db, key)) {
        // Deleted or purged meanwhile.
        await removeDerivedFiles(key);
        return true;
      }
    } catch (error) {
      if (signal.aborted) throw error;
      // No poster: the player shows the first frame it loads instead.
      await unlinkIfExists(posterPartial);
      logFailure('poster failed', key, error);
    }

    // The original already plays everywhere, starts fast and fits 1080p: no copy (needsTranscodedCopy()).
    if (!needsTranscode) {
      if (finishVideoJob(db, key, null)) {
        const elapsedMs = Date.now() - started;
        const queued = countQueuedVideoJobs(db);
        console.info(jobDoneLine({ ...stats, output: null, outputBytes: null, elapsedMs, queued }));
      } else await removeDerivedFiles(key);
      return true;
    }

    const args = transcodeArgs(plan, { input, output: transcodedPartial, inputFormat });
    await runProcess('ffmpeg', args, { maxMs: transcodeTimeoutMs(probe), stallMs: STALL_MS, signal, nice: true });
    const { size: transcodedSize } = await stat(transcodedPartial);

    // The rename and the update run in one tick, so sweepOrphans() never sees a transcoded
    // file whose job isn't done yet.
    renameSync(transcodedPartial, derivedPath(key, 'transcoded'));
    if (!finishVideoJob(db, key, transcodedSize)) {
      await removeDerivedFiles(key);
      return true;
    }
    const elapsedMs = Date.now() - started;
    // The output's picture, for the log only: a probe that fails just leaves it out.
    const output = await probeVideo(derivedPath(key, 'transcoded'), 'video/mp4').then(pictureInfo, () => null);
    const queued = countQueuedVideoJobs(db);
    console.info(jobDoneLine({ ...stats, output, outputBytes: transcodedSize, elapsedMs, queued }));
  } catch (error) {
    await Promise.all([unlinkIfExists(transcodedPartial), unlinkIfExists(posterPartial)]);
    if (!failVideoJob(db, key)) await removeDerivedFiles(key);
    else if (!stats) logFailure('transcoding failed; the original stays', key, error);
    else {
      const elapsedMs = Date.now() - started;
      console.warn(
        jobFailedLine({ ...stats, elapsedMs, queued: countQueuedVideoJobs(db) }, redactedReason(key, error)),
      );
    }
  } finally {
    untrackVideoJob(key);
  }
  return true;
}
