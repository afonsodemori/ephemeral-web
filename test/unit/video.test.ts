import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  durationSeconds,
  formatSeconds,
  inputFormatFor,
  jobDoneLine,
  jobFailedLine,
  jobKind,
  pictureInfo,
  isBrowserPlayable,
  isReadableVideo,
  isRemux,
  mp4IndexFirst,
  needsTranscodedCopy,
  originalCodecs,
  planTranscode,
  posterArgs,
  posterTime,
  probeArgs,
  ProcessError,
  progressPosition,
  runProcess,
  stripArgs,
  transcodeArgs,
  transcodeTimeoutMs,
  type ProbeStream,
  type VideoProbe,
} from '../../server/utils/video';
import { videoInfoFor } from '../../server/utils/video-info';

const video = (codec: string, extra: Partial<ProbeStream> = {}): ProbeStream => ({
  index: 0,
  codec_type: 'video',
  codec_name: codec,
  pix_fmt: 'yuv420p',
  width: 1920,
  height: 1080,
  ...extra,
});
const audio = (codec: string, index = 1): ProbeStream => ({ index, codec_type: 'audio', codec_name: codec });
const probe = (streams: ProbeStream[], duration = '12.5'): VideoProbe => ({ streams, format: { duration } });

const PATHS = {
  input: '/data/uploads/AbC123x',
  output: '/data/uploads/.partial/AbC123x.transcoded.mp4',
  inputFormat: 'mov',
};

describe('isBrowserPlayable', () => {
  it.each([
    ['H.264 + AAC MP4', 'video/mp4', [video('h264'), audio('aac')]],
    ['H.264 + MP3 MP4', 'video/mp4', [video('h264'), audio('mp3')]],
    ['silent H.264 MP4', 'video/mp4', [video('h264')]],
    ['audio-only MP4 (a video brand)', 'video/mp4', [audio('aac', 0)]],
    ['VP9 + Opus WebM', 'video/webm', [video('vp9'), audio('opus')]],
    ['VP8 + Vorbis WebM', 'video/webm', [video('vp8'), audio('vorbis')]],
    ['AV1 WebM', 'video/webm', [video('av1')]],
  ])('is true for %s', (_, mime, streams) => {
    expect(isBrowserPlayable(mime, probe(streams))).toBe(true);
  });

  it.each([
    ['HEVC MP4', 'video/mp4', [video('hevc'), audio('aac')]],
    ['10-bit H.264 MP4', 'video/mp4', [video('h264', { pix_fmt: 'yuv420p10le' }), audio('aac')]],
    ['H.264 + Opus MP4', 'video/mp4', [video('h264'), audio('opus')]],
    ['H.264 MOV', 'video/quicktime', [video('h264'), audio('aac')]],
    ['H.264 MKV', 'video/x-matroska', [video('h264'), audio('aac')]],
    ['MPEG-4 Part 2 AVI', 'video/x-msvideo', [video('mpeg4')]],
    ['H.264 in a WebM', 'video/webm', [video('h264')]],
    ['no streams', 'video/mp4', []],
  ])('is false for %s', (_, mime, streams) => {
    expect(isBrowserPlayable(mime, probe(streams))).toBe(false);
  });

  it('skips cover art for the picture', () => {
    const cover = video('mjpeg', { index: 0, disposition: { attached_pic: 1 } });
    expect(isBrowserPlayable('video/mp4', probe([cover, { ...video('h264'), index: 1 }]))).toBe(true);
  });
});

describe('isReadableVideo', () => {
  it('needs a picture or a sound', () => {
    expect(isReadableVideo(probe([video('h264')]))).toBe(true);
    expect(isReadableVideo(probe([audio('aac', 0)]))).toBe(true);
    expect(isReadableVideo(probe([{ index: 0, codec_type: 'data' }]))).toBe(false);
    expect(isReadableVideo(probe([]))).toBe(false);
  });
});

