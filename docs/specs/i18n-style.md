# Messages and translations: style guide

Written 2026-12-08 (#112). Decisions are also logged in [decisions.md](../decisions.md).

How to key, write and translate the app's messages in its 7 languages. [i18n.md](i18n.md) explains the machinery: the message files, detection, error codes and the `Intl` helpers. This guide says what to write. Follow it for any change to `i18n/locales/`, `app/legal/`, or a `t()` / `<i18n-t>` call.

## 1. Workflow

1. Before changing a string, find its context (§10). For a new string, decide its UI role (§5).
2. Write the en-US text (§3) and name its key (§2).
3. Add the key to all 7 files in the same commit, at the same position.
4. Translate it with each language's profile (§5), the glossary (§6) and the typography rules (§7). Mind length (§8) and gender (§9).
5. Run `npm run test:unit`, then `lint`, `format:check` and `typecheck`.
6. Add a **Translations** section to the PR body:
   - A table of new or changed keys with their 7 values. For long lists, use one table per language.
   - Notes on judgment calls and uncertain terms.

   Claude drafts the translations; the owner reviews them.

When changing or removing a string:

- **English change of meaning:** update all 6 translations in the same commit, because no test notices a stale one. A typo fix may leave them as they are.
- **New role or grammatical slot:** for example, a title becomes a button, or a link text moves into another sentence. It gets a new key, and the old key is deleted.
- **Removing a key:** remove it from all 7 files, after checking its dynamic uses (§10).

## 2. Keys

- **First segment:** the page or the component.
  - Pages: `index`, `dashboard`, `report`, `view`, `terms`, `privacy`.
  - Components: the component name in camelCase, usually without a Button/Field/Select suffix (`copyLink`, `deleteItem`, `expiry`, `textOpen`). There are exceptions: `passwordField`, and `privacyCheck` for MetadataPrivacyCheck.
  - Shared areas: `app`, `layout`, `footer`, `language`, `legalPage`, `common`, `errors` (codes), `metadata` (labels from shared code) and `statusPage` (the short host, read raw).
- **Leaves:**
  - camelCase, named for the purpose, not the wording: `view.createdShare`, not `view.shareItWithCopyLink`. That way the English can change without a rename.
  - Role words help where they fit: `title`, `description`, `label`, `placeholder`, `help`, `submit`, `seo.title`, `seo.description`.
  - Existing keys aren't renamed just for style.
- **Closed sets:** one leaf per value, named exactly like the value, so code can build the key.
  - Examples: the kinds (`view.created.link|paste|file`), `report.reasons.<value>`, `errors.<code>`, `metadata.*`.
  - Every value has its leaf in every file.
- **`common.*`:** only strings with the same role and wording wherever they're used (Cancel, Download, the kinds).
  - The same English under several keys is fine, and often needed. "Terms of Use" is `terms.title`, `index.termsOfUse` and `report.termsOfUse`, because Greek needs the accusative in the last two.
- **One role per key:** don't reuse a heading as a button, or a label inside a sentence.
- **Placement:** new keys go next to related ones in `en-US.json`, and at the same place in every file.

## 3. The English source

- **Voice:** plain, calm and brief, in the second person ("you", "your").
  - The app is "Ephemeral" or "the service". The person who runs it is "the operator".
  - "We/us" appears only where a person answers (the report page).
  - No "please", exclamation marks, jokes, idioms, slang or emoji.
- **Capitals:** sentence case everywhere, except "Terms of Use", "Privacy Policy" and proper names.
- **Sentences:** short, one idea each, active voice, present tense, US spelling. Contractions are fine.
- **Terms:** one term per concept, from the glossary (§6).
- **Clear out of context:** when a word can be a verb or a noun ("Report", "Open", "Preview"), the key and the element must settle which (§10).
- **Periods:**
  - Full sentences end with a period: descriptions, help, alerts, errors.
  - No period on titles, headings, labels, buttons, menu items, tabs, badges, options, placeholders or page titles.
  - Questions end with "?".
- **Variable parts:** every variable part is a placeholder (§4).
  - Never type a policy value ("7 days", "4 hours", "2 GB") into a message.
  - Pass it from its constant, formatted by `Intl`.
- **Naming a control in a sentence:** keep its exact label and capitals, without quotes: "Share it with Copy link."
  - Each translation uses that label's own translation (§10).
- **Punctuation:**
  - Use the ASCII `'`.
  - Use `…`, never `...`. It marks work in progress ("Uploading… {percent}") and an option that opens another choice ("Custom…").
  - Use `·` (U+00B7) between a page and "Ephemeral" in titles ("Dashboard · Ephemeral"), and between facts on one line ("MOV · 412 MB").
  - No serial comma in hand-written lists ("links, pastes and files"). `Intl` lists keep their own style.
  - No "e.g.", "i.e." or "etc.".

## 4. Placeholders, rich text and plurals

- **Syntax:** vue-i18n's named interpolation only: `{name}`, in camelCase, with the same set in every language (tested).
  - Not allowed: linked messages (`@:`), plural forms (`|`), `$`, list placeholders (`{0}`) and HTML.
  - Those characters can't appear literally either; an email address comes in `{email}`.
  - `statusPage.*` has no placeholders, because it's read raw.
  - `errors.*` uses only `{name}`, because the server fills in the English.

| Placeholder                                     | Holds                                     | Comes from                                                                   | en-US → fr-FR                                        |
| ----------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------- |
| `{time}`                                        | a relative time, its preposition included | `<NuxtTime relative>`                                                        | "in 3 hours", "tomorrow" → "dans 3 heures", "demain" |
| `{date}`                                        | an absolute date and time                 | `<NuxtTime>`, `Intl.DateTimeFormat`                                          | "Dec 8, 2026, 3:00 PM" → "8 déc. 2026, 15:00"        |
| `{size}`, `…Bytes`                              | a size                                    | `formatBytes()`                                                              | "100 kB" → "100 ko"                                  |
| `…Ms` (errors), `…Duration`, `{duration}` (app) | a duration                                | `formatDurationMs()`, `formatDuration()`, from `expiryRange()` or a constant | "7 days" → "7 jours"                                 |
| `{percent}`                                     | a percentage                              | `Intl.NumberFormat`                                                          | "42%" → "42 %"                                       |
| `{min}`, `{max}`, `{limit}`                     | a count                                   | `formatErrorParams()`                                                        | "2,048" → "2 048"                                    |
| `{extensions}`                                  | a list                                    | `Intl.ListFormat`                                                            | ".apk, .exe" → ".apk et .exe"                        |
| `{url}`, `{email}`, `{id}`                      | a raw value                               | none                                                                         | never translated                                     |
| slots: `{terms}`, `{privacy}`, `{download}`, …  | a link or a component                     | its own key                                                                  | see rich text, below                                 |

- **Words around a placeholder:** write them to fit its value.
  - `{time}` already says "in", "dans" or "tra". So "Expires {time}" is "Scade {time}", never "Scade tra {time}".
  - Move the placeholder wherever the language needs it.
- **Rich text:** a sentence with a link, a button or a component inside is one message with named slots.
  - It's rendered by `<i18n-t keypath="…" tag="p" scope="global">` with `<template #name>`. It's never fragments glued together.
  - The slot's text is its own key, written in the form the sentence needs (case, article, lowercase, verb form), and named after the sentence.
  - Examples: `index.agree` with `index.termsOfUse`; `view.video.playWhenReady` with `view.video.downloadOriginalLink` ("descargar el original", "κατεβάσετε το πρωτότυπο").
- **One sentence per kind:** a kind's name is never put into a sentence. "This paste is password protected", "Paste created" and "Delete this paste?" are `view.protected.paste`, `view.created.paste` and `deleteItem.title.paste`, one key per kind (`link`, `paste`, `file`). Components take the kind (`kind: 'link' | 'paste' | 'file'`), never a label.
- **Two complete sentences side by side** may be two keys (`view.textPreview.truncated`, `view.textPreview.openFull`).
- **Plurals:** there is no plural syntax.
  - Counts with units come from `Intl`.
  - A number before a counted noun ("At least {min} characters") is allowed only when the value is never 0 or 1. French and Portuguese treat 0 as singular too.
  - Otherwise, reword so the number stands alone, or keep that case from reaching the message (`custom_key_required`).
  - If a real plural is ever needed, propose it in the issue for the owner to decide (for example, one key per category, chosen with `Intl.PluralRules`). Never use vue-i18n's `|`.
- **In code:**
  - Never join translated pieces (`t('a') + t('b')`, template strings), and never change their case (`toLowerCase()`, capitalizing). Greek drops accents in capitals.
  - The only exception: independent facts joined by `·`.

## 5. Register, verb forms and capitals, per language

UI roles decide the verb form:

- **Command:** a button, a menu item, a tab, a checkbox or switch label, a link that isn't a sentence, or an icon button's `aria-label`.
- **Instruction:** a sentence telling the reader what to do. That covers help text, placeholders (the date picker's empty label too), validation errors, and a link that is a whole sentence ending with a period ("Open the full file.").
- **Label:** a field label, heading, title, badge, select option or table row. It's a noun phrase.
- **Status:** progress and results ("Uploading… {percent}", "Copied", "Link created").
- **Message:** descriptions, alerts and errors, written as full sentences.

|       | Reader | Command       | Instruction      | Example (command · instruction)      |
| ----- | ------ | ------------- | ---------------- | ------------------------------------ |
| en-US | you    | imperative    | imperative       | Copy link · Choose a reason          |
| es-ES | tú     | infinitive    | tú imperative    | Copiar enlace · Elige un motivo      |
| pt-BR | você   | infinitive    | você imperative  | Copiar link · Escolha um motivo      |
| it-IT | tu     | tu imperative | tu imperative    | Copia link · Scegli un motivo        |
| fr-FR | vous   | infinitive    | vous imperative  | Copier le lien · Choisissez un motif |
| ca-ES | tu     | tu imperative | tu imperative    | Copia l’enllaç · Tria un motiu       |
| el-GR | εσείς  | verbal noun   | εσείς imperative | Αντιγραφή συνδέσμου · Επιλέξτε λόγο  |

The register holds everywhere, the legal pages included, and never mixes within a language. Nuxt UI's own labels follow its locale files, and its Catalan uses infinitives. They are not a model for ours.

**The brand never takes an article** in es, pt-BR, it, fr and ca.

- Examples: "de Ephemeral", "Ir a Ephemeral". fr and ca elide the preposition: "d’Ephemeral".
- Greek is the exception: it declines names with the article ("το", "του", "στο Ephemeral").
- Third-party brands keep their own usage ("Entrar com o Google").

Per language:

- **en-US:** the source (§3).
- **es-ES:**
  - Spain's Spanish: "vídeo", "ordenador", "móvil"; never "video", "computadora", "celular".
  - `¿…?` and `¡…!` always come in pairs, mid-sentence too ("Si es phishing, ¿qué sitio imita?").
  - Sentence case ("Términos de uso").
  - "URL" is feminine and doesn't change in the plural ("las URL").
  - The brand takes no article ("de Ephemeral", "Ir a Ephemeral").
  - Prefer "se ha eliminado" to "ha sido eliminado".
- **pt-BR:**
  - Brazil, with the 2009 spelling.
  - Brazilian words ("arquivo", "baixar", "tela", "e-mail", "site", "link"), never European ones ("ficheiro", "transferir", "ecrã").
  - "Entrar"/"Sair" for sign in and sign out.
  - Title Case only for "Termos de Uso" and "Política de Privacidade".
  - The brand never takes an article (the owner's call, as a native speaker): "Ir a Ephemeral", "os Termos de Uso de Ephemeral", "em Ephemeral".
    - Never "o Ephemeral", "do", "no", "pelo", "ao", "à" or "para o Ephemeral". That's the literal form common in poorly translated apps. A unit test checks the messages and the legal pages.
    - Google keeps its article ("Entrar com o Google", "conta do Google"), also the owner's call.
  - "URL" is feminine ("a URL curta"), plural "URLs".
- **it-IT:**
  - Short commands follow English on articles: none where English has none ("Copia link", "Copia password", "Carica file"), and one where it has one ("Scarica il video").
  - `’` in elisions ("dell’account", "un’ora", "c’è"), but "un account".
  - "URL" is masculine and invariable ("l’URL breve", "un URL").
  - Common loanwords stay: link, file, password, account, email, privacy.
  - Sentence case ("Termini di utilizzo", "Informativa sulla privacy").
  - The brand takes no article ("di Ephemeral", "Vai su Ephemeral").
- **fr-FR:**
  - France.
  - Commands take their article ("Copier le lien").
  - Sentence case ("Conditions d’utilisation"). Capitals keep their accents ("Échec", "À").
  - The brand takes no article and is elided ("d’Ephemeral", "qu’Ephemeral").
  - "URL" is feminine and invariable ("l’URL courte", "les URL").
  - French terms where they're established ("hameçonnage", "logiciel malveillant"). "Spam" and "e-mail" are accepted.
  - Upload is "envoyer/envoi"; download is "télécharger".
- **ca-ES:**
  - Central Catalan (the IEC norm), with Softcatalà's software conventions:
    - Commands in the imperative.
    - Progress as "S’està…" ("S’està pujant…").
    - Confirmations as "Vols …?" ("Vols suprimir aquest enllaç?").
  - Catalan terms: "programari", "correu brossa", "pesca electrònica", "fitxer", "baixar", "pujar".
  - `’` in every elision ("d’Ephemeral", "s’ha", "l’enllaç"), but "la URL".
  - `l·l` uses U+00B7 ("Cancel·la").
  - Sentence case.
  - The brand takes no article ("d’Ephemeral", "Ves a Ephemeral").
- **el-GR:**
  - Confirmations are a noun phrase with `;` ("Διαγραφή αυτού του συνδέσμου;").
  - Results are full sentences with a verb ("Ο σύνδεσμος δημιουργήθηκε").
  - The brand takes the neuter article, declined ("το", "του", "στο Ephemeral").
  - Title Case for "Όροι Χρήσης" and "Πολιτική Απορρήτου". A link to either is in the case its sentence needs ("τους Όρους Χρήσης").
  - Tonos goes on lowercase letters and on a capital that starts a word ("Όροι"), never on all caps. Don't write all caps.
  - Use the final ς.
  - Greek letters only within Greek words, with no Latin look-alikes (o, a, e, i, k, x, p, t, y).
  - "URL" becomes "διεύθυνση URL" (feminine).
  - Example keys are transliterated ("o-syndesmos-mou").

## 6. Glossary

The concepts:

- **Ephemeral:** the product. Never translated; articles follow §5.
- **item:** anything a user creates: a link, a paste or a file ("Your items").
- **link:** the kind of item that redirects to a target URL. "Short links" is the feature.
  - In the button "Copy link", "link" has its everyday web sense: that button copies the short URL.
- **paste:** a text item. It's "text" in every language, never "pegado", "colagem" and the like.
  - The verb "paste" stays a verb ("Paste your text here").
- **file:** an uploaded file.
- **short URL:** the address of any item on the short host (`fns.fyi/abc123`).
  - **key:** the part after the slash. Only the report form says "key".
  - **custom short URL:** a key the creator picks.
- **direct link:** the URL of the content itself on the user-content host (in the Copy menu).
- **expire, expiry, never expires:** when an item stops working, chosen by its creator.
- **password protected, unlock.**
- **original / transcoded:** a video as uploaded, and its browser-friendly copy. "Transcode" is "convert" in every language.
- **Preview / Raw:** rendered Markdown, and plain text, both on the content host.
- **operator:** the person who runs Ephemeral (the legal and report pages).
- **admin:** a user with the admin role. Never the same word as operator.
- **upload / download:** one term each per language, not shared with "send".
- **report, abuse, metadata, Privacy check, account.**
- **sign in / sign out:** never "log in".
- **quota:** the per-user limit.

| en-US               | es-ES                      | pt-BR                      | it-IT                     | fr-FR                           | ca-ES                      | el-GR                    |
| ------------------- | -------------------------- | -------------------------- | ------------------------- | ------------------------------- | -------------------------- | ------------------------ |
| item                | elemento                   | item                       | elemento                  | élément                         | element                    | στοιχείο                 |
| link (kind)         | enlace                     | link                       | link                      | lien                            | enllaç                     | σύνδεσμος                |
| short link          | enlace corto               | link curto                 | link breve                | lien court                      | enllaç curt                | σύντομος σύνδεσμος       |
| paste               | texto                      | texto                      | testo                     | texte                           | text                       | κείμενο                  |
| file                | archivo                    | arquivo                    | file                      | fichier                         | fitxer                     | αρχείο                   |
| archive             | archivo comprimido         | arquivo compactado         | archivio                  | archive                         | arxiu comprimit            | συμπιεσμένο αρχείο       |
| short URL           | URL corta                  | URL curta                  | URL breve (m.)            | URL courte                      | URL curta                  | σύντομη διεύθυνση URL    |
| key                 | clave                      | chave                      | chiave                    | clé                             | clau                       | κλειδί                   |
| direct link         | enlace directo             | link direto                | link diretto              | lien direct                     | enllaç directe             | άμεσος σύνδεσμος         |
| expire              | caducar                    | expirar                    | scadere                   | expirer                         | caducar                    | λήγω                     |
| password            | contraseña                 | senha                      | password                  | mot de passe                    | contrasenya                | κωδικός πρόσβασης        |
| unlock              | desbloquear                | desbloquear                | sbloccare                 | déverrouiller                   | desbloquejar               | ξεκλειδώνω               |
| transcode           | convertir                  | converter                  | convertire                | convertir                       | convertir                  | μετατρέπω                |
| original            | original                   | original                   | originale                 | original                        | original                   | πρωτότυπο                |
| Preview             | Vista previa               | Visualizar                 | Anteprima                 | Aperçu                          | Previsualitza              | Προεπισκόπηση            |
| Raw                 | Sin formato                | Sem formatação             | Testo semplice            | Brut                            | Sense format               | Απλό κείμενο             |
| Dashboard           | Panel                      | Painel                     | Pannello                  | Tableau de bord                 | Tauler                     | Πίνακας ελέγχου          |
| report (verb, noun) | denunciar, denuncia        | denunciar, denúncia        | segnalare, segnalazione   | signaler, signalement           | denunciar, denúncia        | αναφέρω, αναφορά         |
| abuse               | abuso                      | abuso                      | abuso                     | abus                            | abús                       | κατάχρηση                |
| operator            | operador                   | operador                   | operatore                 | opérateur                       | operador                   | πάροχος                  |
| admin               | administrador              | administrador              | amministratore            | administrateur                  | administrador              | διαχειριστής             |
| upload              | subir, subida              | enviar, envio              | caricare, caricamento     | envoyer, envoi                  | pujar, pujada              | μεταφορτώνω, μεταφόρτωση |
| download            | descargar                  | baixar                     | scaricare                 | télécharger                     | baixar                     | κατεβάζω, λήψη           |
| sign in / out       | iniciar / cerrar sesión    | entrar / sair              | accedere / uscire         | se connecter / se déconnecter   | iniciar / tancar la sessió | σύνδεση / αποσύνδεση     |
| account             | cuenta                     | conta                      | account                   | compte                          | compte                     | λογαριασμός              |
| metadata            | metadatos                  | metadados                  | metadati                  | métadonnées                     | metadades                  | μεταδεδομένα             |
| Privacy check       | Comprobación de privacidad | Verificação de privacidade | Controllo privacy         | Vérification de confidentialité | Comprovació de privadesa   | Έλεγχος απορρήτου        |
| quota               | límite                     | limite                     | limite                    | quota                           | límit                      | όριο                     |
| Terms of Use        | Términos de uso            | Termos de Uso              | Termini di utilizzo       | Conditions d’utilisation        | Condicions d’ús            | Όροι Χρήσης              |
| Privacy Policy      | Política de privacidad     | Política de Privacidade    | Informativa sulla privacy | Politique de confidentialité    | Política de privadesa      | Πολιτική Απορρήτου       |
| email               | correo electrónico         | e-mail                     | email                     | e-mail                          | correu electrònic          | email                    |
| phishing            | phishing                   | phishing                   | phishing                  | hameçonnage                     | pesca electrònica          | ηλεκτρονικό ψάρεμα       |
| malware             | malware                    | malware                    | malware                   | logiciel malveillant            | programari maliciós        | κακόβουλο λογισμικό      |
| browser             | navegador                  | navegador                  | browser                   | navigateur                      | navegador                  | πρόγραμμα περιήγησης     |

The Greek "μετατρεμμένο" ("transcoded", in `view.directLink.transcoded` and `view.download.transcoded`) is waiting for a native speaker's check.

Never translated:

- Ephemeral, Google and Markdown.
- File formats and codecs: JPEG, PNG, GIF, WebP, AVIF, PDF, MP4, WebM, MOV, MKV, AVI, 3GP, MP3, M4A, Ogg, Vorbis, Opus, WAV, FLAC, ZIP, gzip, bzip2, xz, 7z, tar, H.264, AAC.
- UTF-8 and the text extensions: TXT, MD, CSV, TSV, JSON, LOG.
- XMP, IPTC and GPS.
- http, https, Content-Length and Upload-Offset.
- URL. Greek writes "διεύθυνση URL".
- `example.com`.
- The operator's name and addresses (`legal.*`).
- Anything a user uploaded or typed.

When a new concept enters the UI, its row is added here in the same PR.

## 7. Typography

|       | Apostrophe  | Quotes (rare)          | Before `: ; ! ?` | Question mark | Other               |
| ----- | ----------- | ---------------------- | ---------------- | ------------- | ------------------- |
| en-US | `'` (ASCII) | “ ”                    | nothing          | `?`           | no serial comma     |
| es-ES | ’           | « », then “ ”          | nothing          | `¿…?`         | `¡…!`               |
| pt-BR | ’           | “ ”                    | nothing          | `?`           |                     |
| it-IT | ’           | « »                    | nothing          | `?`           |                     |
| fr-FR | ’           | « » with U+00A0 inside | U+00A0           | `?`           |                     |
| ca-ES | ’           | « »                    | nothing          | `?`           | `l·l` (U+00B7)      |
| el-GR | ’           | « »                    | nothing          | `;` (U+003B)  | never `?` or U+037E |

- **Characters:** `…`, never `...`; no straight `"`; no leading, trailing or double spaces.
- **Title separator:** `·`, as in English.
- **Numbers and units:** numbers, dates, sizes, durations, percentages and lists come only from `Intl`.
  - Its own spacing is correct and never typed by hand, like the French U+202F in "2 048" and "42 %".
  - There's no money in the app today. If a price ever appears, it comes from `Intl.NumberFormat` with `style: 'currency'`, never a typed symbol.
- **How to write special characters:**
  - In JSON, write the character itself (a literal U+00A0, as today).
  - In the legal templates, write `&nbsp;` (as today).
- **Quotes:** rare. A UI label named in a sentence takes none.
- **French:**
  - U+00A0 goes before `:`, `;`, `!` and `?`, and inside « ». Not U+202F, and not a plain space.
  - No space before `,`, `.` or `…`.

## 8. Length and layout

- **Expect growth:** translations run about 30% longer than English, Greek and French the most.
- **Buttons, tabs, badges, menu items and the header's Sign in:**
  - Keep them within 1.5× the English length, using the shortest correct term.
  - Never abbreviate to fit; rephrase instead.
- **Expiry select options** (`expiry.never`, `expiry.custom`; the durations come from `Intl`): 16 characters at most, because the select has a fixed width of 11rem.
- **SEO:** `*.seo.title` is 60 characters at most, " · Ephemeral" included. `*.seo.description` is 160 at most.
- **`statusPage.*`:** one short line each.
- **Check it:** look at a long button, tab, badge or option at 360 px wide.

## 9. Gender-neutral wording

- **Never mark the reader's gender.** When a sentence would need an adjective or participle that agrees with "you", rephrase:
  - fr: "Vous n’êtes pas autorisé à…" → "Vous ne pouvez pas…"
  - it: "essere ricontattato" → "che ti ricontattiamo"
  - pt-BR: "ser contatado" → "receber contato"

  Never use slashes, dots or symbols (autorisé·e, autorisé/e, @, x).

- **Other people:** prefer neutral words where they read naturally: "cualquiera", "qualquer pessoa", "chiunque", "toute personne", "qualsevol persona", "όποιος", "una persona física", "το φυσικό πρόσωπο".
  - A generic plural ("usuários") is tolerated where the neutral form would be heavy.
- **Role nouns** (operator, admin, provider, controller) keep their grammatical gender as roles. They don't describe a person.
- **Greek's polite plural agreement** ("Είστε υπεύθυνοι") is the convention and stays.

## 10. Finding the context

Before translating or changing a key, check these in order:

1. **Static uses:** `grep -rn "'<key>'" app server shared`.
2. **Dynamic uses**, found from the parent key:
   - Search for the parent key followed by `${`, for example `grep -rn 'view.created.${' app`. It finds the kinds, `report.reasons` and `view.seo.*`.
   - `errorKey()` builds `errors.*`, and `metadataRows()` builds `metadata.*`.
   - A closed set's values live in code (`ERROR_CODES`, `REASONS`, `OTHER`, the kinds).
3. **`<i18n-t keypath>`:** read the slots and the keys of their texts.
4. **The element**, which sets the role (§5):
   - `UButton :label`, `aria-label`, `UFormField :label`
   - `placeholder`, `help` / `description`, `UAlert :title`
   - `useSeoMeta`, `USelect` items, `UBadge`, `UTabs` items
5. **Placeholders:** the call site's params, and the catalogue in §4.
6. **Neighbors:** sibling keys, the strings shown next to it, and other messages that name it.
7. **The glossary term's existing translation** in that file.

If it's still ambiguous, pick the likeliest reading and flag it in the PR notes.

Some labels are named inside other messages. Keep these pairs in sync, and when a label changes, search the file for its old text:

- `copyLink.copy` is named in `view.createdShare`.
- `textOpen.preview` is named in `pasteForm.markdownDescription`.
- `terms.title` and `privacy.title` are named in `index.termsOfUse`, `index.privacyPolicy`, `report.termsOfUse` (the grammatical case may differ) and in the legal pages' links.

## 11. Legal pages

- **Same rules as the UI:** register, glossary, typography and gender.
- **The English version binds.**
  - A change of meaning updates all 7 versions in one commit and bumps `legal.lastUpdated`.
  - A translation-only correction touches only its own language and leaves `lastUpdated` as it is.
- **Legal terms** are each language's established ones.
  - For data protection, use the GDPR's official wording: "responsable del tratamiento", "titolare del trattamento", "responsable du traitement", "responsable del tractament", "υπεύθυνος επεξεργασίας".
  - pt-BR uses the LGPD's term ("controlador").
- **Numbers from `legal.*`** (like `maxExpiryDays`) may sit next to a unit word written in the sentence, because they're always plural. UI messages use `Intl` instead.

## 12. Missing and untranslated strings

- **A missing key** fails the parity test, so it can't merge.
  - vue-i18n's English fallback, and the server's English for an unknown code, are safety nets, not a workflow.
- **Never copy English into another file** just to pass the test. If you're unsure of a translation, write your best draft and flag it in the PR notes.
- **A value that stays as in English** (a loanword, a format name, a brand) goes into `SAME_AS_ENGLISH` in the test.
- **These stay English** (see i18n.md, Out of scope): server logs, the operator's emails, the content host, and `upload.ts`'s `Error` messages.

## 13. Checks

`test/unit/locales.test.ts` enforces:

- Keys, key order and placeholders match en-US.
- No message syntax, and `statusPage.*` stays raw.
- The typography rules of §7: `…`, quotes, spaces, apostrophes, the French U+00A0, the Spanish `¿`/`¡`, the Greek `;` and Greek letters, the Catalan `l·l`.
- pt-BR puts no article before Ephemeral, in the messages and the legal pages.
- `customKey.placeholder` is a valid user key.
- Values equal to English are listed in `SAME_AS_ENGLISH`.

Everything else is for the review (§14).

## 14. Review checklist

- [ ] The key is in all 7 files, at the same place, with the same placeholders, and the tests pass.
- [ ] The English follows §3, with no typed numbers, units or dates.
- [ ] Each translation uses the register and verb form for its role (§5), the glossary terms (§6), and the brand rule (§5: no article, except in Greek).
- [ ] Typography (§7), length (§8), and no gendered reader (§9).
- [ ] Labels named elsewhere still match (§10).
- [ ] Legal pages: a change of meaning updates all 7 and bumps `lastUpdated`; a correction touches only its own language.
- [ ] The PR body has the Translations table and notes.

## 15. Adding a language

Before writing its file:

1. Add a row in §5 and in §7, a column in §6, and the language's notes in §5.
2. Then follow i18n.md's steps: `LOCALES`, the flag, the Nuxt UI locale, the legal templates.
