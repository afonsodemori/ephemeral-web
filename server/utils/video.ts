import { spawn } from 'node:child_process';
import { open } from 'node:fs/promises';
import { formatBytes } from '../../shared/utils/files';

// ffprobe and ffmpeg for videos (#77). Spec: docs/specs/files.md (Transcoding).
// Pure, kept free of Nitro auto-imports so unit tests can import it. ffmpeg is always spawned
// with an argument array, never through a shell, reads only local files, and gets its input
// format from the type detected at upload, never from the file's name.

/** The streams and format ffprobe reports, as far as these rules read them. */
export interface VideoProbe {
  streams: ProbeStream[];
  format: { duration?: string };
}

export interface ProbeStream {
  index: number;
  codec_type?: string;
  codec_name?: string;
  /** `hvc1`, `hev1`, `avc1`, `mp4a`… */
  codec_tag_string?: string;
  /** `High`, `Main 10`, `LC`… */
  profile?: string;
  /** H.264: 10 × the level (40 for 4.0). HEVC: 30 × the level (120 for 4.0). */
  level?: number;
  pix_fmt?: string;
  width?: number;
  height?: number;
  disposition?: { attached_pic?: number };
}

/**
 * The demuxer for each stored video and audio type: the input format is always forced, so ffmpeg
 * never guesses it from the bytes or the name. MP4, MOV, 3GP and M4A share the `mov` demuxer.
 * Audio is only ever remuxed to strip its metadata (#96).
 */
const INPUT_FORMATS: Record<string, string> = {
  'video/mp4': 'mov',
  'video/quicktime': 'mov',
  'video/3gpp': 'mov',
  'video/webm': 'matroska',
  'video/x-matroska': 'matroska',
  'video/x-msvideo': 'avi',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'mov',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/flac': 'flac',
};

/** The demuxer for a stored video or audio type. Throws for anything else. */
export function inputFormatFor(mime: string): string {
  const format = INPUT_FORMATS[mime];
  if (!format) throw new Error(`No input format for ${mime}`);
  return format;
}

/** Options every ffmpeg and ffprobe run starts with: no stdin, no banner, local files only. */
const SAFE_INPUT = ['-protocol_whitelist', 'file'];
const FFMPEG_BASE = ['-nostdin', '-hide_banner', '-loglevel', 'error'];

/** The video stream that is the picture: the first one, skipping cover art (attached pictures). */
export function videoStream(probe: VideoProbe): ProbeStream | undefined {
  return probe.streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
}

export function audioStream(probe: VideoProbe): ProbeStream | undefined {
  return probe.streams.find((s) => s.codec_type === 'audio');
}

/** Whether ffprobe found anything to play: a picture or a sound. Else the upload is refused (415). */
export function isReadableVideo(probe: VideoProbe): boolean {
  return videoStream(probe) !== undefined || audioStream(probe) !== undefined;
}

/** The duration in seconds, 0 when ffprobe gives none. */
export function durationSeconds(probe: VideoProbe): number {
  const duration = Number(probe.format.duration);
  return Number.isFinite(duration) && duration > 0 ? duration : 0;
}

/** 8-bit 4:2:0: what every browser decodes. 10-bit or 4:4:4 H.264 doesn't play everywhere. */
const BROWSER_PIX_FMTS = new Set(['yuv420p', 'yuvj420p']);

/**
 * Whether every current browser plays the original as it is, so the view page can play it
 * before the transcoded version is ready: an MP4 with 8-bit 4:2:0 H.264 and AAC or MP3 audio,
 * or a WebM with VP8, VP9 or AV1 and Opus or Vorbis. Either stream may be missing, not both.
 * Everything else (HEVC, MOV, MKV, AVI, 3GP) waits for the transcoded version.
 */
export function isBrowserPlayable(mime: string, probe: VideoProbe): boolean {
  const video = videoStream(probe);
  const audio = audioStream(probe);
  if (!video && !audio) return false;

  if (mime === 'video/mp4') {
    return (
      (!video || (video.codec_name === 'h264' && BROWSER_PIX_FMTS.has(video.pix_fmt ?? ''))) &&
      (!audio || audio.codec_name === 'aac' || audio.codec_name === 'mp3')
    );
  }
  if (mime === 'video/webm') {
    return (
      (!video || ['vp8', 'vp9', 'av1'].includes(video.codec_name ?? '')) &&
      (!audio || ['opus', 'vorbis'].includes(audio.codec_name ?? ''))
    );
  }
  return false;
}

