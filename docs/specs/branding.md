# Branding: logo, favicons and primary color

Planned 2026-12-03. Tracked in the GitHub milestone **MVP**, so production doesn't launch with the Nuxt starter favicon. Decisions are also logged in [decisions.md](../decisions.md).

## Goal

Give ephemeral a visual identity with as little friction as possible on top of Nuxt UI v4:

- an original logo mark, the "dissolving clock"
- one primary color that works in light and dark mode
- favicons and app icons that use the mark

Stick to Nuxt UI defaults and add no dependency.

Today `public/favicon.ico` is the Nuxt starter logo, and the header shows the plain text "Ephemeral". No stock clock icon exists in the repo, and none may be added. The landing page's `i-lucide-timer` feature icon is Lucide's (ISC license) and stays.

## Decisions (owner)

| Topic         | Decision                                                                                                              |
| ------------- | --------------------------------------------------------------------------------------------------------------------- |
| Mark          | "Dissolving clock": a clock face whose right side breaks into pixels (geometry below)                                 |
| Primary color | Tailwind's stock `amber` palette: amber-700 in light mode, amber-400 in dark mode                                     |
| Color mode    | Follows the device (`prefers-color-scheme`). No toggle: users can't choose for now                                    |
| Theming       | Everything that isn't a static file takes its color from the theme, so a later feature can let users pick their color |
| Static icons  | The dark version: amber-400 mark on a neutral-900 tile, for `favicon.svg`, `favicon.ico` and `apple-touch-icon.png`   |
| Icon files    | Built by a committed generator that uses Node built-ins only                                                          |
| Wordmark      | "Ephemeral", capitalized like the page titles, semibold, in the app's existing sans font. No new font                 |

## Color

### Primary color

Nuxt UI uses `primary-500` in light mode and `primary-400` in dark mode by default. Solid components (buttons, badges) put `text-inverted` on `bg-primary`: white text in light mode, neutral-900 text in dark mode. White on amber-500 or amber-600 fails WCAG AA, so light mode uses **amber-700** instead. It looks burnt orange rather than bright amber. Dark mode keeps amber-400.

```ts
// app/app.config.ts
export default defineAppConfig({
  ui: { colors: { primary: 'amber', neutral: 'neutral' } },
});
```

```css
/* app/assets/css/main.css, after the two @imports. Unlayered on purpose. */
:root {
  --ui-primary: var(--ui-color-primary-700);
}
.dark {
  --ui-primary: var(--ui-color-primary-400);
}
```

Checked against Nuxt UI 4.13.1: its colors plugin writes `--ui-color-primary-<shade>` and sets `--ui-primary` to shade 500 on `:root, :host, .light` and to 400 on `.dark`, all inside `@layer theme`. Unlayered rules beat layered ones, so the two lines above win. Both selectors have the same specificity, so `.dark` must come after `:root`. The lines name a shade, not a color, so changing `appConfig.ui.colors.primary` at runtime still flows through them.

Contrast, measured on Tailwind v4's oklch values (clipped to sRGB):

| Pair                                               | Ratio  | Needed | Result |
| -------------------------------------------------- | ------ | ------ | ------ |
| White text on amber-700 (light primary, `#bb4d00`) | 5.05:1 | 4.5:1  | pass   |
| amber-700 text on white (`text-primary`, light)    | 5.05:1 | 4.5:1  | pass   |
| neutral-900 text on amber-400 (dark primary)       | 10.4:1 | 4.5:1  | pass   |
| amber-400 on neutral-900 background (dark)         | 10.4:1 | 3:1    | pass   |
| White text on amber-500                            | 2.15:1 | 4.5:1  | fail   |
| White text on amber-600                            | 3.19:1 | 4.5:1  | fail   |

**TODO (owner):** confirm amber-700 after seeing it in the running app. If it looks wrong, the fallback is amber-500 with dark text on solid primary components, set through `compoundVariants` in `app.config.ts`. That's more configuration to maintain.

### Color mode

Nuxt UI installs `@nuxtjs/color-mode` with `preference: 'system'`, and the app has no `UColorModeButton`. Set `colorMode: { preference: 'system' }` in `nuxt.config.ts` anyway, so the intent is written down. A light/dark toggle is out of scope.

### Rules

