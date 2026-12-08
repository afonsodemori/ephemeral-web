<script setup lang="ts">
  import type { DropdownMenuItem, FormSubmitEvent } from '@nuxt/ui';
  import { unlockSchema, type UnlockInput } from '#shared/schemas/password';
  import type { UnlockedItem, VideoInfo, ViewItem } from '#shared/types/items';
  import {
    classForMime,
    rendersAsMarkdown,
    TEXT_PREVIEW_MAX_BYTES,
    TRANSCODED_VIDEO_LABEL,
    videoFormatLabel,
  } from '#shared/utils/files';

  // Paste view, file view, and the password prompt for protected links, pastes and files.
  // Nothing about an unlock is kept: every visit asks again. A protected file shows nothing (no name,
  // size or type) until it's unlocked, then plays from a signed content URL that works for up to 4 hours.
  // The item's owner (#100) is never asked: the server sends them the unlocked payload, and shows them
  // their links (target, Open) instead of redirecting. The owner gets Delete, anyone else Report, once the
  // content is shown: the password prompt has no Report (#110).
  // File bytes come only from the content host: this page shows images with <img>, videos and audio
  // with the browser's own <video> and <audio> players, and links to everything else. User content is
  // never framed (frame-ancestors 'none'), rendered Markdown included: Open shows it as a page on the content host.
  // A video (#77) plays its transcoded MP4 once the worker made it, the original meanwhile if every browser
  // plays it, else a placeholder; Copy and Download offer both versions.
  // Pastes and text files (#102) show their text escaped in a <pre> (a text file its first 100 KB), never
  // rendered here: Preview opens Markdown rendered on the content host, Raw its plain text, Download saves it.
  // Copy text copies a paste, or a text file whose whole text is in the preview (#110).
  // Every item's Copy link has a menu of its direct links on the content host, unless it's protected.
  // Each kind has its own sentences ("This paste is password protected"): a kind's name is never
  // spliced into another string. Sizes and dates are in the page's language.

  type CopyTarget = 'text' | 'password';

  const route = useRoute();
  const key = String(route.params.key);
  const config = useRuntimeConfig().public;

  const { data, error, refresh } = await useFetch<ViewItem>(`/api/items/${encodeURIComponent(key)}`);
  const { t, locale } = useI18n();

  /** The item's kind, for its sentences. A paste's while there's no item (404, 410). */
  const kind = computed(() => data.value?.kind ?? 'paste');

  // A generic preview: never the item's text, target, file name or key.
  useSeoMeta({
    title: () => t(`view.seo.title.${kind.value}`),
    ogTitle: () => t(`view.seo.title.${kind.value}`),
    ogDescription: () => t(`view.seo.description.${kind.value}`),
    robots: 'noindex, nofollow',
  });

  const fetchStatus = computed(() => error.value?.statusCode);
  /** Set when the item expires while the page is open, or is found gone by an unlock. */
  const goneLocally = ref(false);
  const status = computed(() => (goneLocally.value ? 410 : fetchStatus.value));

  /** Whether the signed-in user created the item: Delete instead of Report, and no password prompt. */
  const owned = computed(() => data.value?.owned ?? false);

  // Send the real status with the SSR response, not a 200 with an error message.
  if (import.meta.server && fetchStatus.value) {
    setResponseStatus(useRequestEvent()!, fetchStatus.value);
  }
  // The owner's page can hold a protected item's content: never cache it anywhere.
  // Nuxt's own composable: h3's setResponseHeader() is a server auto-import, undefined in app code.
  if (import.meta.server && owned.value) {
    useResponseHeader('Cache-Control').value = 'private, no-store';
  }

  const gone = computed(() => {
    if (status.value === 404) return { title: t('view.gone.notFound'), description: t('view.gone.description') };
    if (status.value === 410) return { title: t('view.gone.expired'), description: t('view.gone.description') };
    return { title: t('view.gone.error'), description: t('view.gone.errorDescription') };
  });

  // Unlock: the server checks the password and returns the content, the target or the file's signed URL.
  const { errorMessage, translateError } = useErrorMessage();
  const unlockFormSchema = translatedSchema(unlockSchema, translateError);
  const unlockForm = ref<{ password: string }>({ password: '' });
  const unlocking = ref(false);
  const unlockError = ref<string | null>(null);
  /** What a visitor unlocked with the password. */
  const unlockedByPassword = ref<UnlockedItem | null>(null);
  /** The protected item's payload: sent by the server to the owner (fresh on every refresh), or unlocked. */
  const unlocked = computed<UnlockedItem | null>(() =>
    data.value?.protected ? (data.value.unlocked ?? unlockedByPassword.value) : null,
  );

  async function onUnlock(event: FormSubmitEvent<UnlockInput>) {
    unlocking.value = true;
    unlockError.value = null;

    try {
      const result = await $fetch<UnlockedItem>(`/api/items/${encodeURIComponent(key)}/unlock`, {
        method: 'POST',
        body: event.data,
      });
      unlockedByPassword.value = result;
      // Replace, so Back doesn't land on the prompt again.
      if (result.kind === 'link') window.location.replace(result.targetUrl);
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      // A wrong password (403) and too many attempts (429) come with their codes, translated.
      if (status === 404 || status === 410) goneLocally.value = true;
      else unlockError.value = errorMessage(e, { 403: translateError({ code: 'wrong_password' }) });
    } finally {
      unlocking.value = false;
    }
  }

  /** An owned link's target (#100): its owner sees it here, never redirected. Null for anything else. */
  const linkTarget = computed(() => {
    if (!owned.value) return null;
    if (data.value?.kind === 'link' && !data.value.protected) return data.value.targetUrl;
    return unlocked.value?.kind === 'link' ? unlocked.value.targetUrl : null;
  });

  /** The paste (text, Markdown flag, content URL), once it's readable: unprotected, or unlocked (a signed URL). */
  const paste = computed(() => {
    if (unlocked.value?.kind === 'paste') return unlocked.value;
    if (data.value?.kind === 'paste' && !data.value.protected) return data.value;
    return null;
  });
  /** The file's metadata and content URL, once readable: unprotected, or unlocked (a signed URL). */
  const file = computed(() => {
    if (unlocked.value?.kind === 'file') return { ...unlocked.value, expiresAt: data.value?.expiresAt ?? null };
    if (data.value?.kind === 'file' && !data.value.protected) return data.value;
    return null;
  });
  /** A signed URL is a bearer token: a protected paste or file offers no direct link to copy. */
  const canCopyDirect = computed(() => !!data.value && !data.value.protected);
  const fileClass = computed(() => (file.value ? classForMime(file.value.mimeType) : undefined));
  /** Archives are download only: the card names their format (a message key), and Download is the main button. */
  const ARCHIVE_LABELS: Record<string, string> = {
    'application/zip': 'view.archive.zip',
    'application/gzip': 'view.archive.gzip',
    'application/x-bzip2': 'view.archive.bzip2',
    'application/x-xz': 'view.archive.xz',
    'application/x-7z-compressed': 'view.archive.sevenZip',
    'application/x-tar': 'view.archive.tar',
  };
  const archiveLabel = computed(() =>
    fileClass.value === 'archive' ? t(ARCHIVE_LABELS[file.value!.mimeType] ?? 'view.archive.other') : null,
  );
  /** PDFs open in the browser from the content host, in a new tab. Text has Preview and Raw instead. */
  const canOpen = computed(() => fileClass.value === 'pdf');
  /** A Markdown file the content host renders: Preview opens it rendered, Raw its source (`?raw`). */
  const isRenderedMarkdown = computed(
    () => !!file.value && rendersAsMarkdown(file.value.mimeType, file.value.name, file.value.size),
  );

  /** A paste's or a text file's text on the content host, and whether it renders as Markdown there. */
  const textSource = computed(() => {
    if (paste.value) return { url: paste.value.contentUrl, markdown: paste.value.markdown };
    if (file.value && fileClass.value === 'text')
      return { url: file.value.contentUrl, markdown: isRenderedMarkdown.value };
    return null;
  });
  /** Preview: the rendered Markdown page. Null for plain text. */
  const previewUrl = computed(() => (textSource.value?.markdown ? textSource.value.url : null));
  /** Raw: the plain text. The content URL itself is plain text unless it renders as Markdown. */
  const rawUrl = computed(() => {
    const source = textSource.value;
    if (!source) return null;
    return source.markdown ? contentUrlWith(source.url, 'raw') : source.url;
  });
  /** The start of a text file, shown escaped like a paste. */
  const textPreview = computed(() => (fileClass.value === 'text' ? (file.value?.textPreview ?? null) : null));
  /**
   * What Copy text copies: a paste's text, or a text file's when the preview holds all of it (#110).
   * A truncated preview isn't copied: half a file would pass for the whole, and Raw opens all of it.
   */
  const copyableText = computed(() => {
    if (paste.value) return paste.value.content;
    if (textPreview.value && !textPreview.value.truncated) return textPreview.value.text;
    return null;
  });

  /** A video's versions (#77), once the file is readable. */
  const video = computed<VideoInfo | null>(() => (fileClass.value === 'video' ? (file.value?.video ?? null) : null));
  /** Whether a transcoded version is being made: not for an MP4 every browser already plays. */
  const transcodePending = computed(
    () => !!video.value?.transcodes && (video.value.status === 'queued' || video.value.status === 'running'),
  );

  // Only the browser knows whether it plays a codec (HEVC plays in Safari, and in Chrome with a hardware
  // decoder): once mounted, the page asks it. The server-rendered page shows the placeholder meanwhile.
  const mounted = ref(false);
  onMounted(() => (mounted.value = true));
  /** Set when the original failed to play although the browser said it would: back to the placeholder. */
  const originalFailed = ref(false);
  const browserPlaysOriginal = computed(() => {
    const codecs = video.value?.originalCodecs;
    if (!mounted.value || !codecs || !file.value || originalFailed.value) return false;
    return document.createElement('video').canPlayType(`${file.value.mimeType}; codecs="${codecs}"`) === 'probably';
  });

  /**
   * What the player plays: the transcoded MP4 once it's ready, else the original if every browser plays it
   * (or no copy is made), or if this browser says it does; else nothing, and the placeholder shows.
   */
  const preferredSrc = computed(() => {
    if (!file.value) return null;
    const v = video.value;
    if (!v) return file.value.contentUrl;
    if (v.transcoded) return v.transcoded.contentUrl;
    if (v.originalPlayable || !v.transcodes || browserPlaysOriginal.value) return file.value.contentUrl;
    return null;
  });
  const player = useTemplateRef<HTMLVideoElement>('player');
  const playerSrc = ref(preferredSrc.value);
  watch(preferredSrc, (next) => {
    // Never switch a video someone started watching: only the menus change.
    if (player.value && playerSrc.value && (!player.value.paused || player.value.currentTime > 0)) return;
    playerSrc.value = next;
  });

  /** The original didn't play after all: show the placeholder (or the transcoded version, if ready). */
  function onPlayerError() {
    if (!file.value || playerSrc.value !== file.value.contentUrl || video.value?.originalPlayable) return;
    originalFailed.value = true;
    playerSrc.value = preferredSrc.value;
  }

  // While a video is being transcoded, look again every 10 s, only while the tab is visible: an unprotected
  // one, or the owner's (the server re-signs its URL). A visitor's protected one would need the password
  // again: its placeholder says to unlock later.
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  onMounted(() => {
    pollTimer = setInterval(() => {
      const readable = data.value?.kind === 'file' && (!data.value.protected || owned.value);
      if (readable && !goneLocally.value && transcodePending.value && document.visibilityState === 'visible') {
        refresh();
      }
    }, 10_000);
  });
  onBeforeUnmount(() => clearInterval(pollTimer));

  // Live expiry (#100): when the item expires while the page is open, show the 410 copy, as a reload
  // would, instead of a countdown that keeps going ("Expires 2 minutes ago"). Timers in a background tab
  // can fire late, so the page checks again when it becomes visible. The server enforces expiry anyway.
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;
  function checkExpiry() {
    clearTimeout(expiryTimer);
    const ms = msUntilExpiry(data.value?.expiresAt ?? null);
    if (ms === null) return;
    if (ms === 0) goneLocally.value = true;
    else expiryTimer = setTimeout(checkExpiry, ms);
  }
  function onVisibilityChange() {
    if (document.visibilityState === 'visible') checkExpiry();
  }
  onMounted(() => {
    checkExpiry();
    document.addEventListener('visibilitychange', onVisibilityChange);
  });
  onBeforeUnmount(() => {
    clearTimeout(expiryTimer);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  });

  /** A size in the page's language ("1,5 Mo"). */
  const size = (bytes: number) => formatBytes(bytes, locale.value);

  /** Each version's format and size, shown in the Copy and Download menus ("MOV · 412 MB"). */
  const originalDescription = computed(() => {
    if (!file.value) return '';
    const format = videoFormatLabel(file.value.mimeType) ?? t('view.video.format');
    return `${format} · ${size(file.value.size)}`;
  });
  const transcodedDescription = computed(() => {
    const v = video.value;
    if (v?.transcoded) return `${TRANSCODED_VIDEO_LABEL} · ${size(v.transcoded.size)}`;
    return v?.status === 'failed' ? t('view.video.transcodingFailed') : t('common.transcoding');
  });
  /** A video without a picture, or an MP4 every browser already plays, gets no copy: only its original is offered. */
  const offersTranscoded = computed(() => !!video.value?.transcodes);

  /** What the Copy link menu copies: the item's direct links on the content host, none when it's protected. */
  const directLinks = computed(() => {
    if (!canCopyDirect.value) return [];
    if (paste.value) {
      const raw = { label: t('view.directLink.raw'), url: rawUrl.value };
      return previewUrl.value ? [{ label: t('view.directLink.preview'), url: previewUrl.value }, raw] : [raw];
    }
    if (!file.value) return [];
    if (video.value) {
      return [
        {
          // "Original" only next to a transcoded version: alone, it's simply the video.
          label: offersTranscoded.value ? t('view.directLink.original') : t('view.directLink.plain'),
          description: originalDescription.value,
          url: file.value.contentUrl,
        },
        ...(offersTranscoded.value
          ? [
              {
                label: t('view.directLink.transcoded'),
                description: transcodedDescription.value,
                url: video.value.transcoded?.contentUrl ?? null,
              },
            ]
          : []),
      ];
    }
    if (previewUrl.value) {
      return [
        { label: t('view.directLink.preview'), url: previewUrl.value },
        { label: t('view.directLink.raw'), url: rawUrl.value },
      ];
    }
    return [{ label: t('view.directLink.plain'), url: file.value.contentUrl }];
  });

  // External links: the download attribute is ignored cross-origin, ?download sets attachment.
  // Only for a video with a transcoded version: the button itself downloads the original.
  const downloadItems = computed<DropdownMenuItem[]>(() => {
    if (!file.value) return [];
    const transcoded = video.value?.transcoded;
    return [
      {
        label: t('view.download.original'),
        description: originalDescription.value,
        icon: 'i-lucide-download',
        to: contentUrlWith(file.value.contentUrl, 'download'),
        external: true,
        rel: 'noopener noreferrer',
      },
      {
        label: t('view.download.transcoded'),
        description: transcodedDescription.value,
        icon: 'i-lucide-download',
        to: transcoded ? contentUrlWith(transcoded.contentUrl, 'download') : undefined,
        external: true,
        rel: 'noopener noreferrer',
        disabled: !transcoded,
      },
    ];
  });

  const shortUrl = shortUrlFor(config, key);

  // Just created from the dashboard (#100): say so, and show the password once. Handed over in memory
  // (useCreatedItem()) and cleared at once, so a reload, Back or Forward never shows it again.
  const createdItem = useCreatedItem();
  const justCreated = ref(createdItem.value?.key === key ? createdItem.value : null);
  createdItem.value = null;
  const copied = ref<CopyTarget | null>(null);

  async function copy(target: CopyTarget) {
    const value = target === 'text' ? copyableText.value : (justCreated.value?.password ?? null);
    if (value === null) return;
    await navigator.clipboard.writeText(value);
    copied.value = target;
    setTimeout(() => {
      if (copied.value === target) copied.value = null;
    }, 2000);
  }