/** The transcoded version's largest size, whatever the orientation: 1080p, landscape or portrait. */
export const MAX_LONG_EDGE = 1920;
export const MAX_SHORT_EDGE = 1080;
/** The poster's largest edge. */
export const POSTER_MAX_EDGE = 1280;

export interface TranscodePlan {
  /** The stream indexes to keep: the picture, and the first audio stream if any. */
  videoIndex: number;
  audioIndex: number | null;
  /** `copy`: already H.264 that browsers play, within 1080p. `encode`: libx264, scaled to fit. */
  video: 'copy' | 'encode';
  /** `copy`: already AAC. `encode`: to AAC. */
  audio: 'copy' | 'encode' | 'none';
}

/** Whether `stream` fits 1080p in either orientation. */
function fits1080p({ width = 0, height = 0 }: ProbeStream): boolean {
  return Math.max(width, height) <= MAX_LONG_EDGE && Math.min(width, height) <= MAX_SHORT_EDGE;
}

/**
 * How the transcoded MP4 is made from a probed original. Every video gets one (#77):
 * H.264 (8-bit 4:2:0, within 1080p) and AAC are copied as they are (a remux, seconds, no loss),
 * anything else is encoded. AVI is always encoded: its H.264, rare, often doesn't copy cleanly.
 * Null for a file without a picture: there's nothing to transcode.
 */
export function planTranscode(mime: string, probe: VideoProbe): TranscodePlan | null {
  const video = videoStream(probe);
  if (!video) return null;
  const audio = audioStream(probe);

  const copyVideo =
    mime !== 'video/x-msvideo' &&
    video.codec_name === 'h264' &&
    video.pix_fmt === 'yuv420p' &&
    (video.width ?? 0) > 0 &&
    fits1080p(video);

  return {
    videoIndex: video.index,
    audioIndex: audio?.index ?? null,
    video: copyVideo ? 'copy' : 'encode',
    audio: !audio ? 'none' : audio.codec_name === 'aac' ? 'copy' : 'encode',
  };
}

/**
 * Whether the job writes a transcoded MP4. Not for an MP4 that every browser already plays
 * (isBrowserPlayable()), within 1080p, with its index (`moov`) before the media: a copy would
 * hold the same packets in a new container, and duplicate the file on disk (docs/decisions.md).
 * Everything else gets one, a WebM too: AV1 and VP9 don't play on older Apple devices.
 */
export function needsTranscodedCopy(mime: string, probe: VideoProbe, indexFirst: boolean): boolean {
  const video = videoStream(probe);
  if (!video) return false;
  return !(mime === 'video/mp4' && indexFirst && isBrowserPlayable(mime, probe) && fits1080p(video));
}

/** Most top-level boxes read before giving up: real files have a handful. */
const MAX_BOXES = 64;

/**
 * Whether an MP4's index (`moov`) comes before its media (`mdat`), so playback starts before the
 * whole file is fetched (`+faststart`). Reads only the top-level box headers.
 */
export async function mp4IndexFirst(path: string): Promise<boolean> {
  const file = await open(path, 'r');
  try {
    const { size } = await file.stat();
    const header = Buffer.alloc(16);
    let offset = 0;
    for (let i = 0; i < MAX_BOXES && offset + 8 <= size; i++) {
      const { bytesRead } = await file.read(header, 0, 16, offset);
      if (bytesRead < 8) return false;
      const type = header.toString('latin1', 4, 8);
      if (type === 'moov') return true;
      if (type === 'mdat') return false;
      let boxSize = header.readUInt32BE(0);
      if (boxSize === 1) {
        if (bytesRead < 16) return false;
        boxSize = Number(header.readBigUInt64BE(8));
      }
      if (boxSize < 8) return false; // 0 (to the end of the file) or malformed
      offset += boxSize;
    }
    return false;
  } finally {
    await file.close();
  }
}

/** H.264 profiles as RFC 6381 `avc1.PPCC…`: profile_idc and constraint flags, in hex. */
const AVC_PROFILES: Record<string, string> = {
  'Constrained Baseline': '42E0',
  Baseline: '4200',
  Main: '4D00',
  Extended: '5800',
  High: '6400',
  'High 10': '6E00',
  'High 4:2:2': '7A00',
  'High 4:4:4 Predictive': 'F400',
};

/** HEVC profiles as `<profile_idc>.<compatibility flags, reversed, hex>`. */
const HEVC_PROFILES: Record<string, string> = { Main: '1.6', 'Main 10': '2.4', Rext: '4.10' };