describe('planTranscode', () => {
  it('remuxes H.264 within 1080p with AAC', () => {
    const plan = planTranscode('video/mp4', probe([video('h264'), audio('aac')]))!;
    expect(plan).toEqual({ videoIndex: 0, audioIndex: 1, video: 'copy', audio: 'copy' });
    expect(isRemux(plan)).toBe(true);
  });

  it('remuxes portrait 1080p H.264 (fits in either orientation)', () => {
    const plan = planTranscode('video/quicktime', probe([video('h264', { width: 1080, height: 1920 })]))!;
    expect(plan).toMatchObject({ video: 'copy', audio: 'none' });
  });

  it.each([
    ['H.264 4K', 'video/mp4', [video('h264', { width: 3840, height: 2160 }), audio('aac')]],
    ['HEVC MOV', 'video/quicktime', [video('hevc'), audio('aac')]],
    ['VP9 WebM', 'video/webm', [video('vp9'), audio('opus')]],
    ['MPEG-4 Part 2 AVI', 'video/x-msvideo', [video('mpeg4'), audio('mp3')]],
    ['H.264 in an AVI', 'video/x-msvideo', [video('h264'), audio('aac')]],
    ['10-bit H.264', 'video/mp4', [video('h264', { pix_fmt: 'yuv420p10le' })]],
  ])('encodes %s', (_, mime, streams) => {
    expect(planTranscode(mime, probe(streams))!.video).toBe('encode');
  });

  it('copies H.264 and encodes MP3 to AAC', () => {
    const plan = planTranscode('video/x-matroska', probe([video('h264'), audio('mp3')]))!;
    expect(plan).toMatchObject({ video: 'copy', audio: 'encode' });
    expect(isRemux(plan)).toBe(false);
  });

  it('keeps the picture, not the cover art, and the first audio stream', () => {
    const cover = video('mjpeg', { index: 0, disposition: { attached_pic: 1 } });
    const plan = planTranscode(
      'video/mp4',
      probe([cover, audio('aac', 1), { ...video('hevc'), index: 2 }, audio('aac', 3)]),
    );
    expect(plan).toMatchObject({ videoIndex: 2, audioIndex: 1 });
  });

  it('is null without a picture', () => {
    expect(planTranscode('video/mp4', probe([audio('aac', 0)]))).toBeNull();
  });
});