- The primary color is set **only** in `app.config.ts` and the two CSS lines above.
- Components use semantic colors only (`text-primary`, `bg-primary`, `color="neutral"`, `text-muted`, …). No palette names (`amber-*`) and no hex values.
- Hex values are allowed only in the icon generator and the files it writes. Those files are the fixed brand, not the theme.
- The future color picker: shade 700 in light mode was chosen for amber. Each selectable color needs its own light-mode shade and contrast check, so that feature will likely need a shade per color instead of the single 700 line.

## The mark

### Geometry (64×64 viewBox, single color)

- **Face:** a disc centered at (32,32) with radius 22, cut by a vertical line at x = 38. Only the left part is drawn.
- **Pixels** to the right of the cut, in three columns that get smaller and fainter:
  - column 1: 4×4 squares at x = 40, y = 14, 20, 32, 38, 44, opacity .85
  - column 2: 3×3 squares at x = 46, y = 19, 31, 37, opacity .55
  - column 3: 2.4×2.4 squares at x = 51, y = 27, 35, opacity .3
- **Hand:** an "L" through the face, the stroke `M28 20v12h8` with width 4 and round caps and joins. It's a **transparent cut-out**, never drawn in a background color, so the mark works on any background.

### SVG

The hand is cut out with `fill-rule="evenodd"`: one path holds the face and the outline of the hand's stroke, so the hand is a hole. There's no `<mask>`, so the SVG has no element IDs, and several logos on one page can't collide.

```html
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="currentColor">
  <path
    fill-rule="evenodd"
    d="M38 10.83A22 22 0 1 0 38 53.17Z M26 20a2 2 0 0 1 4 0v10h6a2 2 0 0 1 0 4h-8a2 2 0 0 1-2-2Z"
  />
  <rect x="40" y="14" width="4" height="4" opacity=".85" />
  <rect x="40" y="20" width="4" height="4" opacity=".85" />
  <rect x="40" y="32" width="4" height="4" opacity=".85" />
  <rect x="40" y="38" width="4" height="4" opacity=".85" />
  <rect x="40" y="44" width="4" height="4" opacity=".85" />
  <rect x="46" y="19" width="3" height="3" opacity=".55" />
  <rect x="46" y="31" width="3" height="3" opacity=".55" />
  <rect x="46" y="37" width="3" height="3" opacity=".55" />
  <rect x="51" y="27" width="2.4" height="2.4" opacity=".3" />
  <rect x="51" y="35" width="2.4" height="2.4" opacity=".3" />
</svg>
```

The second subpath is the hand's stroke outline: a round cap at (28,20), down to y = 30, right to x = 36, a round cap at (36,32), back along y = 34, then a round join around (28,32). The right cap ends at x = 38, touching the cut, exactly as the masked stroke would.

### Geometry module

`shared/logo-mark.ts` is the single source of the geometry: the viewBox, the evenodd path, the numbers the rasterizer needs (face center, radius and cut; hand points and width) and the pixel list (x, y, size, opacity). It lives outside `shared/utils/`, so Nuxt doesn't auto-import it. It must stay pure (no imports), because both the app and the Node generator load it.

### `AppLogo.vue`