const AV1_PROFILES: Record<string, string> = { Main: '0', High: '1', Professional: '2' };

/** 8, 10 or 12, from a pixel format such as `yuv420p10le`. */
function bitDepth(pixFmt = ''): string {
  if (pixFmt.includes('12')) return '12';
  return pixFmt.includes('10') ? '10' : '08';
}

const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');
const dec2 = (n: number) => String(n).padStart(2, '0');

/** A video stream's RFC 6381 codec, or null when it can't be named. */
function videoCodec(container: 'mp4' | 'webm', s: ProbeStream): string | null {
  const level = s.level !== undefined && s.level > 0 ? s.level : null;
  switch (s.codec_name) {
    case 'h264': {
      const profile = AVC_PROFILES[s.profile ?? ''];
      return container === 'mp4' && profile && level ? `avc1.${profile}${hex2(level)}` : null;
    }
    case 'hevc': {
      const profile = HEVC_PROFILES[s.profile ?? ''];
      const tag = s.codec_tag_string === 'hev1' ? 'hev1' : 'hvc1';
      return container === 'mp4' && profile && level ? `${tag}.${profile}.L${level}.B0` : null;
    }
    case 'av1': {
      const profile = AV1_PROFILES[s.profile ?? ''] ?? '0';
      return `av01.${profile}.${dec2(level ?? 8)}M.${bitDepth(s.pix_fmt)}`;
    }
    case 'vp9':
      return container === 'webm' ? 'vp9' : `vp09.00.10.${bitDepth(s.pix_fmt)}`;
    case 'vp8':
      return container === 'webm' ? 'vp8' : null;
    default:
      return null;
  }
}

const AAC_PROFILES: Record<string, string> = { LC: 'mp4a.40.2', 'HE-AAC': 'mp4a.40.5', 'HE-AACv2': 'mp4a.40.29' };

/** An audio stream's RFC 6381 codec, or null when it can't be named. */
function audioCodec(container: 'mp4' | 'webm', s: ProbeStream): string | null {
  const mp4: Record<string, string> = {
    mp3: 'mp4a.6B',
    opus: 'opus',
    flac: 'flac',
    alac: 'alac',
    ac3: 'ac-3',
    eac3: 'ec-3',
  };
  const webm: Record<string, string> = { opus: 'opus', vorbis: 'vorbis' };
  if (container === 'mp4' && s.codec_name === 'aac') return AAC_PROFILES[s.profile ?? ''] ?? 'mp4a.40.2';
  return (container === 'mp4' ? mp4 : webm)[s.codec_name ?? ''] ?? null;
}

/**
 * An MP4 or WebM original's codecs for `canPlayType('video/mp4; codecs="…"')`: the picture's,
 * then the sound's (`hvc1.1.6.L120.B0,mp4a.40.2`). The view page plays the original early in a
 * browser that says it plays them, an HEVC iPhone video in Safari for one. Null for other
 * containers (browsers don't answer for MOV the way they play it) or a codec it can't name.
 */
export function originalCodecs(mime: string, probe: VideoProbe): string | null {
  const container = mime === 'video/mp4' ? 'mp4' : mime === 'video/webm' ? 'webm' : null;
  const video = videoStream(probe);
  if (!container || !video) return null;
  const audio = audioStream(probe);
  const codecs = [videoCodec(container, video), ...(audio ? [audioCodec(container, audio)] : [])];
  return codecs.every((codec) => codec !== null) ? codecs.join(',') : null;
}

/** Whether a plan only copies streams into a new MP4. */
export const isRemux = (plan: TranscodePlan) => plan.video === 'copy' && plan.audio !== 'encode';

/**
 * Scales down to fit `long`×`short` in the picture's own orientation, never up, to even
 * dimensions (4:2:0 needs them). ffmpeg rotates the picture upright before filtering.
 */
function fitFilter(long: number, short: number): string {
  const w = `min(iw,if(gte(iw,ih),${long},${short}))`;
  const h = `min(ih,if(gte(iw,ih),${short},${long}))`;
  return `scale=w='${w}':h='${h}':force_original_aspect_ratio=decrease:force_divisible_by=2`;
}

export interface JobPaths {
  input: string;
  output: string;
  /** The demuxer, from inputFormatFor(). */
  inputFormat: string;
}

/**
 * ffmpeg's arguments for the transcoded MP4. `-map_metadata -1` drops the container's
 * metadata (GPS, device, capture date) and `+faststart` puts the index first, so playback
 * starts before the whole file is fetched. `-progress pipe:1` feeds the stall watchdog.
 */