describe('stripArgs (#96)', () => {
  const SHELL = /[;&|`$<>(){}*?!~"]|^\s|\s$/;
  const STRIP_PATHS = { input: '/data/uploads/.partial/AbC123x', output: '/data/uploads/.partial/AbC123x.stripped' };

  it.each([
    ['video/mp4', 'mov', 'mp4'],
    ['video/quicktime', 'mov', 'mov'],
    ['video/3gpp', 'mov', '3gp'],
    ['video/webm', 'matroska', 'webm'],
    ['video/x-matroska', 'matroska', 'matroska'],
    ['video/x-msvideo', 'avi', 'avi'],
  ])('remuxes a %s into the same container, keeping pictures, sound and subtitles', (mime, input, output) => {
    expect(inputFormatFor(mime)).toBe(input);
    const args = stripArgs(mime, { ...STRIP_PATHS, inputFormat: input });
    const line = args.join(' ');
    expect(args).toContain('-nostdin');
    expect(line).toContain(`-protocol_whitelist file -f ${input} -i ${STRIP_PATHS.input}`);
    expect(line).toContain('-map 0:V? -map 0:a? -map 0:s? -c copy');
    expect(line).toContain('-map_metadata -1 -map_chapters -1 -fflags +bitexact');
    expect(line).toContain('-progress pipe:1');
    expect(line).toContain(`-f ${output} -y ${STRIP_PATHS.output}`);
    expect(args.at(-1)).toBe(STRIP_PATHS.output);
    expect(args.filter((arg) => SHELL.test(arg))).toEqual(['0:V?', '0:a?', '0:s?']);
  });

  it.each([
    ['audio/mpeg', 'mp3', 'mp3'],
    ['audio/mp4', 'mov', 'ipod'],
    ['audio/ogg', 'ogg', 'ogg'],
    ['audio/wav', 'wav', 'wav'],
    ['audio/flac', 'flac', 'flac'],
  ])('remuxes a %s keeping only its sound', (mime, input, output) => {
    expect(inputFormatFor(mime)).toBe(input);
    const line = stripArgs(mime, { ...STRIP_PATHS, inputFormat: input }).join(' ');
    expect(line).toContain(`-f ${input} -i ${STRIP_PATHS.input} -map 0:a -c copy -map_metadata -1`);
    expect(line).not.toContain('0:V');
    expect(line).toContain(`-f ${output} -y ${STRIP_PATHS.output}`);
  });

  it('puts an MP4’s index first and writes an MP3 without ID3 tags', () => {
    expect(stripArgs('video/mp4', { ...STRIP_PATHS, inputFormat: 'mov' }).join(' ')).toContain('-movflags +faststart');
    expect(stripArgs('audio/mpeg', { ...STRIP_PATHS, inputFormat: 'mp3' }).join(' ')).toContain(
      '-id3v2_version 0 -write_id3v1 0',
    );
  });

  it('refuses any other type', () => {
    expect(() => stripArgs('image/jpeg', { ...STRIP_PATHS, inputFormat: 'mov' })).toThrow();
    expect(() => inputFormatFor('application/pdf')).toThrow();
  });
});

describe('ffmpeg arguments', () => {
  const encode = planTranscode('video/quicktime', probe([video('hevc'), audio('pcm_s16le')]))!;
  const remux = planTranscode('video/mp4', probe([video('h264')]))!;
  const SHELL = /[;&|`$<>(){}*?!~"]|^\s|\s$/;

  it('holds no shell syntax: every argument is passed as is, never through a shell', () => {
    for (const args of [transcodeArgs(encode, PATHS), transcodeArgs(remux, PATHS), posterArgs(encode, 1, PATHS)]) {
      // The scale filter's own quotes and parentheses are ffmpeg filter syntax, inside one argument.
      expect(args.filter((arg) => !arg.startsWith('scale=')).filter((arg) => SHELL.test(arg))).toEqual([]);
    }
  });

  it('reads local files only, with the input format forced, and no stdin', () => {
    const args = transcodeArgs(encode, PATHS);
    expect(args).toContain('-nostdin');
    expect(args.join(' ')).toContain('-protocol_whitelist file -f mov -i /data/uploads/AbC123x');
    expect(args.join(' ')).toContain(`-f mp4 -y ${PATHS.output}`);
    expect(args.at(-1)).toBe(PATHS.output);
  });

  it('drops metadata, starts fast and reports progress on every output', () => {
    for (const args of [transcodeArgs(encode, PATHS), transcodeArgs(remux, PATHS)]) {
      const line = args.join(' ');
      expect(line).toContain('-map_metadata -1');
      expect(line).toContain('-movflags +faststart');
      expect(line).toContain('-threads 2');
      expect(line).toContain('-progress pipe:1');
    }
  });

  it('encodes to H.264 and AAC, scaled down to fit 1080p, never up', () => {
    const line = transcodeArgs(encode, PATHS).join(' ');
    expect(line).toContain('-c:v libx264 -preset veryfast -crf 23 -pix_fmt yuv420p');
    expect(line).toContain('-c:a aac -b:a 128k');
    const filter = transcodeArgs(encode, PATHS).find((arg) => arg.startsWith('scale='))!;
    expect(filter).toContain("w='min(iw,if(gte(iw,ih),1920,1080))'");
    expect(filter).toContain("h='min(ih,if(gte(iw,ih),1080,1920))'");
    expect(filter).toContain('force_original_aspect_ratio=decrease');
  });

  it('only copies streams in a remux, without a filter', () => {
    const args = transcodeArgs(remux, PATHS);
    expect(args.join(' ')).toContain('-map 0:0 -map_metadata -1 -map_chapters -1 -c:v copy');
    expect(args.some((arg) => arg.startsWith('scale='))).toBe(false);
    expect(args).not.toContain('-c:a');
  });

  it('writes one JPEG frame for the poster, fitted to 1280 px, without metadata', () => {
    const line = posterArgs(encode, 1, { ...PATHS, output: '/x/AbC123x.poster.jpg' }).join(' ');
    expect(line).toContain('-protocol_whitelist file -ss 1 -f mov -i /data/uploads/AbC123x -map 0:0 -frames:v 1');
    expect(line).toContain('min(iw,if(gte(iw,ih),1280,1280))');
    expect(line).toContain('-map_metadata -1 -c:v mjpeg');
    expect(line).toContain('-f image2 -y /x/AbC123x.poster.jpg');
  });

  it('probes with the input format forced and local files only', () => {
    expect(probeArgs('/f', 'matroska').join(' ')).toBe(
      '-v error -protocol_whitelist file -f matroska -show_streams -show_format -of json /f',
    );
  });

  it('forces a demuxer for every stored video type', () => {
    expect(inputFormatFor('video/mp4')).toBe('mov');
    expect(inputFormatFor('video/quicktime')).toBe('mov');
    expect(inputFormatFor('video/3gpp')).toBe('mov');
    expect(inputFormatFor('video/webm')).toBe('matroska');
    expect(inputFormatFor('video/x-matroska')).toBe('matroska');
    expect(inputFormatFor('video/x-msvideo')).toBe('avi');
    expect(() => inputFormatFor('image/png')).toThrow();
  });
});

describe('timing', () => {
  it('takes the poster at 1 s, or at 0 for a shorter clip', () => {
    expect(posterTime(probe([], '12'))).toBe(1);
    expect(posterTime(probe([], '0.8'))).toBe(0);
    expect(posterTime(probe([], 'N/A'))).toBe(0);
  });

  it('caps a transcode at 4× the duration, at least 30 minutes: length itself has no limit', () => {
    expect(transcodeTimeoutMs(probe([], '60'))).toBe(30 * 60_000);
    expect(transcodeTimeoutMs(probe([], '7200'))).toBe(8 * 3600_000);
    expect(transcodeTimeoutMs({ streams: [], format: {} })).toBe(30 * 60_000);
    expect(durationSeconds(probe([], '-1'))).toBe(0);
  });

  it('reads the last output position of ffmpeg’s progress', () => {
    expect(progressPosition('frame=10\nout_time_us=400000\nout_time_us=900000\nprogress=continue\n')).toBe(900_000);
    expect(progressPosition('out_time_us=N/A\nprogress=continue\n')).toBeNull();
    expect(progressPosition('frame=1\n')).toBeNull();
  });
});

describe('runProcess', () => {
  it('resolves with stdout', async () => {
    await expect(runProcess('node', ['-e', 'process.stdout.write("ok")'], { maxMs: 10_000 })).resolves.toBe('ok');
  });

  it('rejects on a non-zero exit with the first stderr line', async () => {
    await expect(
      runProcess('node', ['-e', 'console.error("bad input\\nmore"); process.exit(3)'], { maxMs: 10_000 }),
    ).rejects.toMatchObject({ message: 'node exited with 3', stderrLine: 'bad input' });
  });

  it('rejects with the spawn error, not a ProcessError, when the command is missing', async () => {
    const run = runProcess('ephemeral-no-such-command', [], { maxMs: 10_000 });
    await expect(run).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(run).rejects.not.toBeInstanceOf(ProcessError);
  });

  it('kills a process that runs past its cap', async () => {
    await expect(runProcess('node', ['-e', 'setTimeout(() => {}, 10000)'], { maxMs: 100 })).rejects.toThrow(
      'node timed out',
    );
  });

  it('kills a process whose progress stalls, and keeps one that advances', async () => {
    const stalls = 'console.log("out_time_us=1"); setTimeout(() => {}, 10000)';
    await expect(runProcess('node', ['-e', stalls], { maxMs: 10_000, stallMs: 200 })).rejects.toThrow('node stalled');

    const advances =
      'let t = 0; const i = setInterval(() => { console.log("out_time_us=" + ++t); if (t === 6) { clearInterval(i); } }, 50)';
    await expect(runProcess('node', ['-e', advances], { maxMs: 10_000, stallMs: 200 })).resolves.toContain(
      'out_time_us=6',
    );
  });

  it('kills a process when aborted', async () => {
    const controller = new AbortController();
    const run = runProcess('node', ['-e', 'setTimeout(() => {}, 10000)'], { maxMs: 10_000, signal: controller.signal });
    controller.abort();
    await expect(run).rejects.toThrow('node cancelled');
  });

  it('never goes through a shell', async () => {
    await expect(
      runProcess('node', ['-e', 'process.stdout.write(process.argv[1])', '$(echo hi); ls'], { maxMs: 10_000 }),
    ).resolves.toBe('$(echo hi); ls');
  });
});

describe('videoInfoFor', () => {
  const base = {
    mimeType: 'video/quicktime',
    transcodeStatus: 'queued' as const,
    originalPlayable: false,
    originalCodecs: null,
    needsTranscode: true,
    transcodedSize: null,
    transcodedAt: null,
    posterAt: null,
  };

  it('is undefined for anything but a video', () => {
    expect(videoInfoFor({ ...base, mimeType: 'image/png' }, 'https://c/AbC123x')).toBeUndefined();
  });

  it('offers no transcoded version or poster before the worker writes them', () => {
    expect(videoInfoFor(base, 'https://c/AbC123x')).toEqual({
      status: 'queued',
      originalPlayable: false,
      originalCodecs: null,
      transcodes: true,
      transcoded: null,
      posterUrl: null,
    });
  });

  it('builds the URLs on a signed content URL', () => {
    const at = new Date();
    const info = videoInfoFor(
      { ...base, transcodeStatus: 'done', transcodedSize: 42, transcodedAt: at, posterAt: at },
      'https://c/AbC123x?exp=1&sig=s',
    );
    expect(info).toEqual({
      status: 'done',
      originalPlayable: false,
      originalCodecs: null,
      transcodes: true,
      transcoded: { size: 42, contentUrl: 'https://c/AbC123x?exp=1&sig=s&transcoded' },
      posterUrl: 'https://c/AbC123x?exp=1&sig=s&poster',
    });
  });
});

describe('videoInfoFor: copies', () => {
  const row = {
    mimeType: 'video/mp4',
    transcodeStatus: 'done' as const,
    originalPlayable: true,
    originalCodecs: 'avc1.64001F,mp4a.40.2',
    transcodedSize: null,
    transcodedAt: null,
    posterAt: null,
  };

  it('offers no transcoded version for an MP4 that gets no copy', () => {
    expect(videoInfoFor({ ...row, needsTranscode: false }, 'https://c/K')).toMatchObject({
      transcodes: false,
      transcoded: null,
      originalCodecs: 'avc1.64001F,mp4a.40.2',
    });
  });

  it('counts a row from before `needs_transcode` as getting a copy, and a video without a job as not', () => {
    expect(videoInfoFor({ ...row, needsTranscode: null }, 'https://c/K')?.transcodes).toBe(true);
    expect(videoInfoFor({ ...row, needsTranscode: null, transcodeStatus: null }, 'https://c/K')?.transcodes).toBe(
      false,
    );
  });
});

describe('needsTranscodedCopy', () => {
  const playable = [video('h264'), audio('aac')];

  it('skips the copy of an MP4 every browser plays, within 1080p, with its index first', () => {
    expect(needsTranscodedCopy('video/mp4', probe(playable), true)).toBe(false);
    expect(needsTranscodedCopy('video/mp4', probe([video('h264'), audio('mp3')]), true)).toBe(false);
  });

  it.each([
    ['its index is at the end', 'video/mp4', playable, false],
    ['it’s larger than 1080p', 'video/mp4', [video('h264', { width: 3840, height: 2160 })], true],
    ['it’s HEVC', 'video/mp4', [video('hevc'), audio('aac')], true],
    ['it’s a MOV', 'video/quicktime', playable, true],
    ['it’s a WebM (VP9 and AV1 don’t play on older Apple devices)', 'video/webm', [video('vp9')], true],
  ])('makes a copy when %s', (_, mime, streams, indexFirst) => {
    expect(needsTranscodedCopy(mime, probe(streams), indexFirst)).toBe(true);
  });

  it('makes none without a picture', () => {
    expect(needsTranscodedCopy('video/mp4', probe([audio('aac', 0)]), true)).toBe(false);
  });
});

describe('originalCodecs', () => {
  const v = (codec: string, extra: Partial<ProbeStream>) => video(codec, extra);

  it.each([
    [
      'iPhone HEVC',
      [v('hevc', { profile: 'Main', level: 120, codec_tag_string: 'hvc1' }), audio('aac')],
      'hvc1.1.6.L120.B0,mp4a.40.2',
    ],
    [
      'HEVC Main 10 tagged hev1',
      [v('hevc', { profile: 'Main 10', level: 153, codec_tag_string: 'hev1' })],
      'hev1.2.4.L153.B0',
    ],
    [
      'H.264 High 4.0',
      [v('h264', { profile: 'High', level: 40 }), { ...audio('aac'), profile: 'HE-AAC' }],
      'avc1.640028,mp4a.40.5',
    ],
    ['H.264 Constrained Baseline 3.0', [v('h264', { profile: 'Constrained Baseline', level: 30 })], 'avc1.42E01E'],
    [
      '10-bit AV1',
      [v('av1', { profile: 'Main', level: 8, pix_fmt: 'yuv420p10le' }), audio('opus')],
      'av01.0.08M.10,opus',
    ],
    ['H.264 with MP3', [v('h264', { profile: 'Main', level: 31 }), audio('mp3')], 'avc1.4D001F,mp4a.6B'],
  ])('names an MP4 with %s', (_, streams, codecs) => {
    expect(originalCodecs('video/mp4', probe(streams))).toBe(codecs);
  });

  it('names a WebM’s codecs', () => {
    expect(originalCodecs('video/webm', probe([v('vp9', {}), audio('opus')]))).toBe('vp9,opus');
    expect(originalCodecs('video/webm', probe([v('vp8', {}), audio('vorbis')]))).toBe('vp8,vorbis');
  });

  it.each([
    ['a MOV', 'video/quicktime', [v('hevc', { profile: 'Main', level: 120 })]],
    ['an unknown profile', 'video/mp4', [v('h264', { profile: 'Weird', level: 40 })]],
    ['no level', 'video/mp4', [v('h264', { profile: 'High' })]],
    ['a codec it can’t name', 'video/mp4', [v('mpeg4', { profile: 'Simple Profile', level: 1 })]],
    ['an audio codec it can’t name', 'video/mp4', [v('h264', { profile: 'High', level: 40 }), audio('pcm_s16le')]],
    ['no picture', 'video/mp4', [audio('aac', 0)]],
  ])('is null for %s', (_, mime, streams) => {
    expect(originalCodecs(mime, probe(streams))).toBeNull();
  });
});

describe('mp4IndexFirst', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ephemeral-boxes-'));
  const box = (type: string, payload = 4) => {
    const b = Buffer.alloc(8 + payload);
    b.writeUInt32BE(8 + payload, 0);
    b.write(type, 4, 'latin1');
    return b;
  };
  /** A box with a 64-bit size (`size` 1, then the real size). */
  const largeBox = (type: string, payload = 4) => {
    const b = Buffer.alloc(16 + payload);
    b.writeUInt32BE(1, 0);
    b.write(type, 4, 'latin1');
    b.writeBigUInt64BE(BigInt(16 + payload), 8);
    return b;
  };
  let n = 0;
  const file = (...boxes: Buffer[]) => {
    const path = join(dir, `f${++n}`);
    writeFileSync(path, Buffer.concat(boxes));
    return path;
  };

  it('is true when moov comes before mdat', async () => {
    expect(await mp4IndexFirst(file(box('ftyp'), box('moov'), box('mdat')))).toBe(true);
    expect(await mp4IndexFirst(file(box('ftyp'), box('free'), largeBox('uuid'), box('moov'), box('mdat')))).toBe(true);
  });

  it('is false when mdat comes first, or the boxes are broken', async () => {
    expect(await mp4IndexFirst(file(box('ftyp'), box('mdat'), box('moov')))).toBe(false);
    expect(await mp4IndexFirst(file(box('ftyp'), largeBox('mdat'), box('moov')))).toBe(false);
    expect(await mp4IndexFirst(file(box('ftyp'), Buffer.from([0, 0, 0, 0, 0x6d, 0x6f, 0x6f, 0x76])))).toBe(true);
    expect(await mp4IndexFirst(file(Buffer.from([0, 0, 0, 2, 0x66, 0x72, 0x65, 0x65]), box('moov')))).toBe(false);
    expect(await mp4IndexFirst(file(box('ftyp')))).toBe(false);
  });
});

