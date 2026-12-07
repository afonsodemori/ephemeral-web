import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { beforeEach, describe, expect, it } from 'vitest';
import { items, type NewItem } from '../../server/db/schema';
import { openDb, type Db } from '../../server/db/client';
import {
  deleteOwnItem,
  failVideoJob,
  finishVideoJob,
  isLive,
  listLiveItems,
  markPosterReady,
  purgeExpired,
  requeueRunningJobs,
  returnVideoJob,
  takeNextVideoJob,
  tombstone,
} from '../../server/utils/items';
import { upsertUser } from '../../server/utils/users';
import { migrationsDir, tempDbPath } from '../helpers/env';

// The video job queue (#77): one worker takes the oldest queued video and runs it.

let db: Db;
const now = new Date('2026-12-07T12:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);

beforeEach(() => {
  db = openDb(tempDbPath());
  migrate(db, { migrationsFolder: migrationsDir });
  upsertUser(db, { provider: 'google', providerUserId: 'alice' }); // id 1
});

/** A live video, uploaded `uploadedOffsetMs` from now, whose job is queued. */
function video(key: string, uploadedOffsetMs: number, fields: Partial<NewItem> = {}) {
  db.insert(items)
    .values({
      key,
      kind: 'file',
      fileName: `${key}.mov`,
      fileSize: 1000,
      mimeType: 'video/quicktime',
      uploadedAt: at(uploadedOffsetMs),
      createdBy: 1,
      createdAt: at(uploadedOffsetMs - 1000),
      expiresAt: at(DAY_MS),
      transcodeStatus: 'queued',
      originalPlayable: false,
      ...fields,
    })
    .run();
}

const row = (key: string) => db.select().from(items).where(eq(items.key, key)).get()!;

describe('takeNextVideoJob', () => {
  it('takes the oldest upload first and sets it running', () => {
    video('Newer01', -1000);
    video('Older01', -5000);

    expect(takeNextVideoJob(db, now)).toEqual({ key: 'Older01', mimeType: 'video/quicktime', needsTranscode: true });
    expect(row('Older01').transcodeStatus).toBe('running');
    expect(takeNextVideoJob(db, now)?.key).toBe('Newer01');
    expect(takeNextVideoJob(db, now)).toBeUndefined();
  });

  it('says whether the job makes a copy, counting rows from before `needs_transcode` as making one', () => {
    video('NoCopy01', -3000, { needsTranscode: false });
    video('OldRow01', -2000, { needsTranscode: null });

    expect(takeNextVideoJob(db, now)?.needsTranscode).toBe(false);
    expect(takeNextVideoJob(db, now)?.needsTranscode).toBe(true);
  });

  it('skips videos that are disabled, expired or tombstoned, and jobs not queued', () => {
    video('Disabled', -9000, { disabledAt: at(-1) });
    video('Expired1', -8000, { expiresAt: at(-1) });
    video('Tombston', -7000, { purgedAt: at(-1) });
    video('Failed01', -6000, { transcodeStatus: 'failed' });
    video('Done0001', -5000, { transcodeStatus: 'done' });

    expect(takeNextVideoJob(db, now)).toBeUndefined();
  });
});

describe('a running job', () => {
  it('records its poster, then finishes: done, size and time set, the item still live', () => {
    video('Video001', -1000);
    takeNextVideoJob(db, now);

    expect(markPosterReady(db, 'Video001', at(1))).toBe(true);
    expect(finishVideoJob(db, 'Video001', 420, at(2))).toBe(true);

    expect(row('Video001')).toMatchObject({
      transcodeStatus: 'done',
      transcodedSize: 420,
      transcodedAt: at(2),
      posterAt: at(1),
    });
  });

  it('finishes a job that only wrote a poster, without a transcoded size or time', () => {
    video('NoCopy01', -1000, { needsTranscode: false });
    takeNextVideoJob(db, now);

    expect(finishVideoJob(db, 'NoCopy01', null, at(2))).toBe(true);

    expect(row('NoCopy01')).toMatchObject({ transcodeStatus: 'done', transcodedSize: null, transcodedAt: null });
  });

  it('fails without taking the item down: the original stays live', () => {
    video('Video001', -1000);
    takeNextVideoJob(db, now);

    expect(failVideoJob(db, 'Video001')).toBe(true);

    const failed = row('Video001');
    expect(failed.transcodeStatus).toBe('failed');
    expect(isLive(failed, now)).toBe(true);
    expect(failed.fileName).toBe('Video001.mov');
  });

  it('updates nothing once its item was deleted or purged meanwhile', () => {
    video('Deleted1', -2000);
    video('Purged01', -1000);
    takeNextVideoJob(db, now);
    takeNextVideoJob(db, now);

    expect(deleteOwnItem(db, 'Deleted1', 1, now)).toBe(true);
    expect(tombstone(db, 'Purged01', now)).toBe(true);

    for (const key of ['Deleted1', 'Purged01']) {
      expect(markPosterReady(db, key, now)).toBe(false);
      expect(finishVideoJob(db, key, 1, now)).toBe(false);
      expect(failVideoJob(db, key)).toBe(false);
      expect(row(key)).toMatchObject({ transcodeStatus: null, transcodedAt: null, posterAt: null });
    }
  });

  it('goes back to the queue when the disk lacks room', () => {
    video('Video001', -1000);
    takeNextVideoJob(db, now);

    expect(returnVideoJob(db, 'Video001')).toBe(true);
    expect(row('Video001').transcodeStatus).toBe('queued');
  });
});

describe('requeueRunningJobs', () => {
  it('puts jobs a restart interrupted back in the queue, and leaves the others', () => {
    video('Running1', -3000, { transcodeStatus: 'running' });
    video('Done0001', -2000, { transcodeStatus: 'done' });
    video('Failed01', -1000, { transcodeStatus: 'failed' });

    expect(requeueRunningJobs(db)).toBe(1);

    expect(row('Running1').transcodeStatus).toBe('queued');
    expect(row('Done0001').transcodeStatus).toBe('done');
    expect(row('Failed01').transcodeStatus).toBe('failed');
  });
});

describe('tombstones', () => {
  it('clear the job state so a purged video leaves the queue, and keep the transcoded size', () => {
    video('Expired1', -1000, { expiresAt: at(-1), transcodedSize: 77, originalCodecs: 'hvc1', needsTranscode: true });

    purgeExpired(db, now);

    expect(row('Expired1')).toMatchObject({
      transcodeStatus: null,
      originalPlayable: null,
      originalCodecs: null,
      needsTranscode: null,
      transcodedSize: 77,
      purgedAt: now,
    });
  });
});

describe('listLiveItems', () => {
  it('gives the dashboard each video’s job status', () => {
    video('Queued01', -2000);
    video('Plain001', -1000, { transcodeStatus: null, mimeType: 'image/png' });
    video('NoCopy01', -500, { needsTranscode: false });

    const listed = listLiveItems(db, 1, now);

    // Its job only writes a poster: nothing for the owner to wait for.
    expect(listed.find((item) => item.key === 'NoCopy01')?.transcodeStatus).toBeNull();
    expect(listed.find((item) => item.key === 'Queued01')?.transcodeStatus).toBe('queued');
    expect(listed.find((item) => item.key === 'Plain001')?.transcodeStatus).toBeNull();
  });
});
