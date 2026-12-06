// The user-content host's rendered Markdown page (docs/specs/files.md, User-content host).
// Pure, with no Nitro imports, so unit tests can import it. Request handling: ./content.ts.
//
// Safety comes from markdown-it itself, not a sanitizer: raw HTML is off (escaped, never passed
// through) and its default validateLink refuses javascript:, vbscript:, file: and non-image data:
// URLs. The page's CSP (MARKDOWN_CONTENT_SECURITY_POLICY) allows no scripts as a second layer.

import MarkdownIt from 'markdown-it';

const markdown = new MarkdownIt({ html: false, linkify: true, typographer: false, breaks: false });
const { escapeHtml } = markdown.utils;

/** Links open in a new tab, pass no referrer and carry no endorsement. */
const LINK_TARGET = 'target="_blank" rel="noopener noreferrer nofollow ugc"';

markdown.renderer.rules.link_open = (tokens, idx, options, _env, self) => {
  const token = tokens[idx]!;
  token.attrSet('target', '_blank');
  token.attrSet('rel', 'noopener noreferrer nofollow ugc');
  return self.renderToken(tokens, idx, options);
};

// Images are never loaded: a remote image would tell its author who viewed the file, and when.
// `![alt](url)` becomes a plain link labeled with the alt text.
markdown.renderer.rules.image = (tokens, idx, options, env, self) => {
  const token = tokens[idx]!;
  const src = String(token.attrGet('src') ?? '');
  const label = self.renderInlineAsText(token.children ?? [], options, env) || 'image';
  return `<a href="${escapeHtml(src)}" ${LINK_TARGET}>${escapeHtml(label)}</a>`;
};

/**
 * CSS system colors only, so the page follows the device's light or dark mode with no hex values
 * (CLAUDE.md allows hex only in the icons and the status page).
 */
const STYLE = `
:root { color-scheme: light dark; }
body { margin: 0; background: Canvas; color: CanvasText; font: 16px/1.6 system-ui, sans-serif; }
main { box-sizing: border-box; max-width: 72ch; margin: 0 auto; padding: 2rem 1rem; overflow-wrap: break-word; }
a { color: LinkText; }
h1, h2 { padding-bottom: 0.3em; border-bottom: 1px solid GrayText; }
code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.9em; }
code { padding: 0.1em 0.3em; border: 1px solid GrayText; border-radius: 4px; }
pre { overflow-x: auto; padding: 1rem; border: 1px solid GrayText; border-radius: 6px; }
pre code { padding: 0; border: 0; font-size: inherit; }
table { display: block; max-width: 100%; overflow-x: auto; border-collapse: collapse; }
th, td { padding: 0.4em 0.8em; border: 1px solid GrayText; }
blockquote { margin: 1em 0; padding-left: 1em; border-left: 4px solid GrayText; }
hr { border: 0; border-top: 1px solid GrayText; }
`.trim();

/**
 * A self-contained HTML page for a Markdown file: the escaped file name as its title,
 * one inline `<style>`, and the rendered source. Nothing on it loads anything.
 */
export function renderMarkdownPage(opts: { source: string; title: string }): string {
  // A UTF-8 BOM would stop the first line from being read as a heading.
  const body = markdown.render(opts.source.replace(/^\uFEFF/, ''));

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(opts.title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
${body}</main>
</body>
</html>
`;
}
