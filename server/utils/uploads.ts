import { createWriteStream, renameSync } from 'node:fs';
import { open, readdir, readFile, stat, statfs, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Transform, type TransformCallback } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { H3Event } from 'h3';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import {
  EXECUTABLE_ZIP_MESSAGE,
  FILE_CLASSES,
  isExecutableZipName,
  textExtension,
  UNREADABLE_IMAGE_MESSAGE,
  UNREADABLE_VIDEO_MESSAGE,
  UNSUPPORTED_FILE_MESSAGE,
  type AcceptedFileType,
} from '../../shared/utils/files';
import { isValidKey } from '../../shared/utils/keys';
import { items, type Item } from '../db/schema';
import type { Db } from '../db/client';
import { DETECT_BYTES, detectFileType, detectTextFile } from './file-types';
import { MalformedImageError, STRIPPED_IMAGE_TYPES, stripImageMetadata } from './image-metadata';
import { isAbandoned, isLive, pendingUploads, tombstone } from './items';
import {
  isBrowserPlayable,
  isReadableVideo,
  mp4IndexFirst,
  needsTranscodedCopy,
  originalCodecs,
  ProcessError,
  probeVideo,
  videoStream,
} from './video';

// Files on disk. Spec: docs/specs/files.md (Upload protocol, Lifecycle and disk, Transcoding).
// Finished files are `<uploadsDir>/<key>`; bytes still arriving are `<uploadsDir>/.partial/<key>`,
// on the same filesystem, so finishing is an atomic rename. A video's job writes its derived files
// (DERIVED_SUFFIXES) next to the original the same way: in `.partial/`, then renamed.

export const PARTIAL_DIR = '.partial';

/** `runtimeConfig.uploadsDir` (NUXT_UPLOADS_DIR), resolved against the working directory. */
export function uploadsDir(): string {
  return resolve(useRuntimeConfig().uploadsDir);
}

/** Keys only ever come from the DB, but they also name files: refuse anything else. */
function assertKey(key: string): void {
  if (!isValidKey(key)) throw new Error('Invalid key for an upload path');
}

export function uploadPath(key: string): string {
  assertKey(key);
  return join(uploadsDir(), key);
}

export function partialPath(key: string): string {
  assertKey(key);
  return join(uploadsDir(), PARTIAL_DIR, key);
}

/**
 * The files a video's job derives from its original (#77). Keys can't contain `.`,
 * so `<key>.transcoded.mp4` and `<key>.poster.jpg` never collide with a key.
 */
export const DERIVED_SUFFIXES = { transcoded: '.transcoded.mp4', poster: '.poster.jpg' } as const;
export type DerivedFile = keyof typeof DERIVED_SUFFIXES;

export function derivedPath(key: string, file: DerivedFile): string {
  return uploadPath(key) + DERIVED_SUFFIXES[file];
}

export function partialDerivedPath(key: string, file: DerivedFile): string {
  return partialPath(key) + DERIVED_SUFFIXES[file];
}

/** A file name in the uploads folder (or `.partial/`): its key and which file of the key it is, or null. */
export function parseUploadName(name: string): { key: string; file: 'original' | DerivedFile } | null {
  if (isValidKey(name)) return { key: name, file: 'original' };
  for (const [file, suffix] of Object.entries(DERIVED_SUFFIXES) as [DerivedFile, string][]) {
    const key = name.endsWith(suffix) ? name.slice(0, -suffix.length) : '';
    if (isValidKey(key)) return { key, file };
  }
  return null;
}

/**
 * The running video job of each key, in memory: deleting a file kills its ffmpeg at once
 * (removeUpload()). The app runs as one Node process, so a Map is enough.
 */
const runningJobs = new Map<string, AbortController>();

/** Registers a key's running job; the returned signal aborts when the file is removed. */
export function trackVideoJob(key: string): AbortSignal {
  const controller = new AbortController();
  runningJobs.set(key, controller);
  return controller.signal;
}

export function untrackVideoJob(key: string): void {
  runningJobs.delete(key);
}