</script>

<template>
  <UContainer class="py-12">
    <div v-if="data && !goneLocally" class="space-y-4">
      <UAlert
        v-if="justCreated"
        color="success"
        variant="subtle"
        icon="i-lucide-circle-check"
        :title="t(`view.created.${kind}`)"
        close
        @update:open="justCreated = null"
      >
        <template #description>
          <template v-if="justCreated.password">
            <span class="flex flex-wrap items-center gap-2">
              {{ t('common.password') }}
              <span class="font-mono">{{ justCreated.password }}</span>
              <UButton
                :icon="copied === 'password' ? 'i-lucide-check' : 'i-lucide-copy'"
                :aria-label="copied === 'password' ? t('common.copied') : t('common.copyPassword')"
                color="neutral"
                variant="ghost"
                size="xs"
                @click="copy('password')"
              />
            </span>
            <span class="block">{{ t('view.createdPassword') }}</span>
          </template>
          <template v-else>{{ t('view.createdShare') }}</template>
        </template>
      </UAlert>

      <!-- The owner's link (#100): its target as text, and Open, instead of a redirect. -->
      <div v-if="linkTarget !== null" class="flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0 space-y-1">
          <h1 class="font-semibold break-all">{{ linkTarget }}</h1>
          <p class="text-sm text-muted"><ItemExpiry :expires-at="data.expiresAt" /></p>
        </div>
        <div class="flex flex-wrap gap-2">
          <UButton
            :to="linkTarget"
            external
            target="_blank"
            rel="noopener noreferrer"
            icon="i-lucide-external-link"
            :label="t('common.open')"
            color="neutral"
            variant="outline"
            size="sm"
          />
          <CopyLinkButton :short-url="shortUrl" :direct-links="[]" />
          <ViewItemAction :item-key="key" :kind="kind" :owned="owned" />
        </div>
      </div>

      <i18n-t v-else-if="unlocked?.kind === 'link'" keypath="view.redirecting" tag="p" scope="global" class="text-sm">
        <template #url>
          <a :href="unlocked.targetUrl" class="break-all text-primary underline">{{ unlocked.targetUrl }}</a>
        </template>
      </i18n-t>

      <template v-else-if="file">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="min-w-0 space-y-1">
            <h1 class="font-semibold break-all">{{ file.name }}</h1>
            <p class="text-sm text-muted">
              {{ size(file.size) }} ·
              <ItemExpiry :expires-at="file.expiresAt" />
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            <UButton
              v-if="canOpen"
              :to="file.contentUrl"
              external
              target="_blank"
              rel="noopener noreferrer"
              icon="i-lucide-external-link"
              :label="t('common.open')"
              color="neutral"
              variant="outline"
              size="sm"
            />
            <TextOpenButtons v-if="rawUrl" :preview-url="previewUrl" :raw-url="rawUrl" />
            <UButton
              v-if="copyableText !== null"
              :icon="copied === 'text' ? 'i-lucide-check' : 'i-lucide-copy'"
              :label="copied === 'text' ? t('common.copied') : t('view.copyText')"
              color="neutral"
              variant="outline"
              size="sm"
              @click="copy('text')"
            />
            <CopyLinkButton :short-url="shortUrl" :direct-links="directLinks" />
            <!-- A video (#77): the button downloads the original; the menu offers the transcoded version too. -->
            <UFieldGroup v-if="offersTranscoded" size="sm">
              <UButton
                :to="contentUrlWith(file.contentUrl, 'download')"
                external
                rel="noopener noreferrer"
                icon="i-lucide-download"
                :label="t('common.download')"
                color="neutral"
                variant="outline"
              />
              <UDropdownMenu :items="downloadItems" :content="{ align: 'end' }">
                <UButton
                  icon="i-lucide-chevron-down"
                  :aria-label="t('view.moreDownloadOptions')"
                  color="neutral"
                  variant="outline"
                />
              </UDropdownMenu>
            </UFieldGroup>
            <!-- An external link: the download attribute is ignored cross-origin, ?download sets attachment. -->
            <UButton
              v-else
              :to="contentUrlWith(file.contentUrl, 'download')"
              external
              rel="noopener noreferrer"
              icon="i-lucide-download"
              :label="t('common.download')"
              :color="archiveLabel ? 'primary' : 'neutral'"
              :variant="archiveLabel ? 'solid' : 'outline'"
              size="sm"
            />
            <ViewItemAction :item-key="key" :kind="kind" :owned="owned" />
          </div>
        </div>

        <div v-if="fileClass === 'image'" class="flex justify-center">
          <img :src="file.contentUrl" :alt="file.name" class="max-h-screen max-w-full rounded-md object-contain" />
        </div>

        <!-- The browser's own player, from the content host: it seeks with Range requests. No autoplay. -->
        <div v-else-if="fileClass === 'video'">
          <video
            v-if="playerSrc"
            ref="player"
            :src="playerSrc"
            :poster="video?.posterUrl ?? undefined"
            controls
            preload="metadata"
            playsinline
            class="max-h-screen w-full rounded-md bg-elevated"
            @error="onPlayerError"
          >
            <a :href="contentUrlWith(file.contentUrl, 'download')" rel="noopener noreferrer">
              {{ t('view.video.downloadFallback') }}
            </a>
          </video>
          <!-- The original doesn't play in this browser: wait for the transcoded version. -->
          <div
            v-else
            role="status"
            class="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-md bg-elevated"
          >
            <img
              v-if="video?.posterUrl"
              :src="video.posterUrl"
              alt=""
              class="absolute inset-0 size-full object-contain opacity-30"
            />
            <div class="relative max-w-md space-y-2 p-6 text-center">
              <template v-if="video?.status === 'failed'">
                <UIcon name="i-lucide-circle-alert" class="size-8 text-muted" />
                <p class="font-medium">{{ t('view.video.failed') }}</p>
                <p class="text-sm text-muted">
                  <a
                    :href="contentUrlWith(file.contentUrl, 'download')"
                    rel="noopener noreferrer"
                    class="text-primary underline"
                  >
                    {{ t('view.video.downloadOriginal') }}
                  </a>
                </p>
              </template>
              <template v-else>
                <UIcon name="i-lucide-loader-circle" class="size-8 animate-spin text-muted" />
                <p class="font-medium">{{ t('view.video.transcoding') }}</p>
                <i18n-t keypath="view.video.playWhenReady" tag="p" scope="global" class="text-sm text-muted">
                  <template #download>
                    <a
                      :href="contentUrlWith(file.contentUrl, 'download')"
                      rel="noopener noreferrer"
                      class="text-primary underline"
                    >
                      {{ t('view.video.downloadOriginalLink') }}
                    </a>
                  </template>
                </i18n-t>
                <p v-if="unlockedByPassword" class="text-sm text-muted">{{ t('view.video.unlockLater') }}</p>
              </template>
            </div>
          </div>
        </div>

        <!-- The browser's own player, like video: Range from the content host, no autoplay. Tags stay as uploaded. -->
        <audio v-else-if="fileClass === 'audio'" :src="file.contentUrl" controls preload="metadata" class="w-full">
          <a :href="contentUrlWith(file.contentUrl, 'download')" rel="noopener noreferrer">
            {{ t('view.audio.downloadFallback') }}
          </a>
        </audio>

        <!-- A text file (#102): its first 100 KB, escaped like a paste. Never v-html, never rendered here. -->
        <template v-else-if="textPreview">
          <p v-if="textPreview.truncated" class="text-sm text-muted">
            {{ t('view.textPreview.truncated', { size: size(TEXT_PREVIEW_MAX_BYTES) }) }}
            <a :href="rawUrl ?? undefined" target="_blank" rel="noopener noreferrer" class="text-primary underline">
              {{ t('view.textPreview.openFull') }}
            </a>
          </p>
          <UCard :ui="{ body: 'p-0 sm:p-0' }">
            <pre class="overflow-x-auto p-4 font-mono text-sm whitespace-pre-wrap">{{ textPreview.text }}</pre>
          </UCard>
        </template>

        <!-- No preview: PDFs are opened from the content host (Open), never framed. Archives are only downloaded. -->
        <UCard v-else class="mx-auto max-w-md">
          <div class="flex items-center gap-3">
            <UIcon :name="fileIcon(fileClass)" class="size-8 shrink-0 text-muted" />
            <div class="min-w-0">
              <p class="truncate font-medium">{{ file.name }}</p>
              <p class="text-sm text-muted">
                {{ size(file.size) }}
                <template v-if="archiveLabel">· {{ archiveLabel }}</template>
              </p>
            </div>
          </div>
        </UCard>
      </template>

      <template v-else-if="paste">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <p class="text-sm text-muted"><ItemExpiry :expires-at="data.expiresAt" /></p>
          <div class="flex flex-wrap gap-2">
            <TextOpenButtons v-if="rawUrl" :preview-url="previewUrl" :raw-url="rawUrl" />
            <UButton
              :icon="copied === 'text' ? 'i-lucide-check' : 'i-lucide-copy'"
              :label="copied === 'text' ? t('common.copied') : t('view.copyText')"
              color="neutral"
              variant="outline"
              size="sm"
              @click="copy('text')"
            />
            <CopyLinkButton :short-url="shortUrl" :direct-links="directLinks" />
            <!-- Saved as <key>.txt, or <key>.md when it's Markdown. -->
            <UButton
              :to="contentUrlWith(paste.contentUrl, 'download')"
              external
              rel="noopener noreferrer"
              icon="i-lucide-download"
              :label="t('common.download')"
              color="neutral"
              variant="outline"
              size="sm"
            />
            <ViewItemAction :item-key="key" :kind="kind" :owned="owned" />
          </div>
        </div>

        <UCard :ui="{ body: 'p-0 sm:p-0' }">
          <!-- Escaped text only. Never v-html: see CLAUDE.md (Security). -->
          <pre class="overflow-x-auto p-4 font-mono text-sm whitespace-pre-wrap">{{ paste.content }}</pre>
        </UCard>
      </template>

      <!-- Only the unlock form: no Report for content the visitor hasn't seen (#110). -->
      <div v-else class="mx-auto max-w-md">
        <UCard>
          <template #header>
            <div class="flex items-center gap-2">
              <UIcon name="i-lucide-lock" class="size-5 text-muted" />
              <h1 class="font-semibold">{{ t(`view.protected.${kind}`) }}</h1>
            </div>
          </template>
          <UForm :schema="unlockFormSchema" :state="unlockForm" class="space-y-3" @submit="onUnlock">
            <UFormField name="password" :label="t('common.password')">
              <UInput v-model="unlockForm.password" type="password" autocomplete="off" autofocus class="w-full" />
            </UFormField>
            <UAlert
              v-if="unlockError"
              color="error"
              variant="subtle"
              icon="i-lucide-circle-alert"
              :title="unlockError"
            />
            <UButton type="submit" :loading="unlocking" :label="t('view.unlock')" />
          </UForm>
        </UCard>
      </div>
    </div>

    <UPageHero
      v-else
      :title="gone.title"
      :description="gone.description"
      :links="[{ label: t('view.gone.home'), to: '/', color: 'neutral', variant: 'outline' }]"
    />
  </UContainer>
</template>
