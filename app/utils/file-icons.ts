import type { FileClass } from '#shared/utils/files';

const FILE_ICONS: Record<FileClass, string> = {
  image: 'i-lucide-image',
  pdf: 'i-lucide-file-type',
  text: 'i-lucide-file-text',
  video: 'i-lucide-video',
  audio: 'i-lucide-music',
  archive: 'i-lucide-file-archive',
};

/** The icon for a file class, or a plain file icon when the class is unknown. */
export function fileIcon(fileClass: FileClass | undefined): string {
  return fileClass ? FILE_ICONS[fileClass] : 'i-lucide-file';
}