/** Deletes a file; a missing one is fine. */
export async function unlinkIfExists(path: string): Promise<void> {
  try {
    await unlink(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

/**
 * Deletes a file's bytes, finished and partial, with a video's transcoded version and poster,
 * and stops its running job. Missing files are fine.
 */
export async function removeUpload(key: string): Promise<void> {
  runningJobs.get(key)?.abort();
  const derived = Object.keys(DERIVED_SUFFIXES) as DerivedFile[];
  await Promise.all([
    unlinkIfExists(uploadPath(key)),
    unlinkIfExists(partialPath(key)),
    ...derived.flatMap((file) => [
      unlinkIfExists(derivedPath(key, file)),
      unlinkIfExists(partialDerivedPath(key, file)),
    ]),
  ]);
}

/** Gives up on an upload: deletes its bytes and tombstones the item. The key stays used. */
export async function discardUpload(db: Db, key: string): Promise<void> {
  tombstone(db, key);
  await removeUpload(key);
}

/**
 * Deletes files no item needs any more, for example after a crash between a
 * DB update and the unlink: finished files (originals, transcoded versions, posters) whose
 * item isn't live, partial originals whose item isn't pending, and partial derived files
 * whose item has no running job. Returns how many it deleted.
 *
 * Safe while uploads and jobs run: an upload renames its file and marks it uploaded in
 * the same tick (finishUpload()), and so does a job (server/utils/video-worker.ts), so a
 * finished file is never seen before its item says so.
 */
export async function sweepOrphans(db: Db, now = new Date()): Promise<number> {
  const dir = uploadsDir();
  const list = async (folder: string) =>
    (await readdir(folder, { withFileTypes: true })).flatMap((entry) => {
      const parsed = entry.isFile() ? parseUploadName(entry.name) : null;
      return parsed ? [{ ...parsed, name: entry.name }] : [];
    });
  const [finished, partial] = await Promise.all([list(dir), list(join(dir, PARTIAL_DIR))]);

  const keys = [...new Set([...finished, ...partial].map((entry) => entry.key))];
  const rows = keys.length === 0 ? new Map<string, Item>() : new Map(loadItems(db, keys).map((row) => [row.key, row]));

  const isPartialOrphan = ({ key, file }: { key: string; file: string }) => {
    const item = rows.get(key);
    if (file === 'original') return !isPending(item);
    return !isLiveFile(item, now) || item?.transcodeStatus !== 'running';
  };
  const orphans = [
    ...finished.filter(({ key }) => !isLiveFile(rows.get(key), now)).map(({ name }) => join(dir, name)),
    ...partial.filter(isPartialOrphan).map(({ name }) => join(dir, PARTIAL_DIR, name)),
  ];

  await Promise.all(orphans.map(unlinkIfExists));
  return orphans.length;
}

/** SQLite allows at most 32766 bound parameters; stay far below it. */
const LOAD_BATCH = 500;

function loadItems(db: Db, keys: string[]): Item[] {
  const rows: Item[] = [];
  for (let i = 0; i < keys.length; i += LOAD_BATCH) {
    rows.push(
      ...db
        .select()
        .from(items)
        .where(inArray(items.key, keys.slice(i, i + LOAD_BATCH)))
        .all(),
    );
  }
  return rows;
}

function isLiveFile(item: Item | undefined, now: Date): boolean {
  return item !== undefined && item.kind === 'file' && isLive(item, now);
}

/** A file whose bytes may still arrive: not uploaded and not tombstoned. */
export function isPending(item: Item | undefined): item is Item {
  return item !== undefined && item.kind === 'file' && item.uploadedAt === null && item.purgedAt === null;
}

/**
 * Refuses a file (507) that would leave less than `runtimeConfig.uploadsMinFreeBytes`
 * free where the uploads live. The database shares that disk.
 */
export async function assertDiskSpace(size: number): Promise<void> {
  if (!(await hasDiskSpace(size))) {
    throw createError({ status: 507, message: 'Storage is full. Try again later.' });
  }
}

/** Whether `size` more bytes leave at least `runtimeConfig.uploadsMinFreeBytes` free where the uploads live. */
export async function hasDiskSpace(size: number): Promise<boolean> {
  const reserve = Number(useRuntimeConfig().uploadsMinFreeBytes);
  const { bavail, bsize } = await statfs(uploadsDir());
  return bavail * bsize - size >= reserve;
}

/**
 * Keys with a chunk (PATCH) in flight, in memory: a second request for one of them gets 409.
 * The app runs as one Node process, so a Set is enough.
 */
const uploadLocks = new Set<string>();

/** Takes the key's upload lock. False if another request holds it. */
export function lockUpload(key: string): boolean {
  if (uploadLocks.has(key)) return false;
  uploadLocks.add(key);
  return true;
}

export function unlockUpload(key: string): void {
  uploadLocks.delete(key);
}

/**
 * The user's own pending file under `key`, or undefined: someone else's key, an unknown key,
 * a finished, tombstoned, disabled or expired file. Callers answer 404 for all of them.
 */
export function ownPendingUpload(db: Db, key: string, userId: number, now = new Date()): Item | undefined {
  const item = db.select().from(items).where(eq(items.key, key)).get();
  if (
    !isPending(item) ||
    item.createdBy !== userId ||
    item.disabledAt !== null ||
    item.deletedAt !== null ||
    (item.expiresAt !== null && item.expiresAt <= now)
  ) {
    return undefined;
  }
  return item;
}

/** The upload's offset: the partial file's size, 0 before the first byte. */
export async function currentOffset(key: string): Promise<number> {
  try {
    return (await stat(partialPath(key))).size;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 0;
    throw error;
  }
}

/** Deletes the partial file if its item stopped being pending meanwhile (cancelled, purged). */
async function dropIfNotPending(db: Db, key: string): Promise<void> {
  if (!isPending(db.select().from(items).where(eq(items.key, key)).get())) {
    await unlinkIfExists(partialPath(key));
  }
}

/** Counts the bytes going through and fails past `limit`. */
class ByteCounter extends Transform {
  bytes = 0;

  constructor(private readonly limit: number) {
    super();
  }

  override _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback) {
    this.bytes += chunk.length;
    if (this.bytes > this.limit) {
      callback(createError({ status: 413, message: 'The chunk is larger than its Content-Length.' }));
      return;
    }
    callback(null, chunk);
  }
}

export interface AppendedChunk {
  /** The offset after this chunk. */
  offset: number;
  /** The finished item once the chunk completed the file, else null. */
  finished: Item | null;
}

/**
 * Appends a chunk (the request body, `length` bytes at `offset`, already checked with checkChunk())
 * to the partial file, streamed, never buffered in memory. The caller holds the key's upload lock.
 *
 * Bytes are appended in order as they arrive, so a request cut off midway leaves only what
 * arrived, and the next request continues from the partial file's size. Such a failure keeps
 * the item pending. The chunk that completes the file finishes it (finishUpload()).
 */
export async function appendChunk(event: H3Event, item: Item, offset: number, length: number): Promise<AppendedChunk> {
  const db = useDb();
  const counter = new ByteCounter(length);
  const out = createWriteStream(partialPath(item.key), { flags: 'a' });
  // Released only once the file is closed, so the next request never reads a size still growing.
  const closed = new Promise<void>((resolve) => out.on('close', () => resolve()));

  try {
    await pipeline(event.node.req, counter, out);
  } catch (error) {
    await closed;
    await dropIfNotPending(db, item.key);
    throw error;
  }
  await closed;

  if (counter.bytes !== length) {
    await dropIfNotPending(db, item.key);
    throw createError({ status: 400, message: "The chunk doesn't match its Content-Length." });
  }

  const next = offset + counter.bytes;
  if (next < (item.fileSize ?? 0)) {
    await dropIfNotPending(db, item.key);
    return { offset: next, finished: null };
  }
  return { offset: next, finished: await finishUpload(item) };
}

/** The first `DETECT_BYTES` of the partial file. */
async function readHead(key: string): Promise<Uint8Array> {
  const file = await open(partialPath(key), 'r');
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(DETECT_BYTES), 0, DETECT_BYTES, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

/**
 * Rewrites the partial file without its image metadata (docs/specs/files.md, Metadata)
 * and returns the new size. Images are at most 20 MB, so this runs in memory.
 * A file whose structure can't be walked is refused with 415.
 */
async function stripPartial(key: string, mime: string): Promise<number> {
  const path = partialPath(key);
  let stripped: Uint8Array;
  try {
    stripped = stripImageMetadata(await readFile(path), mime);
  } catch (error) {
    if (error instanceof MalformedImageError) throw createError({ status: 415, message: UNREADABLE_IMAGE_MESSAGE });
    throw error;
  }
  await writeFile(path, stripped);
  return stripped.length;
}

/**
 * The type of a received file: magic bytes first, then text (docs/specs/files.md, Type detection).
 * Only a file named with a text extension is read whole, and only up to the text cap.
 * Anything else is refused with 415, with its own message for a video browsers don't all play,
 * and so is a zip named with an extension on `EXECUTABLE_ZIP_EXTENSIONS` (`app.apk`).
 */
async function detectReceived(item: Item, size: number): Promise<AcceptedFileType> {
  const head = await readHead(item.key);
  const type = detectFileType(head) ?? (await detectText(item, size));
  if (type?.mime === 'application/zip' && isExecutableZipName(item.fileName ?? '')) {
    throw createError({ status: 415, message: EXECUTABLE_ZIP_MESSAGE });
  }
  if (type) return type;
  throw createError({ status: 415, message: UNSUPPORTED_FILE_MESSAGE });
}

/**
 * A video's columns at finish (#77): probed with ffprobe (415 when it can't read it), whether
 * every browser plays the original, its codecs for the visitor's browser to judge, and a queued
 * job when it has a picture: a poster, plus a transcoded MP4 unless the original makes one pointless.
 */
async function probeReceivedVideo(
  key: string,
  mime: string,
): Promise<Pick<Item, 'originalPlayable' | 'originalCodecs' | 'needsTranscode' | 'transcodeStatus'>> {
  const path = partialPath(key);
  let probe;
  try {
    probe = await probeVideo(path, mime);
  } catch (error) {
    // ffprobe refused the file, or wrote no JSON. Anything else (ffprobe missing) is a 500.
    if (error instanceof ProcessError || error instanceof SyntaxError) {
      throw createError({ status: 415, message: UNREADABLE_VIDEO_MESSAGE });
    }
    throw error;
  }
  if (!isReadableVideo(probe)) throw createError({ status: 415, message: UNREADABLE_VIDEO_MESSAGE });

  const hasPicture = videoStream(probe) !== undefined;
  const indexFirst = mime === 'video/mp4' && (await mp4IndexFirst(path));
  return {
    originalPlayable: isBrowserPlayable(mime, probe),
    originalCodecs: originalCodecs(mime, probe),
    needsTranscode: needsTranscodedCopy(mime, probe, indexFirst),
    transcodeStatus: hasPicture ? 'queued' : null,
  };
}

/** Text for a file named with a text extension (413 over the text cap), else null. */
async function detectText(item: Item, size: number): Promise<AcceptedFileType | null> {
  const name = item.fileName ?? '';
  if (!textExtension(name)) return null;

  if (size > FILE_CLASSES.text.maxBytes) {
    throw createError({ status: 413, message: 'The file is too large for its type.' });
  }
  return detectTextFile(await readFile(partialPath(item.key)), name);
}

/**
 * Finishes a pending file whose bytes are all in: checks the detected type against
 * its class cap, strips image metadata, probes a video, then moves the file into place and marks
 * the item uploaded. A video is live at once; its transcoding job is queued (the caller wakes the worker).
 *
 * Any failure (415 wrong type, unreadable image or video, 413 too large for its type, 410 tombstoned
 * meanwhile) deletes the bytes and tombstones the item. Returns the finished item.
 */
async function finishUpload(item: Item): Promise<Item> {
  const db = useDb();
  const declared = item.fileSize ?? 0;

  try {
    const type = await detectReceived(item, declared);
    if (declared > FILE_CLASSES[type.class].maxBytes) {
      throw createError({ status: 413, message: 'The file is too large for its type.' });
    }

    const size = STRIPPED_IMAGE_TYPES.has(type.mime) ? await stripPartial(item.key, type.mime) : declared;
    const video = type.class === 'video' ? await probeReceivedVideo(item.key, type.mime) : {};

    // The rename and the update run in one tick, with nothing awaited in between,
    // so sweepOrphans() never sees a finished file whose item isn't live yet.
    renameSync(partialPath(item.key), uploadPath(item.key));
    const finished = db
      .update(items)
      .set({ mimeType: type.mime, fileSize: size, uploadedAt: new Date(), ...video })
      .where(and(eq(items.key, item.key), isNull(items.uploadedAt), isNull(items.purgedAt)))
      .returning()
      .get();

    // Tombstoned while the bytes were arriving (purge, cancel): never revive it.
    if (!finished) throw createError({ status: 410, message: 'This upload has expired or was removed.' });

    return finished;
  } catch (error) {
    await discardUpload(db, item.key);
    throw error;
  }
}

/**
 * Keys of pending files idle for more than `ABANDONED_UPLOAD_MS`: no chunk since then
 * (the partial file's `mtime`), or, before the first byte, created before then.
 * A key with a chunk in flight is never idle. The caller tombstones them (purgeAbandonedUploads()).
 */
export async function idleUploadKeys(db: Db, now = new Date()): Promise<string[]> {
  const idle: string[] = [];
  for (const { key, createdAt } of pendingUploads(db)) {
    if (uploadLocks.has(key) || !isValidKey(key)) continue;
    let lastActivity = createdAt;
    try {
      lastActivity = (await stat(partialPath(key))).mtime;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    if (isAbandoned(lastActivity, now)) idle.push(key);
  }
  return idle;
}
