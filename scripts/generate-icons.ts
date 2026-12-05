/**
 * Writes the static icons into public/: favicons, PWA icons, site.webmanifest and og-image.png.
 * Run with `npm run icons` after changing shared/logo-mark.ts or scripts/icons.ts, and commit the output.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { iconFiles } from './icons.ts';

const publicDir = new URL('../public/', import.meta.url);

for (const [name, content] of Object.entries(iconFiles())) {
  const file = fileURLToPath(new URL(name, publicDir));
  writeFileSync(file, content);
  console.log(`wrote ${file}`);
}