export function transcodeArgs(plan: TranscodePlan, { input, output, inputFormat }: JobPaths): string[] {
  const args = [...FFMPEG_BASE, ...SAFE_INPUT, '-f', inputFormat, '-i', input, '-map', `0:${plan.videoIndex}`];
  if (plan.audioIndex !== null) args.push('-map', `0:${plan.audioIndex}`);
  args.push('-map_metadata', '-1', '-map_chapters', '-1');

  if (plan.video === 'copy') args.push('-c:v', 'copy');
  else {
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p');
    args.push('-vf', fitFilter(MAX_LONG_EDGE, MAX_SHORT_EDGE));
  }
  if (plan.audio === 'copy') args.push('-c:a', 'copy');
  else if (plan.audio === 'encode') args.push('-c:a', 'aac', '-b:a', '128k');

  args.push('-movflags', '+faststart', '-threads', '2', '-progress', 'pipe:1', '-nostats', '-f', 'mp4', '-y', output);
  return args;
}

/**
 * The muxer that writes each stored video and audio type back, for the metadata strip (#96),
 * with its own options: an MP4 gets its index first; an MP3 gets neither ID3 tag.
 */
const STRIP_OUTPUTS: Record<string, { format: string; options?: string[] }> = {
  'video/mp4': { format: 'mp4', options: ['-movflags', '+faststart'] },
  'video/quicktime': { format: 'mov' },
  'video/3gpp': { format: '3gp' },
  'video/webm': { format: 'webm' },
  'video/x-matroska': { format: 'matroska' },
  'video/x-msvideo': { format: 'avi' },
  'audio/mpeg': { format: 'mp3', options: ['-id3v2_version', '0', '-write_id3v1', '0'] },
  'audio/mp4': { format: 'ipod' },
  'audio/ogg': { format: 'ogg' },
  'audio/wav': { format: 'wav' },
  'audio/flac': { format: 'flac' },
};

/** Whether a stored type has its metadata stripped by stripArgs(). */
export const isStrippableMedia = (mime: string) => mime in STRIP_OUTPUTS;

/**
 * ffmpeg's arguments to strip a video's or audio file's metadata (#96): a remux (`-c copy`, no
 * re-encoding) into the same container. Global, stream and chapter metadata are dropped, and so
 * are the streams that only carry metadata: a video keeps its pictures (never cover art),
 * sound and subtitles, and drops data tracks (an iPhone's location samples) and attachments;
 * audio keeps only its sound. `+bitexact` keeps ffmpeg from writing its own name in.
 */
export function stripArgs(mime: string, { input, output, inputFormat }: JobPaths): string[] {
  const out = STRIP_OUTPUTS[mime];
  if (!out) throw new Error(`No strip output for ${mime}`);
  const maps = mime.startsWith('video/') ? ['-map', '0:V?', '-map', '0:a?', '-map', '0:s?'] : ['-map', '0:a'];
  return [
    ...FFMPEG_BASE,
    ...SAFE_INPUT,
    '-f',
    inputFormat,
    '-i',
    input,
    ...maps,
    '-c',
    'copy',
    '-map_metadata',
    '-1',
    '-map_chapters',
    '-1',
    '-fflags',
    '+bitexact',
    ...(out.options ?? []),
    '-progress',
    'pipe:1',
    '-nostats',
    '-f',
    out.format,
    '-y',
    output,
  ];
}

/** A strip's hard cap: a remux only copies bytes, and the stall watchdog catches a hang sooner. */
export const STRIP_TIMEOUT_MS = 30 * 60_000;

/** The poster's position: 1 s in, or the first frame of a shorter clip. */
export function posterTime(probe: VideoProbe): number {
  return durationSeconds(probe) > 1 ? 1 : 0;
}

/** ffmpeg's arguments for the poster: one JPEG frame, fitted to `POSTER_MAX_EDGE`, no metadata. */
export function posterArgs(plan: TranscodePlan, seconds: number, { input, output, inputFormat }: JobPaths): string[] {
  return [
    ...FFMPEG_BASE,
    ...SAFE_INPUT,
    '-ss',
    String(seconds),
    '-f',
    inputFormat,
    '-i',
    input,
    '-map',
    `0:${plan.videoIndex}`,
    '-frames:v',
    '1',
    '-vf',
    fitFilter(POSTER_MAX_EDGE, POSTER_MAX_EDGE),
    '-map_metadata',
    '-1',
    '-c:v',
    'mjpeg',
    '-q:v',
    '4',
    '-threads',
    '2',
    '-update',
    '1',
    '-f',
    'image2',
    '-y',
    output,
  ];
}

