import type { VideoInfo } from '../../shared/types/items';
import { acceptedFileType } from '../../shared/utils/files';
import { contentUrlWith } from '../../shared/utils/item-urls';
import type { Item } from '../db/schema';

// What the view page learns about a video's versions (#77). Pure, no Nitro imports.

type VideoColumns = Pick<
  Item,
  | 'mimeType'
  | 'transcodeStatus'
  | 'originalPlayable'
  | 'originalCodecs'
  | 'needsTranscode'
  | 'transcodedSize'
  | 'transcodedAt'
  | 'posterAt'
>;

/**
 * A video's versions, with URLs built on `contentUrl`: the plain content URL, or a protected
 * file's signed one (its signature covers the key only, so `&transcoded` and `&poster` work too).
 * Undefined for anything but a video.
 */
export function videoInfoFor(item: VideoColumns, contentUrl: string): VideoInfo | undefined {
  if (!item.mimeType || acceptedFileType(item.mimeType)?.class !== 'video') return undefined;
  const done = item.transcodeStatus === 'done' && item.transcodedSize !== null && item.transcodedAt !== null;
  return {
    status: item.transcodeStatus,
    originalPlayable: item.originalPlayable === true,
    originalCodecs: item.originalCodecs,
    // Rows from before `needs_transcode` existed always got a copy. No job (no picture): no copy.
    transcodes: item.transcodeStatus !== null && item.needsTranscode !== false,
    transcoded: done ? { size: item.transcodedSize!, contentUrl: contentUrlWith(contentUrl, 'transcoded') } : null,
    posterUrl: item.posterAt ? contentUrlWith(contentUrl, 'poster') : null,
  };
}
