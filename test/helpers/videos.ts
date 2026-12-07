import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Real videos for the transcoding tests (#77), made with ffmpeg at test time into a temporary
// folder: there are no binary fixtures in git. Each is 2 s of ffmpeg's test pattern, 320×240, 10 fps.

const dir = mkdtempSync(join(tmpdir(), 'ephemeral-videos-'));
const PICTURE = ['-f', 'lavfi', '-i', 'testsrc=duration=2:size=320x240:rate=10'];
const SOUND = ['-f', 'lavfi', '-i', 'sine=duration=2'];

/** What a phone writes in a video's metadata: the ISO 6709 location ffmpeg keeps as `location`. */
export const VIDEO_LOCATION = '+48.8566+002.3522/';

function run(command: string, args: string[]): Buffer {
  const result = spawnSync(command, args, { maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${command} failed: ${result.stderr.toString()}`);
  return result.stdout;
}

const made = new Map<string, Buffer>();

/** Runs ffmpeg into `<dir>/<name>` once and returns the bytes. */
function make(name: string, args: string[]): Buffer {
  let bytes = made.get(name);
  if (!bytes) {
    const out = join(dir, name);
    run('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', ...args, out]);
    bytes = readFileSync(out);
    made.set(name, bytes);
  }
  return bytes;
}

export const videos = {
  /** An iPhone-style MOV: HEVC and AAC, with a location. Browsers don't all play it. */
  hevcMov: () =>
    make('hevc.mov', [
      ...PICTURE,
      ...SOUND,
      '-c:v',
      'libx265',
      '-x265-params',
      'log-level=error',
      '-pix_fmt',
      'yuv420p',
      '-tag:v',
      'hvc1',
      '-c:a',
      'aac',
      '-metadata',
      `location=${VIDEO_LOCATION}`,
      '-shortest',
    ]),
  /** H.264 and AAC in an MP4, its index first (`+faststart`): every browser plays it as it is, so no copy. */
  h264Mp4Faststart: () =>
    make('h264-faststart.mp4', [
      ...PICTURE,
      ...SOUND,
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-shortest',
      '-movflags',
      '+faststart',
    ]),
  /** HEVC and AAC in an MP4, as some phones write it: plays in Safari, not everywhere. */
  hevcMp4: () =>
    make('hevc.mp4', [
      ...PICTURE,
      ...SOUND,
      '-c:v',
      'libx265',
      '-x265-params',
      'log-level=error',
      '-pix_fmt',
      'yuv420p',
      '-tag:v',
      'hvc1',
      '-c:a',
      'aac',
      '-shortest',
    ]),
  /** H.264 and AAC in an MP4, its index at the end (ffmpeg's default): every browser plays it. */
  h264Mp4: () =>
    make('h264.mp4', [...PICTURE, ...SOUND, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest']),
  /** The same, with noise so it's large enough to need many chunks (about 1 MB). */
  largeH264Mp4: () =>
    make('large.mp4', [
      ...PICTURE,
      ...SOUND,
      '-vf',
      'noise=alls=40:allf=t',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '20',
      '-c:a',
      'aac',
      '-shortest',
    ]),
  /** H.264 in a MOV: remuxed, never re-encoded. */
  h264Mov: () => make('h264.mov', [...PICTURE, '-c:v', 'libx264', '-pix_fmt', 'yuv420p']),
  /** H.264 in Matroska. */
  h264Mkv: () => make('h264.mkv', [...PICTURE, '-c:v', 'libx264', '-pix_fmt', 'yuv420p']),
  /** VP9 and Opus in a WebM: every browser plays it. */
  vp9Webm: () => make('vp9.webm', [...PICTURE, ...SOUND, '-c:v', 'libvpx-vp9', '-c:a', 'libopus', '-shortest']),
  /** MPEG-4 Part 2 and MP3 in an AVI. */
  mpeg4Avi: () => make('mpeg4.avi', [...PICTURE, ...SOUND, '-c:v', 'mpeg4', '-c:a', 'libmp3lame', '-shortest']),
};

/** The title the audio fixtures carry, with an artist (and, in the MP3 and the FLAC, cover art). */
export const AUDIO_TITLE = 'Voice memo at the pier';
const AUDIO_TAGS = ['-metadata', `title=${AUDIO_TITLE}`, '-metadata', 'artist=Jane Doe'];
const SINE = ['-f', 'lavfi', '-i', 'sine=duration=1'];

/** One JPEG frame as cover art: the second input, mapped as an attached picture. */
function withCover(): string[] {
  make('cover.jpg', ['-f', 'lavfi', '-i', 'color=c=red:s=16x16', '-frames:v', '1']);
  return ['-i', join(dir, 'cover.jpg'), '-map', '0:a', '-map', '1:v', '-c:v', 'copy', '-disposition:v', 'attached_pic'];
}

/** Real audio with tags, for the metadata strip (#96): 1 s of a sine. */
export const audio = {
  mp3WithTags: () => make('tagged.mp3', [...SINE, ...withCover(), '-c:a', 'libmp3lame', ...AUDIO_TAGS]),
  flacWithTags: () => make('tagged.flac', [...SINE, ...withCover(), ...AUDIO_TAGS]),
  m4aWithTags: () => make('tagged.m4a', [...SINE, '-c:a', 'aac', ...AUDIO_TAGS, '-f', 'ipod']),
};

let probed = 0;

/** ffprobe's streams and format (with its tags) for `bytes`. */
export function probeBytes(bytes: Buffer): {
  streams: { codec_type: string; codec_name: string; width?: number; height?: number }[];
  format: { format_name: string; tags?: Record<string, string> };
} {
  const path = join(dir, `probe-${++probed}`);
  writeFileSync(path, bytes);
  return JSON.parse(
    run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path]).toString(),
  ) as ReturnType<typeof probeBytes>;
}

/** An MD5 of the video stream's packets: equal for a remux, different after re-encoding. */
export function videoPacketsHash(bytes: Buffer): string {
  const path = join(dir, `hash-${++probed}`);
  writeFileSync(path, bytes);
  return run('ffmpeg', ['-nostdin', '-loglevel', 'error', '-i', path, '-map', '0:v', '-c', 'copy', '-f', 'md5', '-'])
    .toString()
    .trim();
}

/** The types of an MP4's top-level boxes, in order (`ftyp`, `moov`, `mdat`…). */
export function topLevelBoxes(bytes: Buffer): string[] {
  const boxes: string[] = [];
  for (let offset = 0; offset + 8 <= bytes.length;) {
    let size = bytes.readUInt32BE(offset);
    if (size === 1) size = Number(bytes.readBigUInt64BE(offset + 8));
    boxes.push(bytes.toString('latin1', offset + 4, offset + 8));
    if (size < 8) break;
    offset += size;
  }
  return boxes;
}