/** What a job does, for its log line. */
export type JobKind = 'encode' | 'remux' | 'remux, audio to AAC' | 'poster only';

export function jobKind(plan: TranscodePlan, needsTranscode: boolean): JobKind {
  if (!needsTranscode) return 'poster only';
  if (plan.video === 'encode') return 'encode';
  return isRemux(plan) ? 'remux' : 'remux, audio to AAC';
}

export interface PictureInfo {
  codec: string;
  width: number;
  height: number;
}

/** The picture's codec and coded size, for the log. */
export function pictureInfo(probe: VideoProbe): PictureInfo | null {
  const video = videoStream(probe);
  return video ? { codec: video.codec_name ?? '?', width: video.width ?? 0, height: video.height ?? 0 } : null;
}

const picture = (info: PictureInfo | null) => (info ? `${info.codec} ${info.width}x${info.height}` : '?');

/** `0.4 s`, `37 s`, `2 min 5 s`, `1 h 2 min`. */
export function formatSeconds(seconds: number): string {
  if (seconds < 10) return `${Math.round(seconds * 10) / 10} s`;
  if (seconds < 60) return `${Math.round(seconds)} s`;
  if (seconds < 3600) {
    const s = Math.round(seconds % 60);
    return `${Math.floor(seconds / 60)} min${s ? ` ${s} s` : ''}`;
  }
  const min = Math.round((seconds % 3600) / 60);
  return `${Math.floor(seconds / 3600)} h${min ? ` ${min} min` : ''}`;
}

/**
 * A job's numbers for its log line. Never a key or a file name: codecs, sizes and times
 * don't identify a file.
 */
export interface JobStats {
  kind: JobKind;
  input: PictureInfo | null;
  /** The transcoded picture; null for a poster-only job, or when it couldn't be probed. */
  output: PictureInfo | null;
  durationSeconds: number;
  elapsedMs: number;
  originalBytes: number;
  /** The transcoded MP4's size; null for a poster-only job. */
  outputBytes: number | null;
  /** Jobs still waiting. */
  queued: number;
}

/**
 * `[video] done: encode hevc 1920x1080 → h264 1920x1080, 1 min 51 s of video in 37 s (3.0× realtime),
 * 186.6 MB → 58 MB (31%), queue 2`.
 */
export function jobDoneLine(stats: JobStats): string {
  const elapsed = formatSeconds(stats.elapsedMs / 1000);
  if (stats.kind === 'poster only') {
    return `[video] done: poster only (MP4 already plays everywhere), ${elapsed}, queue ${stats.queued}`;
  }
  const speed =
    stats.durationSeconds > 0 && stats.elapsedMs > 0
      ? ` (${(stats.durationSeconds / (stats.elapsedMs / 1000)).toFixed(1)}× realtime)`
      : '';
  const sizes =
    stats.outputBytes === null
      ? formatBytes(stats.originalBytes)
      : `${formatBytes(stats.originalBytes)} → ${formatBytes(stats.outputBytes)} (${Math.round((stats.outputBytes / stats.originalBytes) * 100)}%)`;
  return (
    `[video] done: ${stats.kind} ${picture(stats.input)} → ${picture(stats.output)}, ` +
    `${formatSeconds(stats.durationSeconds)} of video in ${elapsed}${speed}, ${sizes}, queue ${stats.queued}`
  );
}

/**
 * `[video] failed after 12 s: encode hevc 1920x1080, 1 min 51 s of video, 186.6 MB, queue 2; the original
 * stays (<reason>)`. The caller redacts `reason` (paths, the key).
 */
export function jobFailedLine(stats: Omit<JobStats, 'output' | 'outputBytes'>, reason: string): string {
  return (
    `[video] failed after ${formatSeconds(stats.elapsedMs / 1000)}: ${stats.kind} ${picture(stats.input)}, ` +
    `${formatSeconds(stats.durationSeconds)} of video, ${formatBytes(stats.originalBytes)}, queue ${stats.queued}; ` +
    `the original stays (${reason})`
  );
}

/** ffprobe's arguments: streams and format as JSON, the input format forced. */
export function probeArgs(input: string, inputFormat: string): string[] {
  return ['-v', 'error', ...SAFE_INPUT, '-f', inputFormat, '-show_streams', '-show_format', '-of', 'json', input];
}