describe('job log lines', () => {
  const MB = 1024 * 1024;
  const hevc = { codec: 'hevc', width: 1920, height: 1080 };
  const h264 = { codec: 'h264', width: 1920, height: 1080 };

  it('names what a job does', () => {
    const plan = (video: 'copy' | 'encode', audio: 'copy' | 'encode' | 'none') => ({
      videoIndex: 0,
      audioIndex: 1,
      video,
      audio,
    });
    expect(jobKind(plan('encode', 'copy'), true)).toBe('encode');
    expect(jobKind(plan('copy', 'copy'), true)).toBe('remux');
    expect(jobKind(plan('copy', 'none'), true)).toBe('remux');
    expect(jobKind(plan('copy', 'encode'), true)).toBe('remux, audio to AAC');
    expect(jobKind(plan('encode', 'encode'), false)).toBe('poster only');
  });

  it('reads the picture’s codec and size', () => {
    expect(pictureInfo(probe([audio('aac', 0), { ...video('hevc'), index: 1 }]))).toEqual(hevc);
    expect(pictureInfo(probe([audio('aac', 0)]))).toBeNull();
  });

  it.each([
    [0.42, '0.4 s'],
    [37.4, '37 s'],
    [60, '1 min'],
    [125, '2 min 5 s'],
    [3600, '1 h'],
    [3720, '1 h 2 min'],
  ])('formats %d seconds as %s', (seconds, text) => {
    expect(formatSeconds(seconds)).toBe(text);
  });

  it('logs an encode with its speed and sizes, and nothing that identifies the file', () => {
    expect(
      jobDoneLine({
        kind: 'encode',
        input: hevc,
        output: h264,
        durationSeconds: 111.2,
        elapsedMs: 37_000,
        originalBytes: 186.6 * MB,
        outputBytes: 58 * MB,
        queued: 2,
      }),
    ).toBe(
      '[video] done: encode hevc 1920x1080 → h264 1920x1080, 1 min 51 s of video in 37 s (3.0× realtime), 187 MB → 58 MB (31%), queue 2',
    );
  });

  it('logs a poster-only job briefly, and leaves out what it doesn’t know', () => {
    const base = { input: h264, durationSeconds: 0, originalBytes: 2 * MB, queued: 0 };
    expect(jobDoneLine({ ...base, kind: 'poster only', output: null, outputBytes: null, elapsedMs: 400 })).toBe(
      '[video] done: poster only (MP4 already plays everywhere), 0.4 s, queue 0',
    );
    expect(jobDoneLine({ ...base, kind: 'remux', output: null, outputBytes: null, elapsedMs: 1200 })).toBe(
      '[video] done: remux h264 1920x1080 → ?, 0 s of video in 1.2 s, 2 MB, queue 0',
    );
  });

  it('logs a failure with the job and the time it took', () => {
    expect(
      jobFailedLine(
        { kind: 'encode', input: hevc, durationSeconds: 111, elapsedMs: 12_000, originalBytes: 186.6 * MB, queued: 1 },
        'ffmpeg stalled',
      ),
    ).toBe(
      '[video] failed after 12 s: encode hevc 1920x1080, 1 min 51 s of video, 187 MB, queue 1; the original stays (ffmpeg stalled)',
    );
  });
});
