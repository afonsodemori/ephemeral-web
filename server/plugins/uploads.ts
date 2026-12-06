import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

// Creates the uploads folder and its `.partial/` folder at startup (NUXT_UPLOADS_DIR).
export default defineNitroPlugin(() => {
  mkdirSync(join(uploadsDir(), PARTIAL_DIR), { recursive: true });
});