/** How long probing a finished upload may take. */
export const PROBE_TIMEOUT_MS = 30_000;
/** A job whose ffmpeg reports no progress for this long is killed. */
export const STALL_MS = 5 * 60_000;
/** The poster is one frame: it never needs long. */
export const POSTER_TIMEOUT_MS = 2 * 60_000;

/** A transcode's hard cap: 4× the video's duration, at least 30 minutes. Length itself isn't limited. */
export function transcodeTimeoutMs(probe: VideoProbe): number {
  return Math.max(30 * 60_000, Math.ceil(durationSeconds(probe) * 4 * 1000));
}

/**
 * The output position in a chunk of ffmpeg's `-progress` output (`out_time_us=…` lines), in
 * microseconds, or null when the chunk has none (or only `N/A`). The last one counts.
 */
export function progressPosition(chunk: string): number | null {
  let position: number | null = null;
  for (const match of chunk.matchAll(/^out_time_us=(\d+)$/gm)) position = Number(match[1]);
  return position;
}

export class ProcessError extends Error {
  constructor(
    message: string,
    /** The first line of stderr, for one log line. It may hold paths: redact before logging. */
    readonly stderrLine: string,
  ) {
    super(message);
  }
}

export interface RunOptions {
  /** Killed (SIGKILL) after this long, whatever happens. */
  maxMs: number;
  /** Killed when the progress position doesn't advance for this long. Needs `-progress pipe:1`. */
  stallMs?: number;
  /** Kills the process when aborted (the item was deleted). */
  signal?: AbortSignal;
  /** Runs under `nice -n 10`, so the app stays responsive. */
  nice?: boolean;
}

/** Most stdout kept: ffprobe's JSON. ffmpeg's progress is read as it comes and dropped. */
const MAX_STDOUT_BYTES = 4 * 1024 * 1024;

/**
 * Runs `command` with `args`, never through a shell, and resolves with its stdout. Rejects with
 * a ProcessError on a non-zero exit, a timeout, a stall or an abort (the process gets SIGKILL),
 * and with the spawn error itself when the command can't start.
 */
export function runProcess(command: string, args: string[], options: RunOptions): Promise<string> {
  const [file, argv] = options.nice ? ['nice', ['-n', '10', command, ...args]] : [command, args];

  return new Promise((resolve, reject) => {
    const child = spawn(file, argv, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let reason: string | null = null;
    let lastPosition = -1;

    const kill = (why: string) => {
      reason ??= why;
      child.kill('SIGKILL');
    };
    const hardTimer = setTimeout(() => kill('timed out'), options.maxMs);
    let stallTimer = options.stallMs ? setTimeout(() => kill('stalled'), options.stallMs) : undefined;
    const onAbort = () => kill('cancelled');
    if (options.signal?.aborted) onAbort();
    options.signal?.addEventListener('abort', onAbort);

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      if (stdout.length < MAX_STDOUT_BYTES) stdout += chunk;
      if (!options.stallMs) return;
      const position = progressPosition(chunk);
      if (position !== null && position > lastPosition) {
        lastPosition = position;
        clearTimeout(stallTimer);
        stallTimer = setTimeout(() => kill('stalled'), options.stallMs);
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      if (stderr.length < 4096) stderr += chunk;
    });

    const done = () => {
      clearTimeout(hardTimer);
      clearTimeout(stallTimer);
      options.signal?.removeEventListener('abort', onAbort);
    };
    // Not a ProcessError: a missing ffmpeg is the server's fault, never the file's.
    child.on('error', (error) => {
      done();
      reject(error);
    });
    child.on('close', (code) => {
      done();
      const line = stderr.trim().split('\n')[0] ?? '';
      if (reason) reject(new ProcessError(`${command} ${reason}`, line));
      else if (code !== 0) reject(new ProcessError(`${command} exited with ${code}`, line));
      else resolve(stdout);
    });
  });
}

/** Probes a video with ffprobe. Rejects when ffprobe can't read it. */
export async function probeVideo(input: string, mime: string): Promise<VideoProbe> {
  const stdout = await runProcess('ffprobe', probeArgs(input, inputFormatFor(mime)), { maxMs: PROBE_TIMEOUT_MS });
  const parsed = JSON.parse(stdout) as Partial<VideoProbe>;
  return { streams: Array.isArray(parsed.streams) ? parsed.streams : [], format: parsed.format ?? {} };
}