- Renders the mark as inline SVG from `#shared/logo-mark`, with `fill="currentColor"`.
- Props: `size` (px, the SVG's width and height) and `wordmark` (boolean: shows "Ephemeral" next to the mark, `font-semibold`).
- Alone, the SVG has `role="img"` and `aria-label="Ephemeral"`. With the wordmark, the SVG has `aria-hidden="true"` and the text names it.
- The color comes from the parent (`class="text-primary"`), so it follows the theme and the color mode. The wordmark inherits the same color.
- Header (`app/layouts/default.vue`): `<AppLogo wordmark class="text-primary" />` in `UHeader`'s `#title` slot. Keep the `title` prop (`"Ephemeral"`): `UHeader` builds the link's `aria-label` from the slot's text, and a component has none, so it falls back to `title`.
- Landing page (`app/pages/index.vue`): a large mark alone in `UPageHero`'s `#headline` slot, `text-primary`.

## Static icons (dark version)

| File                          | Content                                                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------- |
| `public/favicon.svg`          | 64×64: neutral-900 rounded tile (`rx="14"`), amber-400 mark at its native position                      |
| `public/favicon.ico`          | 16 and 32 px, the same tile and mark, stored as PNG entries                                             |
| `public/apple-touch-icon.png` | 180 px, opaque: a full-bleed neutral-900 square (iOS rounds the corners itself) with the amber-400 mark |

Colors: amber-400 = `#ffb900`, neutral-900 = `#171717` (Tailwind v4's `oklch(82.8% 0.189 84.429)` and `oklch(20.5% 0 0)`, clipped to sRGB). The bare amber-400 mark is only 1.7:1 on a white tab; the tile makes it read on light and dark tabs alike. The favicons don't follow the color mode or the theme: they're the brand.

### Generator

- `scripts/icons.ts`: pure functions. `faviconSvg()` returns the SVG text. A rasterizer computes coverage analytically (disc and cut, hand capsules, squares, rounded tile) with supersampling, and blends each pixel's opacity over the tile. A PNG encoder uses `node:zlib` (`deflateSync`, `crc32`). An ICO builder wraps the PNGs.
- `scripts/generate-icons.ts`: the CLI that writes the three files into `public/`. Run it with `npm run icons` (`node scripts/generate-icons.ts`; Node 24 strips the types).
- Add `../scripts/**/*` to `typescript.nodeTsConfig.include` in `nuxt.config.ts`, so `npm run typecheck` covers the scripts.

Known limit: at 16 px the smallest pixels blur together. That's accepted for now. A simplified small-size mark is a follow-up.

### Head links

Set once in `nuxt.config.ts` `app.head.link`, never per page:

```ts
link: [
  { rel: 'icon', href: '/favicon.ico', sizes: '32x32' },
  { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
  { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
],
```

### Hosts

Nitro serves `public/` **before** `server/middleware/host.ts` runs. So the icons answer 200 on every host (app, short-link, user-content), and their paths never reach the short-key route. That's fine for icons. Don't add `public/robots.txt` (see CLAUDE.md).

## Manifest and social preview (#45)

Same fixed brand as the static icons: the amber-400 mark on neutral-900, never the theme. The generator writes every file, the manifest included, because it holds hex colors.

| File                           | Content                                                                                            |
| ------------------------------ | -------------------------------------------------------------------------------------------------- |
| `public/site.webmanifest`      | The web app manifest (fields below)                                                                |
| `public/icon-192.png`          | 192 px, the rounded tile with the mark, like the favicons (transparent corners)                    |
| `public/icon-512.png`          | 512 px, the same                                                                                   |
| `public/icon-maskable-512.png` | 512 px, opaque, full bleed: the mark at 75% of the icon, centered                                  |
| `public/og-image.png`          | 1200×630, opaque neutral-900, the mark at 360 px, centered. No text: the meta tags carry the words |

### Manifest

`name` and `short_name` "Ephemeral", `start_url` `/` (it sends signed-in users to `/dashboard`), `display` `standalone`, `theme_color` and `background_color` neutral-900, and the three icons above (the last with `purpose: "maskable"`). Linked once in `nuxt.config.ts` `app.head.link` (`rel="manifest"`), next to the favicons.

The maskable safe zone is a circle with a radius of 40% of the icon. The mark's farthest point is about 22.5 units from its center (of 64), so at 75% it reaches about 26%: well inside.

### Generator

`render(width, height, { rounded, markSize })` draws any canvas: the tile fills it and the mark fills a `markSize` square at its center. `renderIcon(size)` is `render(size, size, { markSize: size })`, so the favicons stay byte-identical. `encodePng` takes a width and a height. `manifest()` returns the manifest's JSON text. Pixels away from the mark on opaque canvases skip supersampling, so the OG image renders in about a second.

### Meta

- `app/app.vue` sets the shared tags once: `og:type` `website`, `og:site_name`, `og:image` (absolute: `new URL('/og-image.png', runtimeConfig.public.appUrl)`, never a hardcoded host) with its width, height and alt, and `twitter:card` `summary_large_image`.
- Each page sets `og:title` and `og:description` next to its `title` and `description`.
- Paste pages (`/view/:key`) get a generic preview: "Paste · Ephemeral" and a fixed description. Never the paste's text or key.
- The short-link and user-content hosts never render the app shell (the short host's own 404/410 page, plain-text 404s elsewhere), so they carry no app meta. The `public/` files answer there too, as with the favicons.

### Tests

- Unit: the committed `site.webmanifest` equals `manifest()`, with the owner's values; the PNGs' headers give 192, 512, 512 (opaque) and 1200×630 (opaque); the maskable render has no mark outside the safe zone.
- e2e: the app host's `<head>` links the manifest and has the OG and Twitter meta with an absolute `og:image` on the app host; paste pages have the generic preview; the manifest is served as `application/manifest+json` and the images as `image/png`; the short-link and user-content hosts have no app meta.

## Tests

Unit tests run in plain Node, with no `@vue/test-utils` or DOM library, and `app.config.ts` needs Nuxt's `defineAppConfig` global. So the theme and the logo are tested end to end on the server-rendered HTML (the `request()` helper in `test/helpers/request.ts`), and no dev dependency is added.

- Theme (e2e, `/` on the app host):
  - the SSR `<style id="nuxt-ui-colors">` maps `--ui-color-primary-500` to `--color-amber-500`
  - the CSS served for `/` (inline or linked) contains the 700 and 400 overrides
- Logo (e2e, `/` on the app host):
  - the header logo has the "Ephemeral" text and an `aria-hidden` SVG
  - the hero logo has `role="img"` and `aria-label="Ephemeral"`
  - both SVGs use `fill-rule="evenodd"` and `currentColor`, with no `<mask>`, no `id=` and no hex color
- Icons:
  - unit: the committed `favicon.svg` equals `faviconSvg()`; the ICO's directory lists 16 and 32; the PNG's header says 180×180
  - e2e: `<head>` on the app host links all three; `/favicon.svg` is 200 `image/svg+xml`, `/favicon.ico` is 200 and `/apple-touch-icon.png` is 200 `image/png`; on the short host `/favicon.svg` is 200 and a short key still routes

## Short-host status pages (#63)

The short host's 404 and 410 answers are a hand-written HTML page, not a Vue page, because the short host never renders the app shell. `server/utils/status-page.ts` builds it:

- The mark from `shared/logo-mark.ts` (inline SVG, `fill-rule="evenodd"`, `currentColor`, `aria-hidden`) and the wordmark "Ephemeral", in the primary color.
- Fixed colors that match the app's Nuxt UI tokens (`--ui-bg`, `--ui-text`, `--ui-text-highlighted`, `--ui-primary`): white, neutral-700, neutral-900 and amber-700 in light mode; neutral-900, neutral-200, white and amber-400 in dark mode. `@media (prefers-color-scheme: dark)` switches them, with no script. They don't follow `app.config.ts`. They're the fixed brand, like the static icons, and a unit test locks them to `scripts/icons.ts`.
- The favicons are linked (`img-src 'self'` in the page's CSP).
- Its language comes from `Accept-Language` only, among the app's 7 languages (`pickLocale()` in `shared/i18n/locales.ts`), and its strings are `statusPage.*` from the app's message files, read raw ([i18n.md](i18n.md#the-short-hosts-status-page)). `<html lang>` and `Content-Language` carry the code (`en-US` for English).

## Out of scope (separate future issues)

- Animated mark (pixels dissolving or reassembling, for example as a loading indicator)
- A light/dark toggle
- A user-selectable theme color
- A simplified small-size mark
- Service worker, offline support and install prompts; per-paste dynamic OG images

The PWA manifest and the OG image are #45 (see above).

## Acceptance

- No palette or hex colors in components. Hex values appear only in the icon generator and the files it writes.
- Primary buttons pass WCAG AA in both modes, measured on Tailwind v4's real colors.
- The mark looks right on light and dark backgrounds, and the hand is a real hole, not painted in a background color.
- No stock clock icon, and no Nuxt logo, anywhere in the repo.
- `lint`, `format:check`, `typecheck`, `test` and `build` pass.

## Issues

Suggested order: #39 → #40 → #41.

| Issue | Title                                               | Depends on |
| ----- | --------------------------------------------------- | ---------- |
| #39   | Theme: amber primary color, system color mode       | #38        |
| #40   | Logo mark: `AppLogo` in the header and landing page | #39        |
| #41   | Favicons and app icons (static, dark version)       | #40        |
| #45   | PWA manifest, OG and social preview images          | #41        |
