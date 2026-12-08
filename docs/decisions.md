# Decisions

Short log of decisions and why. Newest first.

## 2026-12-08

- **Docs rules: one spec per feature, current state only, one home per fact** (owner; CLAUDE.md, Docs).
  - **Specs describe what the app does today.** History and reasons live here. The specs had grown into change logs ("Planned …", step and issue tables, "replanned", "since #72") and drifted from the code.
  - **One spec per feature, never per phase.** `mvp.md` named a phase that shipped, so it's folded into `items.md` (links, pastes and what every kind shares), `hosts.md`, `accounts.md` and `abuse.md`. Its testing notes moved to the README.
  - **Each fact has one home, and other files link to it.** CLAUDE.md keeps each rule in a line, with a link to the spec section that holds the details.
  - **A mismatch between a spec and the code is flagged, never silently fixed** in the doc: sometimes the code is the bug.
  - **A replaced decision is marked `_Superseded …_` here**, never deleted.

- **A style guide for messages and translations** (#112, owner; spec: [specs/i18n-style.md](specs/i18n-style.md)). It says how to key, write and translate every string in the 7 languages: the English source, register and verb forms per language, a glossary, typography, length, gender-neutral wording, finding a key's context, and the review. i18n.md keeps the machinery. Unit tests check what a test can: key order, typography per language, the pt-BR brand, the example key and untranslated values.
  - **The register stays as the files had it** (owner): tú (es-ES), você (pt-BR), tu (it-IT, ca-ES), vous (fr-FR), εσείς (el-GR), the legal pages included. It's what major consumer apps use in each market.
  - **In pt-BR the brand never takes an article** (owner, as a native speaker): "Ir a Ephemeral", "os Termos de Uso de Ephemeral", "em Ephemeral". Never "o Ephemeral", "do", "no", "pelo", "ao", "à" or "para o Ephemeral", which is the literal form of poorly translated apps. Google keeps its article ("Entrar com o Google"), also the owner's call. 8 messages and 11 legal-page sentences lost their article, and a test keeps it out. Greek keeps its declined article (Claude): Greek grammar declines names with it.
  - **A translation-only correction to the Terms or the Privacy Policy touches only its language** (owner). Wording, typography or a glossary term, with the English meaning unchanged, keeps `legal.lastUpdated`. A change of meaning still updates all 7 versions and bumps it. The fr-FR and pt-BR cookie paragraphs, pt-BR's brand article and Greek's "operator" were corrected this way.
  - **The verb form follows the UI role** (Claude). A command (button, menu item, checkbox) is an infinitive in es/pt/fr, an imperative in it/ca and a noun in el. An instruction (help, placeholder, error, a link that is a whole sentence) is an imperative everywhere. "Open the full file." was an infinitive in es/pt/fr and a noun in el; it's an imperative now.
  - **Typography** (Claude): en-US keeps ASCII apostrophes, because its `errors.*` are also the API's English and tests match them; fr, it and ca write `’`. French keeps U+00A0 before `: ; ! ?`, as the files had it, rather than U+202F. Hand-written English has no serial comma.
  - **Greek: the operator is "πάροχος" and upload is "μεταφόρτωση"** (Claude, for the owner's review). "Διαχειριστής" meant both the operator and the admin role, and upload was "αποστολή", "στέλνω" and "ανεβαίνω". Admins stay "διαχειριστές".
  - **An empty custom key has its own code, `custom_key_required`** ("Enter a short URL."; Claude). An admin who switched the field on and left it empty read "At least 1 characters.": UForm lists `validate`'s errors before the schema's, and an admin's minimum is 1. `customKeyError()` and the schema now answer `custom_key_required` alone, so `custom_key_too_short` only ever shows a user's 6.
  - **Durations in sentences come from their constants** (Claude). The landing page's "within 7 days" and "from 10 minutes to 7 days" come from the new `expiryRange()`, and the File tab's "4 hours" from `CONTENT_URL_TTL_SECONDS`, moved from the server to `shared/utils/item-urls.ts`. They read the same as before, and follow the rules if those change.

- **The view page's fixes from #110** (owner). Both behaviours were in the spec, so the spec changes too.
  - **A text file gets "Copy text" when its preview holds all of it** (`textPreview.truncated` false). Since #102 a text file shows its text in a `<pre>` like a paste, and only pastes could copy theirs. A cut file (over 100 KB) gets none: copying its first 100 KB would pass for the whole file, and the app host can't read the rest from the content host without CORS. Raw opens all of it.
  - **The password prompt has no Report.** The visitor hasn't seen the content, so there's nothing to report yet. Report joins the button row once the item is unlocked, as for an unprotected one. A protected link redirects as soon as it's unlocked, so its visitors never see Report on this page; `/report` still takes any key or short URL. This replaces #59's "with 'Report' above it".
  - **Protected items keep a plain "Copy link"** (owner). Offering their signed URLs in the Copy menu was considered and dropped: the #76/#102 rule stands, a signed URL is a bearer token.

## 2026-12-07

- **Server errors and validation messages are codes the page translates** (#106, owner; spec: [specs/i18n.md](specs/i18n.md#error-codes)). A user-facing API error keeps its English `message` and adds `data: { code, params? }`; the page translates `errors.<code>` with the params. The schemas' messages are `errors.*` keys the forms translate.
  - **Codes, not translation on the server** (owner): the API stays language-neutral, so API clients and logs get one English text and a stable code to match on, codes are testable without a language, and the server never reads the request's language (no detection in Nitro, no `Vary` on API responses). Each code's English lives only in `en-US.json` (`errors.*`), which the server reads to build `message`: those strings use only `{name}` placeholders.
  - **The form validation wrapper is a Standard Schema for `UForm`'s `:schema`, not a `validate` function** (Claude; departs from the issue). With `validate`, `UForm` hands the submit event the raw state; with `:schema`, the schema's output. The forms rely on the output: the view page shows the trimmed password, and the report form sends the extracted key. The wrapper still runs `schema.safeParse` and translates each issue's key.
  - **`useErrorMessage()` shows the server's English `message` only for a code it doesn't know** (Claude; the issue put `message` before the status fallbacks). Every Nitro error has a message, the uncoded 401 ("Unauthorized") too, and h3's 400 for a body that fails its schema carries the zod issues as JSON, so that order would show English, or JSON, where the forms showed their own translated text. An unknown code means a newer server than the page, and its English is then the most precise text.
  - **`apiError()` returns the error, and the caller throws it** (Claude): the chunk counter hands it to a stream's callback. Its English builder, `apiErrorMessage()`, is a module of its own, because unit tests can't resolve Nitro's auto-imported `createError`.
  - **Durations in ms read in the largest whole unit, a day or less in hours** (Claude): the quota keeps "per 24 hours", the expiry messages "30 minutes", "7 days" and "1 year".
  - **A limit travels in the zod issue** (Claude): zod's `minimum`/`maximum`, or a refinement's `params`. So the key's characters and the file schema's size cap became refinements: a `.regex()` issue carries no params, and the size is a byte size (`maxBytes`), not a plain `max`.
  - **The File tab says a file is too large with the server's cap** (Claude): `file_too_large` carries `maxBytes`, the cap of the type the server detected, instead of the form guessing it from the browser's type. The English `message` stays "The file is too large for its type."
  - **One key per message** (Claude): `fileForm.errors.*` and `view.errors.*`, which repeated the server's texts, became `errors.*`. `report.errors.tooMany` is gone: the report form's 429 shows the server's code, "Too many reports. Try again later.".
  - **A body that fails its schema now lists keys, not English** (follows from the owner's keys in the schemas). h3's 400 ("Validation Error") puts the zod issues in its `message`, so they read `errors.custom_key_chars` where they read "Use only letters, …" before. It stays without a code: the forms check the same schemas before sending.
  - The report's 400 keeps the zod `issues` it always sent, next to its code. Validation messages format their numbers in the page's language: "At most 2,048 characters." in English. 401, 404 and 410 get no code: the page maps them by status.

- **Every page and component is translated** (#105, owner; spec: [specs/i18n.md](specs/i18n.md)). Every user-visible string in `app/` is a message, a sentence with a link or a component is one `<i18n-t>` message with slots, and each kind of item has its own sentences ("This paste is password protected", "Delete this file?"): a kind's name is never spliced into another string. Server and validation messages stay English until #106.
  - **The Terms of Use and the Privacy Policy are translated, and the English version binds** (owner). One plain template per language (`app/legal/<code>/Terms.vue`, `Privacy.vue`), same sections and `legal.*` values. A translation starts with a note saying the English version prevails, and a button that shows the English text on the page without changing the site's language or the cookie. A change to either text updates all 7 versions in the same commit and bumps `lastUpdated`. _Superseded in part 2026-12-08 (#112): a translation-only correction touches only its language and keeps `lastUpdated`._ The country is a region code (`countryCode: 'ES'`), named by `Intl.DisplayNames` in each language.
  - **Durations and sizes come from `Intl`, not from plural keys** (owner). `Intl.NumberFormat`'s `unit` style gives every language its plural forms and units ("10 minutos", "7 jours", "1,5 Mo"), so the message files hold none and stay free of vue-i18n's plural syntax. Dates and times are `<NuxtTime :locale>` and `Intl.DateTimeFormat`: `NuxtTime` re-formats in the browser before hydrating, which also ends the dashboard's `toLocaleString()` hydration mismatch.
  - **`formatDuration()` lives in `shared/utils/durations.ts`, not `app/utils/durations.ts`** (Claude; departs from the issue). `formatMaxDuration()` is shared code that the server also runs, and it had to use the same helper: shared code can't import from `app/`. Shared utils are auto-imported in the app anyway.
  - **The presets also use the `week` and `month` units** (Claude; the issue listed minute, hour, day and year). Both are standard `Intl` units, so "1 week", "2 weeks" and "1 month" keep their English labels, in every language ("2 semanas", "1 mois"). Each preset carries its `duration` (`{ value, unit }`) next to `ms`, and a unit test checks the two agree.
  - **English sizes now read `kB` and `512 bytes`** (Claude; the issue expected the English output unchanged). `Intl`'s English short units are CLDR's: `kB` (not `KB`) and `byte` (so "512 byte"). Plain bytes use the long form, which is right in every language ("512 bytes", "512 octets"), and the larger units the short one (`kB`, `MB`, `GB`; `ko`, `Mo`, `Go` in French). The steps (1024) and the rounding are unchanged. The server's English texts (the abuse email, logs) change the same way.
  - **`app/utils/upload.ts` keeps its English `Error` messages** (Claude; the issue listed its "Upload failed" fallbacks). No page shows them: the File tab picks its own translated text from the status, never `message`. Translating them would pull i18n into a plain module that unit tests run as it is.

- **The app host is translated** (#104, owner; spec: [specs/i18n.md](specs/i18n.md)). Seven languages: en-US, es-ES, pt-BR, it-IT, fr-FR, ca-ES and el-GR, English the default and the fallback. #104 lays the foundation and translates the layout. The rest of the UI (#105) and the server's messages (#106) follow. This reverses #63's "site-wide i18n is out of scope". The user-content host is never translated.
  - **`@nuxtjs/i18n`** (^10.8), the Nuxt module for vue-i18n. It brings SSR detection from the cookie and `Accept-Language`, lazily loaded message files, and Nuxt UI follows it by itself. Hand-rolling that for a whole UI would cost more than the dependency.
  - **`no_prefix`**: the URLs stay as they are, in every language. So there's no hreflang, and crawlers, which send no `Accept-Language`, index English.
  - **`useCookie: false`, and the `lang` cookie is written only by the footer's language select.** With `true`, the module writes the cookie on the first visit and freezes the detected language, so a visitor who changes their browser's language later would keep the old one. With `false` the module still reads the cookie. HTML responses get `Vary: Accept-Language, Cookie`. The cookie is a preference the visitor sets, so it needs no consent; it's in the Privacy Policy, §5.
  - **One locale list and one set of strings for the status page too.** `shared/i18n/locales.ts` replaces the status page's own list and `pickStatusLocale()` (now `pickLocale()`, same rules), and the page reads `statusPage.*` from the app's JSON files. So it gains Greek, and English is now `en-US` (`lang`, `Content-Language`), not `en`.
  - **The language select shows flags from the owner's own set** (owner; replaces the issue's "no flags"). `public/flags/<code>.svg`, round, on the trigger and next to each name. Nuxt UI's `ULocaleSelect` shows Spain's flag for Catalan; this set has the Senyera. Static files, so a flag loads only when shown and the JS bundle doesn't grow. They're kept as delivered, content credentials included. Each name is in its own language and carries its own `lang`.
  - **Portuguese is "Português"** (owner), not "Português (Brasil)": it's the only Portuguese, and pt-PT visitors get it too.
  - **Nuxt UI's locale comes from its own `@nuxtjs/i18n` integration, not from `UApp :locale`** (Claude; departs from the issue). The issue planned to map each code to an `@nuxt/ui/locale` export (`LOCALES[].nuxtUi`) and pass it to `UApp`. Nuxt UI 4.13 already does this when `@nuxtjs/i18n` is installed: it matches the same keys (`pt-BR` → `pt_br`, `el-GR` → `el`, and so on) and loads only the one in use. A probe build showed it right in SSR for the cookie, `Accept-Language` and the fallback. The prop would duplicate that, import all 7 locales up front and make the build warn that the dynamic imports are ineffective. So `LOCALES` has no `nuxtUi` field, and a unit test checks that Nuxt UI has a locale for each code.

- **The user-content host serves pastes** (#102, owner). A paste is plain text at `<content-host>/<key>`, or a rendered page when its creator checked "Markdown" (`items.markdown`), with `?raw` for the source and `?download` saving `<key>.txt` or `<key>.md`. The view page links to them as Preview (rendered Markdown) and Raw, both in a new tab, plus Download.
  - **Why**: Markdown is rendered only on the content host, never on the app host, as for `.md` files (#71). Raw and Download give a paste a stable direct URL, like a file's.
  - **No Range for pastes**: a paste is at most 100 KB, read from the DB. It isn't a file's bytes, like a rendered Markdown page.
  - **Protected pastes use the same signed URLs as protected files** (#76): the unlock and the owner's view return a `contentUrl` that works for 4 hours. A signed URL is a bearer token, so a protected item's Copy menu offers no direct link.
  - **The flag isn't payload**: it says nothing about the text, so a purge keeps it, like `keep_metadata`.
- **A text file's first 100 KB is shown on its view page** (#102, owner). It's escaped text in a `<pre>`, like a paste, Markdown included, and never rendered on the app host. This refines the 2026-12-06 rule that text is only opened from the content host: showing escaped text isn't framing or rendering, so it doesn't expose the app host. The cap is the paste cap (a text file can be 5 MB), so the page stays light. The rest is a click away (Raw).
- **Preview and Raw** (#102, owner): "Preview" opens rendered Markdown (a paste or a `.md` file), "Raw" the plain text. A text file's "Open" became one or both of them; "Open" stays for PDFs.
- **One Copy button for every item** (#102, owner): "Copy link" (the short URL) with a menu of direct links on the content host, as videos had (#77). It replaces the separate "Copy direct link" button.

- **An item's owner is never asked for its password** (#100, owner). `GET /api/items/:key` reads the session without requiring one (`currentUser()`). For the signed-in creator, it returns `owned: true` and, for a protected item, `unlocked`: the payload `POST /api/items/:key/unlock` would return (`unlockedPayload()`, shared by both), with a signed URL for a file. It also returns an unprotected link's target to its owner, which gives a link a view page for them. Everyone else gets what they got before, plus `owned: false`.
  - **Why**: creating something now opens its page (#100), and the creator shouldn't type the password they just set. The dashboard already shows the owner the target, the start of the text and the file name of protected items, so this shows nothing new.
  - **Not a one-time token or browser storage**: a token in the URL ends up in history and logs, and `localStorage` would keep a password on disk. The session already proves who the owner is, so no new secret is needed, and it holds on reload.
  - **A banned user counts as signed out**, like everywhere else they're refused.
  - This replaces #59's "every visit asks again, the owner included".
- **Creating anything opens its view page, which shows the password once** (#100, owner). The result cards under the forms are gone.
  - **The password goes from the form to the page in memory** (`useCreatedItem()`, Nuxt `useState`, a client-side navigation), and the page clears it at once. Never in the URL (history, logs, `Referer`) or in `localStorage`/`sessionStorage` (on disk). A reload, Back or Forward no longer shows it, as "It won't be shown again" promised before. The owner still sees the item's content afterwards: they're never asked for the password.
- **Every item opens on its view page, a link included, and the view page ends its button row with Delete or Report** (#100, owner).
  - **Why**: the dashboard's Open used to take a link straight to its target, while pastes and files opened their page. Now every kind opens `/view/:key`, and a link's page has its own Open (the target, in a new tab). The owner can delete from there, and reporting one's own item made no sense, so they get Delete instead of Report. Report moved from a link under the content to a button with the others.
- **The File tab shows a photo's, video's or audio file's metadata and lets the uploader choose whether it's stripped** (#96, owner; spec: [specs/files.md](specs/files.md#metadata)). This replaces #69's "every image is stripped" and #77's "the video original stays untouched".
  - **Why**: the uploader should see what a file gives away (GPS, camera, dates, tags) and decide. Some want it kept: a photographer's credits, a recording's tags.
  - **Defaults**: when the page finds metadata, "remove" is unchecked (the owner's choice: keeping is the default for what the uploader sees). When it finds none, or can't read the format (WebM, MKV, AVI), "remove" is checked, because metadata the uploader never saw should only be kept on purpose. A caller that omits `keepMetadata` gets it stripped.
  - **Read in the browser, stripped on the server.** The page reads only the byte ranges each format needs (box headers and `moov`, the ID3 tag, the leading FLAC blocks or Ogg pages), never all of a 500 MB video, with no dependency. The server still detects the type and does the stripping, so a page that can't read a format costs only visibility, never privacy.
  - **Video and audio are remuxed by ffmpeg at finish**, before the file is live, so it's never served with what the uploader removed. `-c copy`: no re-encoding, the same packets (checked in the tests). The last chunk waits for it; a background strip would have served the metadata for a while. Data tracks, attachments and cover art go with it. A stripped MP4 also gets its index first, so one that every browser plays needs no transcoded copy.
  - **AVIF can't be stripped** (#69), so its box says so, with no checkbox.
  - **Implementation details**: `stripArgs()` sits in `server/utils/video.ts`, next to the other ffmpeg arguments, rather than in a new `media-strip.ts` as the issue planned. The reader returns the detected format with the metadata (`{ format, metadata }`), so the page can tell AVIF apart.
- **Video and audio drop `sandbox` from their CSP** (bug fix, spec: [specs/files.md](specs/files.md#user-content-host)). Their policy is now `default-src 'none'; media-src 'self'; frame-ancestors 'none'`.
  - **Why**: a video opened directly on the user-content host didn't play in Safari, though the file was an H.264 + AAC MP4 with its index first and Range requests worked. Safari's console said "Blocked script execution … because the document's frame is sandboxed and the 'allow-scripts' permission is not set": Safari builds the media document's player with a script of its own, and `sandbox` blocks it. Firefox and Chrome don't need one. It follows the `media-src 'self'` fix below, which was only tested in Firefox.
  - **Safe**: the response is `video/*` or `audio/*` with `nosniff`, so the browser makes the document itself and never parses the bytes as HTML. `default-src 'none'` still blocks every page script (the browser's own scripts are exempt from CSP, not from `sandbox`), and `frame-ancestors 'none'` still forbids framing. The user-content host holds no cookies or session, so the opaque origin `sandbox` gave protected almost nothing.
  - **Not `sandbox allow-scripts`**: it keeps an opaque origin, and how WebKit resolves `'self'` for one is a second unknown. Without `sandbox`, `'self'` is the user-content host everywhere.
  - **Only video and audio**, `?download` and a video's `?transcoded` MP4 included. Images (and a video's `?poster` JPEG), PDFs, text and archives keep `sandbox; default-src 'none'; frame-ancestors 'none'`, and rendered Markdown keeps its own policy.
- **No transcoded copy of an MP4 that every browser already plays, and the visitor's browser decides whether it plays the original early** (#77, owner, after testing; spec: [specs/files.md](specs/files.md#transcoding)).
  - **Why no copy**: in the owner's tests, four H.264 + AAC MP4s within 1080p, their index already first, got "transcoded" copies 0.1–2% larger than the originals: a remux keeps the same packets (checked byte for byte), and ffmpeg's index is a little larger. The copy only dropped metadata, which the served original keeps anyway, and a 1-hour video wasted 320 MB. Re-encoding such low-bitrate files wouldn't shrink them without losing quality. Such a video gets only a poster, and its menus offer only the original. An H.264 MOV, or an MP4 with its index at the end, is still remuxed: that does help. This narrows the earlier "every video gets a copy".
  - **Why the browser decides**: an iPhone HEVC MP4 waited behind the placeholder in browsers that play HEVC, because the server played an original early only if every browser could (Firefox on Linux and Chrome without a hardware decoder can't). The server now stores the original's RFC 6381 codecs (`original_codecs`), and the page plays it early when `canPlayType` answers `"probably"`, falling back to the placeholder if it still fails. MP4 and WebM only: Chrome plays some MOV files but says it can't. Rows uploaded before this keep the earlier behavior.
- **Every video gets a transcoded MP4 in the background, kept next to the original, which is live at once** (#77, replanned by the owner on 2026-12-07; spec: [specs/files.md](specs/files.md#transcoding)).
  - **Why**: sharing comes first. The first plan held a video back ("Processing…", not live) until ffmpeg finished, which could take minutes for a phone video on the VPS's ARM cores. Now the upload finishes as before, the short URL works and the original downloads at once. The view page plays the transcoded version once it's ready, the original meanwhile when every browser plays it (H.264 MP4, VP8/VP9/AV1 WebM, checked with ffprobe at finish), and a placeholder otherwise. There's no processing state for the short host, `isLive()` or the dashboard list to know about. _Superseded in part 2026-12-07 (#77, after testing): the visitor's browser decides whether it plays the original early (`canPlayType`, entry above)._
  - **Every video, both versions kept**: Copy and Download always offer the original and the transcoded MP4 (H.264, AAC, at most 1080p in either orientation, `+faststart`, no metadata). H.264 that already fits is only remuxed (`-c copy`, seconds, no quality loss); everything else is encoded with libx264 (`veryfast`, CRF 23). Disk use for videos roughly doubles; #78's storage quota should count the transcoded bytes. _Superseded in part 2026-12-07 (#77, after testing): an MP4 that every browser plays, within 1080p and with its index first, gets no copy, and its menus offer only the original (entry above)._
  - **MOV, Matroska, AVI and 3GP are accepted** and stored as uploaded, under their own types. Their own 415 is gone. A file ffprobe can't read gets a 415 at finish and is tombstoned, like an image the stripper can't walk.
  - **No length limit, only the 500 MB cap.** The planned 30-minute rule and 20-minute timeout are gone. Instead, ffmpeg is killed when its `-progress` output stops advancing for 5 minutes, or past `max(30 min, 4 × duration)`.
  - **A failed job never takes the item down**: the original stays live, and the transcoded option shows "Transcoding failed". Requeueing is a manual SQL fix.
  - **ffmpeg from Debian's packages** in the image's runtime stage, the devcontainer and CI (owner, 2026-12-05). Static builds and `ffmpeg-static` (an install script, blocked by `--ignore-scripts`) were not chosen. It's spawned without a shell, under `nice -n 10`, with `-protocol_whitelist file`, `-threads 2` and the input format forced from the detected type.
  - **One in-process worker, one job at a time**, oldest upload first. Jobs a restart interrupted go back to the queue. Deleting a video kills its job.
  - **A poster for every video**, one JPEG frame at 1 s, so `<video poster>` and the placeholder have a picture.
  - Details the issue left open:
    - **The Copy button copies the short URL**, as "Copy link" did, since it opens the view page. A protected video keeps a plain Copy link button with no menu: a signed URL is a bearer token (#76). Its Download menu works from the signed URL.
    - **The placeholder links the original** (`?download`) itself: the Download menu renders only once opened.
    - **The view page polls** `GET /api/items/:key` every 10 s while an unprotected video's job runs, and never switches a player that has started playing the original. A protected video shows its status as of the unlock.
- **The File tab renders the picked file's thumbnail itself** (bug fix).
  - **Why**: in Safari on macOS and iOS, one upload filled the Network tab with `blob:` "image" rows, each as large as the file, and a large file crashed the tab. A HAR showed the server wasn't involved: one `POST /api/files`, one `PATCH` per chunk. Nuxt UI's `UFileUpload` (4.13.1, the latest) calls `URL.createObjectURL(file)` in its template, so every render makes a new blob URL, never revoked. Its `UAvatar` loads each one in an `<img>`, whatever the type. The form re-renders on every upload progress event and every keystroke, and WebKit reads the whole blob each time, even a video it can't show. Firefox stops after a few bytes.
  - **Fix**: the form fills `UFileUpload`'s `#file-leading` slot, so Nuxt UI's preview never runs. It makes one object URL per picked file, revoked when the file changes or the form unmounts, and only for images (`fileClassFor()`). Videos, PDFs, text, audio and archives show their icon and never go into an `<img>`. No dependency change and no patch to Nuxt UI.

- **File caps raised: video and archives 500 MB, PDF 200 MB** (spec: [specs/files.md](specs/files.md)). Image, text and audio stay as they were, and `MAX_FILE_BYTES` follows the table (now 500 MB).
  - **Why**: uploads are admin-only for now, so larger files carry little risk. Chunks keep every request at 10 MiB, and the free-space reserve still guards the disk. The caps will be reviewed before uploads open to every user.
- **Video and audio files get `media-src 'self'` in their CSP** (bug fix, spec: [specs/files.md](specs/files.md#user-content-host)).
  - **Why**: a video opened directly on the user-content host didn't play in Firefox. The browser makes a media document from it, and that document inherits the file's `sandbox; default-src 'none'` header. Its player fetches the same URL again (Range requests to seek, or to reach an MP4's `moov` box at the end), and `default-src 'none'` blocked those fetches. Firefox then reported a metadata error, because it only had part of the file.
  - **Only video and audio**: an image document needs no further fetches, and PDFs, text and archives are unchanged. `'self'` is the user-content host. `sandbox` with no scripts and `frame-ancestors 'none'` stay. The policy follows the class, with or without `?download`. _Superseded in part 2026-12-07 (bug fix, Safari): video and audio drop `sandbox` (entry above); `frame-ancestors 'none'` stays._
  - The app's `/view/:key` player wasn't affected: a response's CSP doesn't apply when it's loaded as a subresource.
- **User content moves to `fnsusercontent.fyi`**: `ephemeral.fnsusercontent.fyi` in production, `ephemeral.staging.fnsusercontent.fyi` in staging, replacing the `demori.xyz` hosts. It's still a registrable domain apart from the app's and the short links', so uploaded content can never reach the app's cookies. Hosts come from `NUXT_PUBLIC_CONTENT_URL`, so the app doesn't change. DNS, TLS and the proxy are set up on the server.

## 2026-12-06

- **Password-protected files open through a short-lived signed content URL** (#76, owner decisions of 2026-12-05 in the issue; spec: [specs/files.md](specs/files.md#password-protected-files)).
  - **Signed URLs, not cookies**: the bytes come from the user-content host, another site, and browsers block third-party cookies.
  - **The signing key is derived from the app secret with HKDF-SHA256** (info `ephemeral:content-url:v1`), read from `runtimeConfig.appSecret` the way Nuxt's `deriveSecret()` reads it to seal the session. No new environment variable. Rotating the secret invalidates live signed URLs, which is fine for URLs this short-lived. `deriveSecret()` itself isn't used: it's async and Nitro-bound, while the signing module stays pure and unit-tested.
  - **4 hours**, so a long video plays to the end with Range requests, and never past the item's expiry.
  - **No name, size or type before unlocking**: a file name can be as revealing as the content.
  - **A signed URL is a bearer token until it expires**: the File tab says so under the password field, and the view page offers no "Copy direct link" for a protected file. Revoking one early is out of scope.
  - Details the issue left open:
    - **The upload's result card shows no direct URL for a protected file** either: it would answer 403 without a signature. The finishing `PATCH` now returns `protected`. _Superseded 2026-12-07 (#100): the result cards are gone; creating a file opens its view page._
    - **`&download` and `&raw` after a signed URL** (`contentUrlWith()`, `shared/utils/item-urls.ts`): the view page appends them with `&` once the URL has a query.
    - **`exp` must be digits only and `sig` exactly 43 base64url characters**, and a repeated parameter fails. The signature is over `exp` as received, so `0123` isn't `123`.
    - **The order on the content host is 404, 410, then 403**: an expired protected file answers 410 with or without a signature, like the view page and the unlock, which also answer 410 before checking the password.
    - **Abuse report emails keep the unsigned content URL**: for a protected file it answers 403, and the operator reaches the bytes on the server.

- **Archives: zip, gzip, bzip2, xz, 7z and tar, download only** (#75, owner decisions of 2026-12-05 and 2026-12-06 in the issue; spec: [specs/files.md](specs/files.md#type-detection)).
  - **Never extracted, listed or previewed, always `attachment`**, with or without `?download`. The CSP stays `sandbox; default-src 'none'`. Nothing is unpacked on the server, so zip bombs don't apply. The view page shows a file card with Download as its main button, and no Open, since an archive has nothing to show. Class `archive`, cap 100 MB. _Superseded in part 2026-12-07 (file caps raised): archives are capped at 500 MB._
  - **Compressed tars keep their short form**: gzip, bzip2 and xz keep `.tgz`, `.tbz2` or `.txz`, and `.tar.gz`, `.tar.bz2` and `.tar.xz` stay as they are. Otherwise they get `.gz`, `.bz2` or `.xz`. 7z and tar get `.7z` and `.tar`.
  - **A zip keeps its own extension, except for a denylist that gets 415.** Magic bytes can't tell a docx from an apk. What matters is never serving a file under a name the OS installs or runs, because the OS acts on the extension once the file is downloaded. Polyglots make it worse: a zip's stored entries keep their raw bytes, and HTML and script parsers skip the binary around them, so a zip saved as `.html` or `.hta` can run when opened. `EXECUTABLE_ZIP_EXTENSIONS` (`shared/utils/files.ts`, one constant, shared because the form shows the 415 that lists it) holds apps and packages, web pages and HTML applications, and executables, scripts and shortcuts. Matching is on the last extension only, case ignored: `page.html.zip` is fine, `archive.zip.html` is refused. Any other extension stays (`report.docx`, `map.kmz`), and a zip without one gets `.zip`.
  - **Refusing beats renaming to `.zip`**: renaming would silently change what the user uploaded, and the uploader can rename the file back anyway. Refusing by extension can be bypassed by renaming before upload. That's accepted. Reading the zip's central-directory names (without extracting) is deferred to #78.
  - **Malware**: archives are the usual way malware spreads, and the content domain's reputation (Safe Browsing) would suffer. That's acceptable while uploads are admin-only. #78 decides whether users may upload archives.
  - Details the issue left open:
    - **Stricter than the issue: bzip2 needs a block size `1`–`9` and a block or end-of-stream magic after `BZh`, and gzip needs the deflate method byte `08`.** Magic bytes are checked before text, so a bare `BZh` would turn a text file starting with "BZh" into a bzip2.
    - **tar is checked first** among the signatures: a tar starts with its first entry's name, which may look like another format's magic (`GIF89a.txt`). The other way round, a file with `ustar` at 257 is served as an attachment, which is the safe side.
    - **A download name never doubles an extension**, for every class: `site.7z.zip` that is a 7z downloads as `site.7z`, and `photo.png.txt` that is a PNG as `photo.png` (it used to be `photo.png.png`).
    - The form's `accept` list adds the archive types and extensions, and the zip-based document extensions `docx`, `xlsx`, `pptx`, `odt`, `ods`, `odp`, `epub`, `kmz`, `3mf`, `sketch`, so the picker doesn't grey them out. Another zip-based file can still be picked with "All files". The refused-extensions 415 comes from the server once the bytes are in, since only then is the file known to be a zip.

- **Audio: MP3, M4A, Ogg (Vorbis, Opus), WAV and FLAC, played by the browser's own player** (#74, owner decisions of 2026-12-05 in the issue; spec: [specs/files.md](specs/files.md#type-detection)).
  - **Formats by their bytes**: MP3 by an ID3v2 tag or an MPEG layer III frame header, M4A by the `ftyp` major brand `M4A ` (not on the MP4 video allowlist), Ogg by `OggS` plus a Vorbis or Opus first packet (Ogg Theora video is refused), WAV by `RIFF…WAVE`, FLAC by `fLaC`. Class `audio`, cap 100 MB.
  - **`<audio controls preload="metadata">`**, full width, no library, no autoplay, a Download link as the fallback. Every format plays natively, so nothing is transcoded. Range requests (#73) already serve the bytes.
  - **Tags (ID3 artist, album, cover art) stay as uploaded**: they're not location data, and the uploader chose them. _Superseded 2026-12-07 (#96): the Privacy check shows them, and they're stripped unless the uploader keeps them._
  - **Safari plays Ogg Vorbis and Ogg Opus since Safari 18.4** (March 2025, macOS Sequoia 15.4, iOS 18.4, iPadOS 18.4; "WebKit Features in Safari 18.4" on the WebKit blog). Current Safari plays every accepted format, so the view page has no Safari note. The release names only macOS Sequoia, so older systems (macOS Sonoma and Ventura, iOS 17) may not play Ogg. The Download button stays on the page for them. The owner's manual check confirms it in real browsers.
  - Details the issue left open:
    - **Stricter than the issue: an ID3v2 tag must have a major version of 2 to 4, a revision other than `FF` and a syncsafe size** (4 bytes below `80`), and an MPEG frame header must not use the reserved version `01`. Magic bytes are checked before text, so a bare `ID3` would turn `ID3 tags explained.md` into an MP3.
    - An Ogg is read only up to its first packet. The lacing table is followed, but the CRC isn't checked.
    - Ogg is downloaded as `.ogg`, an Opus file too (`voice.opus` → `voice.ogg`): one canonical extension per type, and every player opens `.ogg`.
    - An audio-only MP4 with a video major brand (`isom`, `mp42`, written by some Android recorders) stays `video/mp4` and plays in `<video>`. Telling it apart would mean walking the `moov` box.
    - The form's `accept` list adds `audio/x-m4a` and the extensions `.mp3`, `.m4a`, `.ogg`, `.oga`, `.opus`, `.wav`, `.flac`. Some systems give audio files no type or another name (`audio/x-wav`, `audio/x-flac`), which only pick the cap and the icon. The server decides from the bytes.

- **Videos: MP4 and WebM played by the browser's own player, and Range requests on the content host** (#73, owner decisions of 2026-12-05 in the issue; spec: [specs/files.md](specs/files.md#range-requests)).
  - **MP4 by an allowlist of `ftyp` major brands** (`isom`, `iso2`, `iso4`, `iso5`, `iso6`, `mp41`, `mp42`, `avc1`, `dash`, `M4V `). The `ftyp` box is shared with MOV, 3GP, M4A, AVIF and HEIC, so "any `ftyp`" would let in formats browsers can't play. Only the major brand counts: a camera brand with `mp42` among its compatible brands is refused.
  - **WebM by its EBML DocType** (`webm`), read by walking the EBML header's elements. Matroska shares the magic bytes but not the DocType, and browsers don't all play it.
  - **MOV, Matroska, AVI and 3GP are refused for now**, with their own 415 ("This video format isn't supported yet. Upload an MP4 or WebM."), so iPhone users know what to do. #77 converts them with ffmpeg. _Superseded 2026-12-07 (#77): they're accepted and stored under their own types, and their 415 is gone._
  - **No codec check**: without ffprobe the server can't see the codec inside an MP4. H.264 plays everywhere, HEVC only where the browser and OS support it, so the view page says "If the video doesn't play, download it." _Superseded 2026-12-07 (#77): ffprobe reads every video at finish, and the view page plays a transcoded copy or shows a placeholder._
  - **The browser's own player**, `<video controls preload="metadata" playsinline>`, no autoplay. Plyr and Vidstack only pay off with adaptive streaming (HLS), which is out of scope.
  - **Range for every file** (`server/utils/http-range.ts`): one range → 206, unsatisfiable → 416 with `Content-Range: bytes */size`, anything else (several ranges, bad syntax, a start after the end, an `If-Range` other than `Last-Modified`) → the whole 200, as RFC 9110 allows. `Accept-Ranges: bytes` and `Last-Modified` (`uploaded_at`) on every file. Safari won't play a video without Range, and it also helps large PDFs and resumed downloads.
  - **Cap: 100 MB** for video, so `MAX_FILE_BYTES` (the most a create may declare) is now 100 MB. _Superseded 2026-12-07 (file caps raised): video is capped at 500 MB, and `MAX_FILE_BYTES` follows._
  - Details the issue left open:
    - **Departs from the issue: a rendered Markdown page ignores `Range`** and sends neither `Accept-Ranges` nor `Last-Modified`. It's generated per request, not the file's bytes, so a byte range of it means nothing. `?raw` and `?download` send the file and answer ranges.
    - `If-Range` matches only the exact `Last-Modified` string. No ETag is sent, so an entity tag never matches and the client gets the current file whole.
    - The 416 has a plain-text body and `Cache-Control: no-store`, like the content host's 404 and 410.
    - The video 415 is chosen only after text detection fails, so a valid text file can never be refused as a video.
    - An audio-only MP4 with an allowlisted brand is accepted as `video/mp4`: the `<video>` element plays it. `M4A ` stays refused until #74. _Superseded in part 2026-12-06 (#74): `M4A ` is accepted as audio._
    - The File tab shows the video message for a dropped file whose browser type is `video/…` but not on the accept list (a MOV is `video/quicktime`). _Superseded 2026-12-07 (#77): MOV and the other video formats are accepted._

- **Files are uploaded in chunks with our own small protocol, and the page resumes after a network error** (#72, owner decisions of 2026-12-05 in the issue; spec: [specs/files.md](specs/files.md#upload-protocol)).
  - **Own protocol, modeled on the core of tus, no dependency.** `@tus/server` and `tus-js-client` were weighed: two dependencies for features not needed here (resume across sessions, S3 storage, parallel uploads).
  - **10 MiB chunks** (`NUXT_UPLOAD_CHUNK_BYTES`, sent as `chunkSize` so the client never hardcodes it): far below Cloudflare's 100 MB request cap on staging, and a failed chunk costs at most 10 MiB. The app host's proxy body limit drops to `16m`.
  - **The offset is the partial file's size on disk**: no new column. A cut-off chunk keeps the bytes that arrived, in order. The per-key lock is released only once the partial file is closed, so the next request never reads a size that's still growing.
  - **`PUT` is removed**: one path for every size, a small file is one `PATCH`.
  - **Abandoned = 24 hours without a chunk** (the partial file's `mtime`, else `created_at`), replacing #67's 6 hours after create. A key with a chunk in flight is never abandoned. The DB function takes the idle keys from the task, which reads the `mtime`s.
  - Details the issue left open:
    - A refused chunk (413 over `chunkSize`, 409 wrong offset, 400 past the declared size or a malformed header) changes nothing and keeps the upload pending, as tus does. Only a failure while finishing (type, class cap, tombstoned meanwhile) tombstones the item. #67's "one attempt per key" no longer holds: resuming needs more than one request.
    - A 409 for a key already in flight carries no `Upload-Offset`, so the client tells it apart from an offset mismatch and treats it like a network error (wait, `HEAD`, continue): after a dropped connection, the server may not have noticed yet.
    - The 5 retries are counted per run of failures: the count restarts after each acknowledged chunk, so a long upload over a flaky network isn't capped at 5 hiccups in total.
    - An empty chunk at the declared size finishes a file whose bytes all arrived before a failure (for example a lost response to the last chunk before it was finished).
    - Cancel sets `deleted_at` as well as `purged_at`, like an owner delete. The form also calls `DELETE` after any failure it can't resume from (a 404 if the server already tombstoned it), so `.partial/` doesn't keep the bytes for 24 hours.
    - A disabled pending upload can't be cancelled by its owner: it's left to its expiry, like any disabled item.

- **Markdown files are rendered on the user-content host, opened rather than framed** (#71, owner decisions in the issue; spec: [specs/files.md](specs/files.md#rendered-markdown)).
  - `markdown-it`, with `html: false`, `linkify: true`, no typographer, no `breaks`. It covers CommonMark plus tables and strikethrough. It isn't dependency-free as the issue said: it brings six small packages (`argparse`, `entities`, `linkify-it`, `mdurl`, `punycode.js`, `uc.micro`).
  - `@types/markdown-it`, named in the issue, wasn't installed: markdown-it 15 ships its own types.
  - **No HTML sanitizer**: with raw HTML off it's escaped, never passed through, and markdown-it's default `validateLink` refuses `javascript:`, `vbscript:`, `file:` and non-image `data:` URLs. The CSP allows no scripts as a second layer.
  - **Images become links** labeled with their alt text: a remote image would let a file's author track every viewer. The CSP has no `img-src` either.
  - **CSS system colors** (`Canvas`, `CanvasText`, `LinkText`, `GrayText`) with `color-scheme: light dark`: the page follows the device's mode with no hex values, which CLAUDE.md allows only in the icons and the status page.
  - **1 MB render cap**: a larger `.md` is served as plain text, so rendering stays fast. `?raw` and `?download` always send the source.
  - **Departs from the issue: not framed** (owner, 2026-12-06). The issue, written before #70 settled that user content is never framed, planned an `<iframe sandbox>` on `/view/:key` and `frame-ancestors <app origin>`. The rendered page keeps `frame-ancestors 'none'`, and the view page keeps the file card with Open, plus a Raw link (_superseded 2026-12-07 (#102): a text file shows its first 100 KB as escaped text, with Preview and Raw_). The CSP is `sandbox allow-popups allow-popups-to-escape-sandbox; default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'`.
  - The rendered page sends no `Content-Disposition`: inline is the default, and a `.md` name would be wrong for the HTML page a browser saves.

- **User content is never framed: `frame-ancestors 'none'` for every file, and `/view/:key` links to PDFs and text instead of embedding them** (#70, owner; spec: [specs/files.md](specs/files.md#user-content-host)). This departs from the issue, which planned an `<iframe>` for PDFs (without `sandbox`) and an `<iframe sandbox>` for text, and a narrower CSP for PDFs if needed.
  - Owner's check (tables below): Chrome 158, Firefox 161 and Safari 27.3 on macOS, plus Safari 27.2 and Firefox 161.1 on iOS 18.7.
    - **Top-level:** a PDF renders in every browser with every header tested, `sandbox; default-src 'none'` included.
    - **`<iframe>`:** blocked whenever the header has no `frame-ancestors`, with or without `sandbox`. With `default-src 'none'; frame-ancestors <app>` (no `sandbox`), it renders on desktop but only partly on iOS.
    - **`<embed>`/`<object>`:** Chrome and Firefox on macOS block them without `frame-ancestors`. Safari (macOS and iOS) and Firefox on iOS (WebKit) render them with every header.
    - So a framed preview would need `sandbox` dropped for PDFs, and it would still fail on iOS. This matches the public reports (crbug.com/1187122, Jira and Redmine excluding PDFs from `sandbox`).
  - Caveat: the test responses also sent `X-Frame-Options`, so the "blocked" results reflect that header as well as the viewers. `sandbox` combined with `frame-ancestors <app origin>` wasn't tested. It only needs testing if framing comes back.
  - Result: one header for all user content, `sandbox; default-src 'none'; frame-ancestors 'none'`, with no PDF exception. The app's view page shows a file card with **Open** (the content URL in a new tab, `rel="noopener noreferrer"`) and Download for PDFs and text. Images keep `<img>`, which isn't framing. _Superseded in part: text on 2026-12-07 (#102), which shows its first 100 KB as escaped text with Preview and Raw; video and audio on 2026-12-07 (bug fixes), which drop `sandbox` and add `media-src 'self'`._
  - Text is read whole only when its name has a text extension and it fits the 5 MB cap. A larger file with a text extension gets 413 without being read, and any other unrecognized file gets 415. Magic bytes are checked first, so a PDF or PNG named `.txt` is detected as what it is.
  - The File tab picks the cap and icon from the browser's type and, failing that, the extension (a `.log` often has no browser type). The server still decides from the bytes. The server's 415 message lists the accepted formats, the same text the File tab shows.

  PDF rendering results, as the owner recorded them. `{app}` is the test page's origin, and the `sandbox; default-src 'none'` row appears twice in each run, as recorded.

  **Firefox 161 — 2026-12-06**

  UA: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:161.0) Gecko/20100101 Firefox/161.0`

  | Content-Security-Policy                                       | Top-level | iframe  | embed   | object  |
  | ------------------------------------------------------------- | --------- | ------- | ------- | ------- |
  | `(none)`                                                      | renders   | blocked | blocked | blocked |
  | `sandbox; default-src 'none'`                                 | renders   | blocked | blocked | blocked |
  | `sandbox; default-src 'none'`                                 | renders   | blocked | blocked | blocked |
  | `default-src 'none'`                                          | renders   | blocked | blocked | blocked |
  | `default-src 'none'; frame-ancestors http://localhost:8080`   | renders   | renders | blocked | blocked |
  | `sandbox allow-scripts; default-src 'none'`                   | renders   | blocked | blocked | blocked |
  | `sandbox allow-scripts allow-same-origin; default-src 'none'` | renders   | blocked | blocked | blocked |
  | `default-src 'none'; frame-ancestors {app}`                   | renders   | renders | blocked | blocked |

  **Safari 27.3 — 2026-12-06**

  UA: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Safari/605.1.15`

  | Content-Security-Policy                                       | Top-level | iframe  | embed   | object  |
  | ------------------------------------------------------------- | --------- | ------- | ------- | ------- |
  | `(none)`                                                      | renders   | blocked | renders | renders |
  | `sandbox; default-src 'none'`                                 | renders   | blocked | renders | renders |
  | `sandbox; default-src 'none'`                                 | renders   | blocked | renders | renders |
  | `default-src 'none'`                                          | renders   | blocked | renders | renders |
  | `default-src 'none'; frame-ancestors http://localhost:8080`   | renders   | renders | renders | renders |
  | `sandbox allow-scripts; default-src 'none'`                   | renders   | blocked | renders | renders |
  | `sandbox allow-scripts allow-same-origin; default-src 'none'` | renders   | blocked | renders | renders |
  | `default-src 'none'; frame-ancestors {app}`                   | renders   | renders | renders | renders |

  **Chrome 158 — 2026-12-06**

  UA: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36`

  | Content-Security-Policy                                       | Top-level | iframe  | embed   | object  |
  | ------------------------------------------------------------- | --------- | ------- | ------- | ------- |
  | `(none)`                                                      | renders   | blocked | blocked | blocked |
  | `sandbox; default-src 'none'`                                 | renders   | blocked | blocked | blocked |
  | `sandbox; default-src 'none'`                                 | renders   | blocked | blocked | blocked |
  | `default-src 'none'`                                          | renders   | blocked | blocked | blocked |
  | `default-src 'none'; frame-ancestors http://localhost:8080`   | renders   | renders | renders | renders |
  | `sandbox allow-scripts; default-src 'none'`                   | renders   | blocked | blocked | blocked |
  | `sandbox allow-scripts allow-same-origin; default-src 'none'` | renders   | blocked | blocked | blocked |
  | `default-src 'none'; frame-ancestors {app}`                   | renders   | renders | renders | renders |

  **Firefox (iOS) — 2026-12-06**

  UA: `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/161.1 Mobile/15E148 Safari/604.1`

  | Content-Security-Policy                                         | Top-level | iframe  | embed   | object  |
  | --------------------------------------------------------------- | --------- | ------- | ------- | ------- |
  | `(none)`                                                        | renders   | blocked | renders | renders |
  | `sandbox; default-src 'none'`                                   | renders   | blocked | renders | renders |
  | `sandbox; default-src 'none'`                                   | renders   | blocked | renders | renders |
  | `default-src 'none'`                                            | renders   | blocked | renders | renders |
  | `default-src 'none'; frame-ancestors http://192.168.0.104:8080` | renders   | partial | renders | renders |
  | `sandbox allow-scripts; default-src 'none'`                     | renders   | blocked | renders | renders |
  | `sandbox allow-scripts allow-same-origin; default-src 'none'`   | renders   | blocked | renders | renders |
  | `default-src 'none'; frame-ancestors {app}`                     | renders   | partial | renders | renders |

  **Safari 27.2 (iOS) — 2026-12-06**

  UA: `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1`

  | Content-Security-Policy                                         | Top-level | iframe  | embed   | object  |
  | --------------------------------------------------------------- | --------- | ------- | ------- | ------- |
  | `(none)`                                                        | renders   | blocked | renders | renders |
  | `sandbox; default-src 'none'`                                   | renders   | blocked | renders | renders |
  | `sandbox; default-src 'none'`                                   | renders   | blocked | renders | renders |
  | `default-src 'none'`                                            | renders   | blocked | renders | renders |
  | `default-src 'none'; frame-ancestors http://192.168.0.104:8080` | renders   | partial | renders | renders |
  | `sandbox allow-scripts; default-src 'none'`                     | renders   | blocked | renders | renders |
  | `sandbox allow-scripts allow-same-origin; default-src 'none'`   | renders   | blocked | renders | renders |
  | `default-src 'none'; frame-ancestors {app}`                     | renders   | partial | renders | renders |

- **Uploaded images lose their metadata without re-encoding** (#69, owner decisions in the issue; spec: [specs/files.md](specs/files.md#metadata)). _Superseded in part 2026-12-07 (#96): the uploader sees the metadata and chooses whether it's stripped; the stripper itself is unchanged._
  - A small hand-written stripper drops whole metadata blocks (Exif, XMP, IPTC, comments, text chunks) from JPEG, PNG, WebP and GIF and copies every other byte. exiftool (Perl in the image) and sharp (it re-encodes) were not chosen: no quality loss, no dependency.
  - A JPEG keeps its Orientation in a minimal Exif segment (one IFD, one tag) so phone photos don't show rotated.
  - AVIF passes through unchanged: removing its Exif item means rewriting `iloc` offsets, and cameras rarely produce AVIF.
  - An image whose structure can't be walked is refused (415 "This image couldn't be read.") and tombstoned. Points settled while implementing it: a JPEG that reaches EOI without a scan (a tables-only stream, like the test fixture) is accepted as is; a GIF that ends between blocks without its trailer is accepted; a broken Exif doesn't refuse the image, it loses its Orientation. The File tab shows that message instead of "unsupported type" for this 415.

- **The dashboard uploads files, and `/view/:key` previews images** (#68). Points settled while implementing it:
  - A file dropped on the File tab whose browser type isn't in the accepted list is refused in the browser, with the same message as the server's 415. `UFileUpload` filters dropped files by `accept` before the form sees them. A file picked with the dialog (where "All files" can be chosen) still goes to the server, which decides from the bytes.
  - `formatBytes()` moves to the next unit on the rounded value, so a size just under 1 MB shows as `1 MB`, not `1024 KB`.
  - The 404/410 description on `/view/:key` became "Links, pastes and files on Ephemeral expire.", along with the titles.
  - `vue/html-self-closing` is off. The view page's `<img>` is the first void element in a template: Prettier writes it as `<img />` and the rule warned about it. Formatting belongs to Prettier.

- **Images are stored and served from the user-content host** (#67). Points the issue left open, settled while implementing it:
  - One attempt per key. A `PUT` without `Content-Length` (411) also tombstones the item, like every other failure once the owner's request is accepted. Only the 409 for a second request in flight changes nothing, since the first one is still running. The client (#68) always sends a length, so a retry needs a new create, which is cheap. _Superseded 2026-12-06 (#72): `PUT` is gone; a refused chunk keeps the upload pending, and only a failure while finishing tombstones it._
  - Finishing an upload renames the file and marks the item uploaded in the same tick (`renameSync`, then the synchronous update). The orphan sweep can then delete every finished file whose item isn't live without racing an upload that is finishing.
  - The report email gives a file still uploading the status `pending`, instead of calling it `expired`.
  - The content and unknown hosts' plain-text 404 now also sends `X-Content-Type-Options: nosniff` and `Cache-Control: no-store`, and shares one helper with the content host's 410 (`Gone`).
  - The `Content-Disposition` ASCII fallback drops accents (`café` → `cafe`) before replacing what's left of non-ASCII with `_`.

## 2026-12-05

- **File uploads are planned as 12 issues in the milestone "File uploads"** (owner, spec: [specs/files.md](specs/files.md)).
  - Admins only until the last step, which opens uploads to every signed-in user (owner). CLAUDE.md's "File uploads are admin-only" holds until then.
  - Extras on top of images, documents and video: audio, download-only archives, rendered Markdown (owner). HEIC and SVG are not planned: HEIC needs conversion, SVG can carry scripts.
  - Unprotected files get a stable direct URL on the content host until they expire, hotlinking included (owner). Password-protected files get short-lived signed URLs (HMAC, key derived from `NUXT_APP_SECRET` with HKDF), because the content host is cross-site and cookies wouldn't reach it.
  - Chunked uploads come before video and transcoding. One request through Cloudflare (staging) is capped at 100 MB, a failed large request restarts from zero, and chunks keep the proxy's body limit small. Chunks are 10 MiB, sent by the server.
  - Uploads take two steps, create (JSON) then the bytes, so expiry, custom key, quota and disk space are checked before any bytes are sent, and chunking extends the protocol instead of replacing it.
  - Types are detected from magic bytes with a hand-written table, never from the client's MIME type or the extension. No dependency for detection, metadata stripping, chunking or signing: the only new ones planned are `markdown-it` (rendered Markdown) and ffmpeg in the image (transcoding).
  - The browser's own `<video>` and `<audio>` players, no player library: there's no adaptive streaming to drive.
  - Viewable classes (image, PDF, text, video, audio) are served `inline` from the content host. Archives are always `attachment`. This replaces "files get `Content-Disposition: attachment`" once the step that serves each class lands.
  - The production content host is served directly, without a CDN proxy (owner).
- **`tar` is overridden to 8.x for the Dependabot alerts** (19 alerts, #4–#24). The override is `^8.0.2` in `package.json`.
  - `@mapbox/node-pre-gyp`, reached through `nitropack` and `@vercel/nft`, pins `tar ^7.4.0`, and its latest release doesn't move to 8. Every tar 7 advisory is fixed in 8.0.0, one in 8.0.2, so an override is the only way to clear them.
  - node-pre-gyp only calls `tar.create` and `tar.extract`, and only in its install, package and test commands. Nothing it loads at runtime touches tar, so no shipped behavior changes. tar 8 needs Node 22 or newer; CI and the image run Node 24.
  - Remove the override once node-pre-gyp depends on tar 8.
- **esbuild's dev-server advisory is dismissed as `not_used`** (#20, medium). The vulnerable copy (0.18) is nested under drizzle-kit's `@esbuild-kit` loader. The advisory concerns `esbuild serve`, which nothing here starts. Fixing it needs a jump from 0.18 to 0.25 inside that loader, so there's no override. Revisit once drizzle-kit stops using `@esbuild-kit`.

- **The short host's 404/410 page is branded and translated** (owner, #63).
  - It stays hand-written HTML rendered by Nitro, not a Vue page: the short host must never render the app shell, its JS or its session.
  - The language comes from `Accept-Language`, matched on the primary subtag, one variant per language (owner): en, pt-BR, es-ES, fr-FR, it-IT, ca-ES, English otherwise. About 20 lines and no i18n dependency. It's the only translated surface: site-wide i18n is out of scope. _Superseded 2026-12-07 (#104): the app host is translated too, and the page takes its languages and strings from the app's (`shared/i18n/locales.ts`, `i18n/locales/`), Greek included._
  - Fixed colors matching the theme, switched by `prefers-color-scheme`. The theme's color can't be read at runtime without Tailwind's palette, so the page carries the brand like the static icons do, and a unit test locks the shared values to the icon generator. That's the one exception to the hex rule. _Superseded in part 2026-12-07 (#104): the language select's flags are a second exception (CLAUDE.md, Conventions)._
  - Paths on the short host that can never be a key get the same branded 404 instead of plain text (owner). The user-content and unknown hosts keep plain text.
  - Text content escapes only `&`, `<` and `>`, so the English strings stay as before ("doesn't", not `doesn&#39;t`).

- **Creators can choose the key** (owner, #61). Any role, links and pastes, through the "Custom short URL" checkbox (owner's wording).
  - Characters: the accepted-key alphabet `[0-9A-Za-z_-]`, not base62 only (owner), so readable slugs like `my-talk` work. At most 32, the accepted-key cap.
  - Minimum length by role: 6 for users (owner), so short keys stay scarce and admin-only; 1 for admins.
  - Case-sensitive, like generated keys. Case-insensitive uniqueness would need a new index, and existing generated keys may already differ only by case.
  - No reserved words: short-host routes that aren't keys (`robots.txt`, `health.json`) contain a `.`, which keys can't.
  - Taken means any row, tombstones included: keys are never reused.
  - The request field is `customKey`, not `key`: `key` is reserved in Vue, and the UForm state must match the schema.
  - Availability is checked on submit only (409). A 409 reveals that a key exists or existed, which the short host's 404/410 already tells anyone, so there's no extra rate limit.
  - `insertItem()` (409 on conflict) lives in `server/utils/custom-key.ts`, not next to `insertWithUniqueKey`: unit tests import `server/utils/keys.ts` and are typechecked without Nitro's auto-imports.

- **Creators can password-protect links and pastes** (owner, #59). Any role. The UI says the content isn't encrypted and that lost passwords can't be recovered.
  - Only a hash is stored, from nuxt-auth-utils' `hashPassword()` (scrypt, random salt, PHC string; `verifyPassword()` compares in constant time). It was already installed, so there's no new dependency and no crypto code of our own. The hash is payload: purge and delete wipe it.
  - Visitors unlock on the app host, at `/view/:key`, for links too (owner). The short host stays redirect-only and never takes a POST body.
  - Nothing about an unlock is remembered: no cookie, no localStorage, no owner bypass (owner). One code path, and the cookie section of the Privacy Policy stays as it is. _Superseded in part 2026-12-07 (#100): the item's owner is never asked; still no cookie or storage._
  - Custom passwords may be anything not blank (owner), trimmed at create and unlock so a copied space doesn't lock anyone out, at most 128 characters to bound the hashing work.
  - Unlock attempts are rate-limited in memory per IP: 10 per 15 minutes per key, 60 per hour overall. There's no per-key cap across IPs, because it would let anyone lock every visitor out of a key. A weak password can still be guessed from many IPs; that's the trade-off of allowing any password.
  - `GET /api/items/:key` replaces `GET /api/pastes/:key`, since the view page now serves protected links too. A protected item's metadata never includes its text or target.
  - The 404/410 copy on `/view/:key` became kind-neutral ("This link or paste…"), since links reach it too. _Superseded 2026-12-06 (#68): "Links, pastes and files on Ephemeral expire."_

- **Creators choose when content expires** (owner, #57). Presets: 10 minutes, 1 hour, 1 day, 1 week, 2 weeks, 1 month, 1 year, never, or a custom date and time.
  - Users get 10 minutes to 1 week, plus a custom time from 30 minutes to 7 days. "Never" shows, disabled, with "You're not allowed to create permanent content."
  - Admins get every option, a custom time up to 365 days, and "never" (`expires_at` NULL). The schema was nullable from the start, `isLive()` treats null as persistent and `purgeExpired()` skips it, so there's no migration.
  - The default stays 1 week, today's behavior. The API also defaults to it when `expiry` is omitted.
- **Presets are fixed durations: 1 month = 30 days, 1 year = 365 days** (#57). Calendar months would make the server math depend on time zones and month lengths, for no real gain.
- **The 30-minute custom minimum applies to admins too** (owner, #57). The presets already cover shorter times.
- **The server allows 2 minutes under the custom minimum, nothing over the maximum** (#57). The form computes the range when the user picks, so a choice right at 30 minutes would otherwise fail after a moment on the page or a little clock skew. With no slack on the maximum, a user can never get past 7 days.
- **`GET /api/me` (`{ isAdmin }`) tells the dashboard which options to show; it's not a session flag** (#57). The sealed session would keep a stale role after `NUXT_ADMIN_USERS` changes, and its shape is fixed (`{ publicId, avatarUrl }`). The flag is cosmetic: every create re-checks the role through `isAdmin()`.
- **The custom picker is `UCalendar` plus `UInputTime`** (#57). The spec asked for a `<UCalendar>` to pick the date and the time, but `UCalendar` picks dates only, so Nuxt UI's time input sits under it in the same popover. The time is in the browser's time zone and is sent as UTC ISO-8601.
- **`@internationalized/date` is a direct dependency** (owner, #57). `@nuxt/ui` already installs it, and the expiry field imports it to build calendar values and bounds. Declaring it pins what we import instead of relying on a transitive install.
- **The legal pages still say "at most 7 days"** (#57). They speak to users ("every link and paste you create"), who can choose at most 7 days. Admin items are the operator's own.

## 2026-12-04

- **Google login replaces GitHub login** (owner, #54). GitHub login is removed entirely. Scopes `openid profile`, the minimum that returns the profile picture; no email. Google also sends the name, which is never read. The account is identified by Google's `sub`, never by email.
- **Users are provider-agnostic: a surrogate `users.id` plus a unique (`provider`, `provider_user_id`)** (#54). A composite primary key would need two foreign key columns on `items`. `id` is AUTOINCREMENT, so it's never reused even if a user row is deleted, like item keys. `provider_user_id` is text: Google's `sub` is up to 255 characters and today longer than `Number.MAX_SAFE_INTEGER`. `provider` is checked in code only (no SQL `CHECK`), so adding a provider needs no table rebuild.
- **No name, email or avatar in the DB** (owner, #54). The avatar URL lives only in the sealed session cookie, for the header. The header shows the avatar only.
- **`users.public_id`, the account number** (owner, #54). It's random base62, 10 characters (about 59 bits), set at the first sign-in and never changed. It's the only user identifier that leaves the server: the session and the account menu (`Account <publicId>`, which users quote in privacy requests), abuse emails, the ops runbook. The internal `id` is for joins only. It's generated with the existing `generateKey()`, not nanoid: same strength, no new dependency. There's no retry on a collision (about 1 in 8·10¹⁷ per pair): the unique index keeps it correct, and that sign-in would fail once.
- **Admins: `NUXT_ADMIN_USERS=google:<sub>,…`** (owner, #54), replacing `NUXT_ADMIN_GITHUB_IDS`. Provider-qualified entries are provider-agnostic, work before the admin first signs in and survive a database reset, unlike internal IDs. The prefix also keeps Nuxt's env parsing from turning a lone ID into a lossy number.
- **Migration 0003 drops the GitHub-era users and leaves their items ownerless** (owner, #54). That data wasn't worth migrating, and production hadn't launched. Bans are dropped with the users. Sealed sessions from that era still decrypt, so `requireUser()` answers 401 to a session without a `publicId`. Rotating `NUXT_APP_SECRET` when deploying signs those sessions out cleanly.
- **The sign-in buttons use Google's multicolor "G" (`i-logos-google-icon`) on an outline neutral button** (#54). Google's branding guidelines ask for the standard logo; it loads from Iconify like the other icons.
- **The dev app host is `localhost:3000`, not `ephemeral.localhost:3000`** (owner, #54). Google exempts only plain `localhost` (and loopback IPs) from HTTPS in OAuth redirect URIs, and the Cloud Console refuses `*.localhost` hosts. Short and content hosts stay `fns.localhost` and `usercontent.localhost`. The session cookie is host-only, so it still never reaches them.

## 2026-12-03

- **`/health.json` on every host reports `host` + `role`, and `version` instead of `commit`** (owner, #52). `host` is the `Host` header as received, and `role` is how the app classified it, so one response tells you which host answered and whether routing saw it right. `version` is the image tag (`<branch-slug>-<sha7>`): it holds the commit plus the branch. `version` and `built_at` are baked in by the image build, because one image serves every environment, while `env` comes from the runtime var `NUXT_ENVIRONMENT`. `status` runs `SELECT 1` (503 `down` on failure), so the route can serve as the container healthcheck and deploy gate.
- **Accepted keys are broader than generated keys** (owner, #49). Legacy short URLs imported from another project include custom keys, so the short host and the report form accept any key matching `^[0-9A-Za-z_-]{1,32}$`, the pattern planned for user-chosen keys. Generated keys stay random base62, 7–8 chars. The pattern lives in one pure module (`shared/utils/keys.ts`). The DB has no `CHECK` on `key`, so no migration.
- **PWA manifest: "Ephemeral", `standalone`, starting at `/`** (owner, #45). `/` already sends signed-in users to the dashboard. The generator writes the manifest, since it holds the tile's hex color.
- **The OG image is the mark only, with no text** (owner, #45). The rasterizer has no font rendering, and drawing the wordmark from path data would add a second geometry source to maintain. `og:title` and `og:description` carry the words.
- **Every app page gets OG meta, paste pages a generic one** (owner, #45). The image and `twitter:card` are global (`app.vue`); title and description are per page. Paste pages are noindex, but links to them get shared: they show "Paste · Ephemeral" and a fixed description, never the paste's text or key.
- **The wordmark is "Ephemeral", capitalized** (owner, during #40). It matches the page titles; the spec first said lowercase.
- **The default layout is a full-height flex column, with `UMain` as `flex-1`.** Nuxt UI gives `UMain` a min-height of the viewport minus the header, which pushed the footer below the fold on short pages.
- **Primary color: stock Tailwind `amber`, shade 700 in light mode and 400 in dark mode.** Nuxt UI's solid components put `text-inverted` on `bg-primary`: white text in light mode, neutral-900 in dark mode. White on amber-500 is 2.15:1 and on amber-600 3.19:1, both below WCAG AA's 4.5:1. White on amber-700 is 5.05:1 (so is amber-700 text on white), and neutral-900 on amber-400 is 10.4:1 (amber-400 on a neutral-900 background too). Nuxt UI sets `--ui-primary` inside `@layer theme`, so two unlayered rules in `main.css` override the shade (`:root` then `.dark`, same specificity). They name a shade, not a color, so the color itself is set only in `app.config.ts` and can change at runtime later.
- **Branding** (spec: [specs/branding.md](specs/branding.md)): an original "dissolving clock" mark, a stock Tailwind `amber` primary (amber-700 in light mode, amber-400 in dark mode) and favicons. Color mode follows the device, with no toggle. Three issues in the MVP milestone (theme, logo, static icons), so production doesn't launch with the Nuxt starter favicon.
- **Static icons are the dark version: an amber-400 mark on a neutral-900 tile**, for `favicon.svg`, `favicon.ico` and `apple-touch-icon.png` alike. The bare amber-400 mark is only 1.7:1 on a white browser tab, and the tile reads on light and dark tabs. This replaces the brief's `favicon.svg` that switched colors with `prefers-color-scheme`. These files and their generator are the only place hex colors are allowed. They're the fixed brand; everything else takes its color from the theme, so users can pick a color later. _Superseded in part 2026-12-05 (#63) and 2026-12-07 (#104): the short host's status page and the language select's flags may use hex too (CLAUDE.md, Conventions)._
- **The PNG and ICO icons come from a committed generator that uses Node built-ins only** (`scripts/generate-icons.ts`). No image tool is installed and none is worth a dependency. The generator reads the same geometry module as `AppLogo`, so the icons can be rebuilt when the mark changes.
- **The clock hand is cut out with `fill-rule="evenodd"`, not a mask.** The SVG has no element IDs, so several logos on one page can't collide and `useId()` isn't needed.
- **The theme and the logo are tested end to end on the SSR HTML, not with component unit tests.** Unit tests run in plain Node without `@vue/test-utils` or a DOM, and `app.config.ts` needs Nuxt's `defineAppConfig`. A component-test setup would add dev dependencies for a handful of assertions.
- **Report keys are extracted without checking the host** (#22). The form accepts a bare key, a short URL or a view URL, with or without the scheme, and keeps only the key. The shared zod schema can't read runtime config, and a URL from another environment, or with a typo in the host, still names the key. Unknown keys are stored too.
- **`notified_at` means the email provider accepted the email** (#22). Without `NUXT_EMAIL_API_KEY` (dev, tests) the email is only logged and `notified_at` stays null, so unsent reports are easy to find. A failed email is logged with the report ID only, never the details, and doesn't fail the request.
- **The report rate limit counts every POST** (#22), invalid ones included, at 5 per hour per IP, in memory only. A burst of malformed requests is as much abuse as valid ones. The IP comes from `X-Real-IP`, not `X-Forwarded-For` as the issue said. The reverse proxy must set `X-Real-IP` to the visitor's address, overwriting the client's value. Proxies and CDNs append to `X-Forwarded-For`, so its first entry is whatever the client sent. Behind a CDN, the proxy must restore the visitor's IP from the CDN's header, trusted only from the CDN's ranges (docs/deployment.md). The Privacy Policy now says the IP is held in memory for up to an hour.
- **`NUXT_EMAIL_API_URL` overrides Resend's endpoint** (#22). It defaults to `https://api.resend.com/emails` and exists so e2e tests can point the server at a local mock: one test proves that no request is made without an API key, another checks the email that is sent.
- **`legal` moved to `shared/utils/legal.ts`** (#22), so the server's `reports:purge` task reads the same `reportRetentionDays` as the Privacy Policy. The task runs hourly next to `items:purge`.
- **The sign-in notice sits under a new hero button, not the header button** (#21). The issue asked for "By signing in you agree…" next to "Sign in with GitHub", but the only such button was the small one in the header, where a line of text is cramped, especially on mobile. The landing hero now has its own "Sign in with GitHub" button with the notice under it; the header button stays.
- **The legal pages describe what the service does today** (#21). Configurable or permanent expiry comes after the MVP, and promising behavior that doesn't exist would make the policy inaccurate. So the pages describe retention through each item's own expiry (shown at creation and in the dashboard) and state today's limit once ("today it is at most 7 days"). When the feature ships, only that clause and `lastUpdated` change, in the same PR. No notice period is planned before release, since the new option is each user's choice for their own new items and existing items keep their expiry. Their facts (operator, addresses, retention) live in `app/utils/legal.ts` (now `shared/utils/legal.ts`).
- **Resend delivers abuse-report emails** (#21, for #22). The Privacy Policy must name its processors, and it ships before #22, so the provider is picked now.
- **Retention: abuse reports 90 days, server logs and backups at most 30 days** (#21). The policy says so, which means backups also hold purged or deleted data for up to 30 days. Report deletion is #22's job; log and backup rotation is handled on the server, outside this repo.

## 2026-12-02

- **A paste is at most 100 KB = 102 400 bytes of UTF-8** (#17). Counted with `TextEncoder`, so the dashboard counter and the server agree, and multi-byte text can't slip past a character count. Content is stored as typed (no trim), but blank text is rejected.
- **Request bodies are capped before parsing** (#17). h3's `readBody` buffers the whole stream, so `assertBodySize()` checks `Content-Length` first: over the cap → 413, no `Content-Length` (chunked) → 411. Node never reads past a declared length, so the header is a real bound. The cap for `POST /api/pastes` is 1 MiB, not 100 KB, because JSON escaping can inflate text up to 6×; the exact limit is zod's job (→ 400).
- **e2e tests run at most 4 files at a time** (#17). Each file builds the app and starts its own server; with 7 files in parallel the 8 GB devcontainer ran out of memory.
- **`NUXT_APP_SECRET` instead of `NUXT_SESSION_PASSWORD`** (#14). nuxt-auth-utils 0.6 seals the session with a secret derived from Nuxt's `appSecret` and ignores `NUXT_SESSION_PASSWORD`, which the issue and spec named. Dev generates the secret, and builds require it. The session cookie is `nuxt-auth-session`, host-only (no `Domain`).
- **The OAuth callback URL comes from `NUXT_PUBLIC_APP_URL`** (#14). nuxt-auth-utils otherwise builds it from the request, which behind nginx depends on `X-Forwarded-Proto`. Reading it from config needs nothing from the proxy and can't drift from the registered callback.
- **One `signIn()` for login, ban check included** (#14). It upserts the user, refuses a banned one with a 403 and no session, then sets the session. The GitHub callback and the e2e test login fixture both call it, so the tests run the real login path minus GitHub. `requireUser()` checks the ban again on every call, since sealed sessions can't be revoked.
- **Logout uses the module's `DELETE /api/_auth/session`** (#14), through `useUserSession().clear()`. No custom route.
- **Test-only server handlers live in `test/fixtures/server/`** (#14), outside `server/`, and are added only through `setup({ nuxtConfig: { serverHandlers } })`. The server tsconfig includes that folder (`nitro.typescript.tsConfig`) so they typecheck with Nitro's auto-imports. A host-routing test asserts that `/__test/login` 404s in a normal build.

- **Migrations ship as SQL files next to the server and run at startup** (#13). A Nitro plugin calls drizzle's migrator on `runtimeConfig.migrationsDir` (`NUXT_MIGRATIONS_DIR`, default `server/db/migrations`). The Dockerfile copies the folder to `/app/migrations` and sets the env var, because drizzle's migrator reads files and `.output` doesn't contain them.
- **The pure DB code takes `db` as an argument** (#13). `openDb(path)` lives in `server/db/client.ts`, and `insertWithUniqueKey(db, …)` and `tombstone(db, key)` take the database explicitly. Only `useDb()` (`server/utils/db.ts`) reads `runtimeConfig`. It's the same split as `host-role.ts`/`host.ts`: tests import the pure modules, and `nuxt typecheck` checks them without Nitro's auto-imports. Callers write `tombstone(useDb(), key)`.
- **`items.kind` has a `CHECK` constraint** (#13), so a hand-written SQL fix can't store an unknown kind.
- **`isLive()` treats a null `expires_at` as live** (#13). That's the persistent-item case the schema leaves room for. Disabled, deleted or purged still wins.
- **DB tests without a server run as their own vitest project, `integration`** (#13). They're too slow and touch disk too much for `unit`, but they don't need a build like `e2e`. Every e2e server gets a temporary database through `testEnv()`.
- **Dependency install scripts never run: `npm ci --ignore-scripts` in the Dockerfile and CI** (#13). The devcontainer's npm already blocks them (`allow-scripts` is empty), and lint, tests and build all pass without them. better-sqlite3 13 ships N-API prebuilds (including linux-arm64) that Nitro traces into `.output`, esbuild gets its binary from a platform package, and vue-demi's script only matters for Vue 2. The first image build failed because npm in Docker ran better-sqlite3's implicit `node-gyp rebuild` with no Python in `node:24-slim`. Blocking scripts everywhere keeps the image the same as what was tested, keeps the build stage toolchain-free, and closes the usual way a compromised package runs code at install time. A future dependency that really needs its script gets an explicit `npm rebuild <pkg>` step. CI runs `nuxt prepare` itself, since `--ignore-scripts` also skips our `postinstall`.
- **Host matching is a pure `resolveHostRole(host, urls)`** in `server/utils/host-role.ts`, wrapped by `getHostRole(event)` (#12). Nitro's auto-imports (`useRuntimeConfig`) don't exist outside a Nitro build, so the pure part is what unit tests cover. Matching is exact on `host:port`, case-insensitive, and reads only `Host`, never `X-Forwarded-Host`.
- **Non-app hosts answer 404 as plain text from the host middleware**, not through `createError` (#12). Nuxt's error page would render the app shell (its HTML and JS) on the short-link and user-content hosts.
- **`X-Frame-Options: DENY` on the app host, dev included** (#12). Nuxt DevTools isn't installed, so no same-origin iframe needs an exception.
- **`@tiptap/*` removed from `package.json`** (#12). They're dependencies of `@nuxt/ui`, so listing them again only added Dependabot noise.
- **Squash into `develop`, merge commits between `develop` and `main`.** One commit per issue keeps `develop` readable and easy to revert. Squashing between the long-lived branches would make them diverge and break the next release PR, so releases and back-merges keep a merge commit.
- **`@types/node` as a devDependency** (#11). The `Host`-header test helper uses `node:http`, and test files must be typechecked, so the node tsconfig (tests, `vitest.config.ts`) gets `types: ['node']`. Pinned to `^24` to match the Node version in CI and Docker.
- **Test files are typechecked through `typescript.nodeTsConfig.include`** in `nuxt.config.ts`, so `nuxt typecheck` covers `test/**` and `vitest.config.ts` without a separate tsconfig.
- **MVP scope** (spec: `specs/mvp.md`, folded into feature specs on 2026-12-08): links and text pastes, always expiring after 7 days, GitHub login to create, Terms, Privacy, Report Abuse. Raw content, file uploads, custom keys, persistent links and an admin UI wait until after the MVP. Small issues in the GitHub milestone "MVP", so each lands as its own PR. _Superseded in part 2026-12-04 (#54): Google login; 2026-12-05 (#57): creators choose when content expires._
- **`/` is a public landing page, `/dashboard` is home when logged in.** Every user is logged in, so the create form and the user's own items share one page. Users can delete their own items, which the Privacy Policy can then promise.
- **Paste text is rendered as escaped text only** (`<pre>{{ }}</pre>`, never `v-html` or markdown). The app host shows text and never serves user content as a document. Rendered or raw content belongs on the user-content host, later.
- **Expired items become tombstones instead of being deleted.** Purging wipes the URL, the paste text and the creator, but keeps the row and its key. This removes the conflict between "never reuse keys" and "purge expired rows", and lets the short host answer 410 (gone) instead of 404 (never existed).
- **Abuse reports are stored and emailed; acting on them is manual SQL for now.** No admin UI in the MVP. The email goes through an HTTP email API with Nitro's `$fetch`, so no SDK or SMTP dependency. Banning needs a `users` table, because sealed-cookie sessions can't be revoked, so the ban is checked on login and on every write.
- **GitHub OAuth with no scopes.** Only the public profile is needed; not storing emails keeps the Privacy Policy short. _Superseded 2026-12-04 (#54): Google login._
- **Testing: Vitest + @nuxt/test-utils, unit and e2e (HTTP against a real build), in CI.** No Playwright until the UI settles. The test login route is injected only in the test build, so it can't ship.
- **No Swagger/OpenAPI.** The API has one client (the app's own forms) and cookie auth, so tests are worth more. Revisit if a token-based public API comes.
- **zod for validation.** One schema per form, shared by Nuxt UI's `UForm` and the server's `readValidatedBody`.

## 2026-12-01

- **Preview environment renamed to staging.** "Staging" is what the server side already calls this environment for other apps. Hosts: `ephemeral.staging.afonso.dev`, `staging.fns.fyi`, `ephemeralusercontent.staging.demori.xyz`. The GitHub Environment and the Deploy workflow option are `staging` too. _User content superseded 2026-12-07: `ephemeral.staging.fnsusercontent.fyi`._
- **The deploy script lives on the server, outside this repo**, and recreates only this service, waiting for a healthcheck and rolling back to the previous tag if it fails. The deploy key's forced command is the security boundary, not the user it belongs to: on a Docker host, deploying needs root-equivalent access anyway.
- **Dependabot runs monthly, with grouped updates.** GitHub Actions bumps arrive as one PR. npm minor and patch bumps arrive as one PR, and each npm major bump gets its own PR so a breaking change can be reviewed alone. Monthly keeps the noise low. Security fixes don't wait for the schedule.

## 2026-11-30

- **Branches: feature → `develop` → `main`.** Hotfixes branch off `main` and are merged back into `develop`. `main` and `develop` require a PR and a passing `check`. Zero approvals, since it's a solo project.
- **Checks on every push; builds and deploys are manual.** No auto-deploy for now. Every push gets feedback, and deploying stays a deliberate step.
- **Checks: eslint, prettier, `nuxt typecheck`, build.** Adds `vue-tsc` as a dev dependency, because `nuxt typecheck` needs it.
- **Images built on a native arm64 runner** (`ubuntu-24.04-arm`, free for public repos). The VPSes are ARM. No QEMU emulation, so builds are faster.
- **Immutable tags `<branch-slug>-<sha7>`, no `latest`.** A tag is one commit, so deploys are reproducible and rollback means deploying an older tag.
- **Public GHCR package.** The repo is public anyway, and the VPSes pull without holding any registry credentials.
- **Deploy over SSH with a forced command.** Each environment has its own key, and that key can only run the server's deploy script with a tag argument. The script owns the compose and env files. This repo doesn't ship VPS files.
- **Production accepts only `main-*` images and needs approval** (GitHub Environment with a required reviewer, limited to `main`). Preview accepts any branch's image.

## 2026-11-29

- **SQLite on a single Node server.** One VPS, small project; no database server needed.
- **Drizzle ORM + better-sqlite3.** Typed schema and migrations via drizzle-kit; better-sqlite3 ships prebuilt linux-arm64 binaries.
- **nuxt-auth-utils for GitHub OAuth.** Sealed cookie sessions, no sessions table. _Superseded in part 2026-12-04 (#54): nuxt-auth-utils with Google OAuth._
- **Hosting: Docker Compose on Oracle Cloud VPSes, behind nginx.** _(Corrected 2026-11-30: preview and production are on separate VPSes.)_ One VPS per environment, all running the same image, each with its own `/data` volume. nginx is already on the VPS, so it's the reverse proxy. It must forward the original `Host` header, since the app routes by host.
- **Backups are handled outside this repo**, with nginx and crons. This repo only keeps the DB backup-friendly: WAL mode, path from env, `/data` mounted from a host folder so a host cron can reach it.
- **Three hosts per environment** (app, short links, user content). User content lives on a separate registrable domain (`demori.xyz`) so uploaded content can never reach the app's cookies. _Superseded 2026-12-07: `fnsusercontent.fyi`._
- **Preview behind Cloudflare Zero Trust.** Access control happens at the edge; the app doesn't gate preview itself.
- **robots.txt depends on the host.** Allowed on the app host, disallowed on short-link and user-content hosts. Served by a server route because one image serves every host and environment.
- **One key namespace** for links, pastes and files. One key generator, one expiry check, every item gets a short URL.
- **Everything expires within 7 days for now.** Schema allows `expires_at = NULL` so admin-only persistent links can come later. No custom keys yet. _Superseded 2026-12-05 (#57, #61): creators choose the expiry (admins up to a year, or never) and may choose the key._
- **GitHub login required to create anything. File uploads admin-only.** Admin identified by numeric GitHub user ID (usernames can change). _Superseded 2026-12-04 (#54): Google login, admins in `NUXT_ADMIN_USERS`._
- **Files on local disk** for now. Object storage (S3/R2) maybe later.
- **No OpenSpec.** CLAUDE.md + this log + plan-mode specs in `docs/specs/` when worth keeping.
- **npm scripts are the source of truth; the Makefile only wraps them.** npm runs `postinstall` (`nuxt prepare`) automatically, and tooling (Docker, CI, editors) expects `npm run`.
