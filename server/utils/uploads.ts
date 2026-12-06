import { createWriteStream, renameSync } from 'node:fs';
import { readdir, readFile, statfs, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Transform, type TransformCallback } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { H3Event } from 'h3';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import {
  FILE_CLASSES,
  textExtension,
  UNREADABLE_IMAGE_MESSAGE,
  UNSUPPORTED_FILE_MESSAGE,
  type AcceptedFileType,
} from '../../shared/utils/files';
import { isValidKey } from '../../shared/utils/keys';
import { items, type Item } from '../db/schema';
import type { Db } from '../db/client';
import { DETECT_BYTES, detectFileType, detectTextFile } from './file-types';
import { MalformedImageError, STRIPPED_IMAGE_TYPES, stripImageMetadata } from './image-metadata';
import { isLive, tombstone } from './items';

// Files on disk. Spec: docs/specs/files.md (Upload protocol, Lifecycle and disk).
// Finished files are `<uploadsDir>/<key>`; bytes still arriving are `<uploadsDir>/.partial/<key>`,
// on the same filesystem, so finishing is an atomic rename.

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

async function unlinkIfExists(path: string): Promise<void> {
  try {
    await unlink(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

/** Deletes a file's bytes, finished and partial. Missing files are fine. */
export async function removeUpload(key: string): Promise<void> {
  await Promise.all([unlinkIfExists(uploadPath(key)), unlinkIfExists(partialPath(key))]);
}

/** Gives up on an upload: deletes its bytes and tombstones the item. The key stays used. */
export async function discardUpload(db: Db, key: string): Promise<void> {
  tombstone(db, key);
  await removeUpload(key);
}

/**
 * Deletes files no item needs any more, for example after a crash between a
 * DB update and the unlink: finished files whose item isn't live, and partial
 * files whose item isn't pending. Returns how many it deleted.
 *
 * Safe while uploads run: an upload renames its file and marks it uploaded in
 * the same tick (receiveUpload()), so a finished file is never seen before its item is live.
 */
export async function sweepOrphans(db: Db, now = new Date()): Promise<number> {
  const dir = uploadsDir();
  const isKeyFile = (entry: { name: string; isFile(): boolean }) => entry.isFile() && isValidKey(entry.name);
  const [finished, partial] = await Promise.all([
    readdir(dir, { withFileTypes: true }).then((entries) => entries.filter(isKeyFile).map((e) => e.name)),
    readdir(join(dir, PARTIAL_DIR), { withFileTypes: true }).then((entries) =>
      entries.filter(isKeyFile).map((e) => e.name),
    ),
  ]);

  const rowsFor = (keys: string[]) =>
    keys.length === 0 ? new Map<string, Item>() : new Map(loadItems(db, keys).map((row) => [row.key, row]));
  const finishedRows = rowsFor(finished);
  const partialRows = rowsFor(partial);

  const orphans = [
    ...finished.filter((key) => !isLiveFile(finishedRows.get(key), now)).map(uploadPath),
    ...partial.filter((key) => !isPending(partialRows.get(key))).map(partialPath),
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
  const reserve = Number(useRuntimeConfig().uploadsMinFreeBytes);
  const { bavail, bsize } = await statfs(uploadsDir());

  if (bavail * bsize - size < reserve) {
    throw createError({ status: 507, message: 'Storage is full. Try again later.' });
  }
}

/** Counts the bytes going through, fails past `limit`, and keeps the first `DETECT_BYTES`. */
class UploadMeter extends Transform {
  bytes = 0;
  private headChunks: Buffer[] = [];
  private headBytes = 0;

  constructor(private readonly limit: number) {
    super();
  }

  get head(): Uint8Array {
    return Buffer.concat(this.headChunks).subarray(0, DETECT_BYTES);
  }

  override _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback) {
    this.bytes += chunk.length;
    if (this.bytes > this.limit) {
      callback(createError({ status: 413, message: 'The file is larger than its declared size.' }));
      return;
    }
    if (this.headBytes < DETECT_BYTES) {
      this.headChunks.push(chunk);
      this.headBytes += chunk.length;
    }
    callback(null, chunk);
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
 */
async function detectReceived(item: Item, head: Uint8Array, size: number): Promise<AcceptedFileType | null> {
  const type = detectFileType(head);
  const name = item.fileName ?? '';
  if (type || !textExtension(name)) return type;

  if (size > FILE_CLASSES.text.maxBytes) {
    throw createError({ status: 413, message: 'The file is too large for its type.' });
  }
  return detectTextFile(await readFile(partialPath(item.key)), name);
}

/**
 * Receives a pending file's bytes from the request body: streams them to the
 * partial file (never buffered in memory), checks the size and the detected type
 * against its class cap, strips image metadata, then moves the file into place
 * and marks the item uploaded.
 *
 * Any failure (415 wrong type or unreadable image, 413 too large, 400 size mismatch, aborted request)
 * deletes the bytes and tombstones the item. Returns the finished item.
 */
export async function receiveUpload(event: H3Event, item: Item): Promise<Item> {
  const db = useDb();
  const declared = item.fileSize ?? 0;

  try {
    const meter = new UploadMeter(declared);
    await pipeline(event.node.req, meter, createWriteStream(partialPath(item.key)));

    if (meter.bytes !== declared) {
      throw createError({ status: 400, message: "The file doesn't match its declared size." });
    }

    const type = await detectReceived(item, meter.head, meter.bytes);
    if (!type) {
      throw createError({ status: 415, message: UNSUPPORTED_FILE_MESSAGE });
    }
    if (meter.bytes > FILE_CLASSES[type.class].maxBytes) {
      throw createError({ status: 413, message: 'The file is too large for its type.' });
    }

    const size = STRIPPED_IMAGE_TYPES.has(type.mime) ? await stripPartial(item.key, type.mime) : meter.bytes;

    // The rename and the update run in one tick, with nothing awaited in between,
    // so sweepOrphans() never sees a finished file whose item isn't live yet.
    renameSync(partialPath(item.key), uploadPath(item.key));
    const finished = db
      .update(items)
      .set({ mimeType: type.mime, fileSize: size, uploadedAt: new Date() })
      .where(and(eq(items.key, item.key), isNull(items.uploadedAt), isNull(items.purgedAt)))
      .returning()
      .get();

    // Tombstoned while the bytes were arriving (purge, abandoned cleanup): never revive it.
    if (!finished) throw createError({ status: 410, message: 'This upload has expired or was removed.' });

    return finished;
  } catch (error) {
    await discardUpload(db, item.key);
    throw error;
  }
}
