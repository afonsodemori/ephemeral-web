import { describe, expect, it } from 'vitest';
import { renderMarkdownPage } from '../../server/utils/markdown-page';
import { MARKDOWN_RENDER_MAX_BYTES, rendersAsMarkdown } from '../../shared/utils/files';

const render = (source: string, title = 'notes.md') => renderMarkdownPage({ source, title });
const LINK_ATTRS = 'target="_blank" rel="noopener noreferrer nofollow ugc"';

describe('renderMarkdownPage', () => {
  it('is a self-contained page with one inline style', () => {
    const html = render('hello');

    expect(html).toMatch(/^<!doctype html>/);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(html).toContain('<title>notes.md</title>');
    expect(html.match(/<style>/g)).toHaveLength(1);
    expect(html).toContain('color-scheme: light dark');
    expect(html).not.toMatch(/<(script|link|img|iframe)\b/);
  });

  it('renders headings, lists, tables, fenced code and strikethrough', () => {
    const html = render(
      [
        '# Title',
        '## Section',
        '- one',
        '- two',
        '',
        '1. first',
        '',
        '| a | b |',
        '| - | -: |',
        '| 1 | 2 |',
        '',
        '```ts',
        'const x = 1 < 2;',
        '```',
        '',
        '~~gone~~',
      ].join('\n'),
    );

    expect(html).toContain('<h1>Title</h1>');
    expect(html).toContain('<h2>Section</h2>');
    expect(html).toContain('<ul>\n<li>one</li>\n<li>two</li>\n</ul>');
    expect(html).toContain('<ol>\n<li>first</li>\n</ol>');
    expect(html).toContain('<table>');
    expect(html).toContain('<th>a</th>');
    expect(html).toContain('<td style="text-align:right">2</td>');
    expect(html).toContain('<pre><code class="language-ts">const x = 1 &lt; 2;\n</code></pre>');
    expect(html).toContain('<s>gone</s>');
  });

  it('reads the first line as a heading after a BOM', () => {
    expect(render('﻿# Title')).toContain('<h1>Title</h1>');
  });

  it('escapes raw HTML in the source', () => {
    const html = render('<script>alert(1)</script>\n\nText <img src=x onerror=alert(1)> here');

    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
  });

  it.each(['javascript:alert(1)', 'vbscript:msgbox(1)', 'file:///etc/passwd', 'data:text/html,<b>x</b>'])(
    'refuses a %s link',
    (target) => {
      const html = render(`[x](${target})`);

      expect(html).not.toContain('<a ');
      expect(html).not.toContain(`href="${target}`);
    },
  );

  it('opens links in a new tab, without referrer or endorsement', () => {
    const html = render('[docs](https://example.com/docs) and https://example.org');

    expect(html).toContain(`<a href="https://example.com/docs" ${LINK_ATTRS}>docs</a>`);
    // linkify: bare URLs become links too.
    expect(html).toContain(`<a href="https://example.org" ${LINK_ATTRS}>https://example.org</a>`);
  });

  it('turns an image into a link labeled with its alt text, so nothing loads', () => {
    const html = render('![logo](https://example.com/a.png) ![](https://example.com/b.png)');

    expect(html).not.toContain('<img');
    expect(html).toContain(`<a href="https://example.com/a.png" ${LINK_ATTRS}>logo</a>`);
    expect(html).toContain(`<a href="https://example.com/b.png" ${LINK_ATTRS}>image</a>`);
  });

  it('escapes an image’s alt text and URL', () => {
    const html = render('![<b>"x"</b>](https://example.com/a.png?a=1&b="2")');

    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
    expect(html).toContain('href="https://example.com/a.png?a=1&amp;b=%222%22"');
  });

  it('escapes the title', () => {
    const html = render('hi', '</title><script>alert(1)</script>.md');

    expect(html).toContain('<title>&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;.md</title>');
    expect(html).not.toContain('<script');
  });

  it('uses no hex colors', () => {
    const html = render('# Title\n\n> quote\n\n`code`\n\n| a |\n| - |\n| 1 |\n\n---');

    expect(html).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
});

describe('rendersAsMarkdown', () => {
  it.each<[string, string, number, boolean]>([
    ['text/plain', 'notes.md', 10, true],
    ['text/plain', 'NOTES.MARKDOWN', 10, true],
    ['text/plain', 'notes.md', MARKDOWN_RENDER_MAX_BYTES, true],
    ['text/plain', 'notes.md', MARKDOWN_RENDER_MAX_BYTES + 1, false],
    ['text/plain', 'notes.txt', 10, false],
    ['text/plain', '.md', 10, false],
    ['application/pdf', 'notes.md', 10, false],
  ])('%s %s (%i bytes) → %s', (mime, name, size, expected) => {
    expect(rendersAsMarkdown(mime, name, size)).toBe(expected);
  });
});
