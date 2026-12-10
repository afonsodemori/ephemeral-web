import { describe, expect, it } from 'vitest';
import { type ClipboardData, pastedFile, pasteStamp } from '../../app/utils/clipboard-file';

// Pasting into the File tab (#124): which file a paste brings, and the name of a clipboard image.

const NOW = new Date(2026, 0, 2, 3, 4, 5);
const imageName = (stamp: string) => `Pasted image ${stamp}`;

function clipboard(files: File[], types: string[] = files.length ? ['Files'] : []): ClipboardData {
  return { files: files as unknown as FileList, types };
}

function paste(data: ClipboardData | null, intoTextField = false) {
  return pastedFile(data, { intoTextField, now: NOW, imageName });
}

const png = (name: string) => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], name, { type: 'image/png' });

describe('pastedFile', () => {
  it('returns null without data or files', () => {
    expect(paste(null)).toBeNull();
    expect(paste(clipboard([], ['text/plain']))).toBeNull();
  });

  it('leaves text pasted into a text field to the field', () => {
    const data = clipboard([png('holiday.png')], ['text/plain', 'Files']);
    expect(paste(data, true)).toBeNull();
    expect(paste(data, false)?.name).toBe('holiday.png');
  });

  it('takes a file pasted into a text field when the clipboard holds no text', () => {
    expect(paste(clipboard([png('holiday.png')]), true)?.name).toBe('holiday.png');
  });

  it('gives a clipboard image a dated name, keeping its type and bytes', async () => {
    const original = png('image.png');
    const file = paste(clipboard([original]))!;
    expect(file.name).toBe('Pasted image 2026-01-02 03.04.05.png');
    expect(file.type).toBe('image/png');
    expect(file.size).toBe(original.size);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array(await original.arrayBuffer()));
  });

  it('builds the name with the translation it is given', () => {
    const file = pastedFile(clipboard([png('IMAGE.PNG')]), {
      intoTextField: false,
      now: NOW,
      imageName: (stamp) => `Imagem colada ${stamp}`,
    });
    expect(file?.name).toBe('Imagem colada 2026-01-02 03.04.05.png');
  });

  it('takes the extension from the type', () => {
    const jpeg = new File([new Uint8Array([0xff, 0xd8, 0xff])], '', { type: 'image/jpeg' });
    expect(paste(clipboard([jpeg]))?.name).toBe('Pasted image 2026-01-02 03.04.05.jpg');
    const bmp = new File([new Uint8Array([0x42, 0x4d])], 'image.bmp', { type: 'image/bmp' });
    expect(paste(clipboard([bmp]))?.name).toBe('Pasted image 2026-01-02 03.04.05.bmp');
  });

  it('keeps real names and non-images as they are', () => {
    const named = png('holiday.png');
    expect(paste(clipboard([named]))).toBe(named);
    const pdf = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'image.pdf', { type: 'application/pdf' });
    expect(paste(clipboard([pdf]))).toBe(pdf);
  });

  it('takes the first of several files', () => {
    expect(paste(clipboard([png('a.png'), png('b.png')]))?.name).toBe('a.png');
  });
});

describe('pasteStamp', () => {
  it('is zero-padded local time without / or :', () => {
    expect(pasteStamp(new Date(2026, 11, 10, 14, 3, 22))).toBe('2026-12-10 14.03.22');
  });
});
