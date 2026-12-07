// A server-rendered page is in the visitor's language (docs/specs/i18n.md): the `lang` cookie,
// else Accept-Language. Its HTML says so to caches, on top of any `Vary` already set.

const LANGUAGE_VARY = ['Accept-Language', 'Cookie'];

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('render:response', (response) => {
    const headers = response.headers;
    if (!headers || !String(headers['content-type'] ?? '').startsWith('text/html')) return;

    const vary = String(headers.vary ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
    if (vary.includes('*')) return;

    const present = new Set(vary.map((value) => value.toLowerCase()));
    headers.vary = [...vary, ...LANGUAGE_VARY.filter((value) => !present.has(value.toLowerCase()))].join(', ');
  });
});
