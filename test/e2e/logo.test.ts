import { setup } from '@nuxt/test-utils/e2e';
import { beforeAll, describe, expect, it } from 'vitest';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';

describe('logo', async () => {
  await setup({ env: testEnv() });

  let header: string;
  let hero: string;

  beforeAll(async () => {
    const res = await request('/', { host: hosts.app });
    expect(res.status).toBe(200);
    header = res.body.match(/<a[^>]*data-slot="title"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? '';
    hero = res.body.match(/<div[^>]*data-slot="headline"[^>]*>([\s\S]*?<\/svg>)/)?.[1] ?? '';
  });

  const svgOf = (html: string) => html.match(/<svg[\s\S]*?<\/svg>/)?.[0] ?? '';
  const openTag = (svg: string) => svg.match(/<svg[^>]*>/)?.[0] ?? '';

  it('shows the mark with the "ephemeral" wordmark in the header', () => {
    const svg = svgOf(header);

    expect(header).toMatch(/aria-label="ephemeral"/);
    expect(header.replace(/<[^>]+>/g, '')).toContain('ephemeral');
    expect(openTag(svg)).toContain('aria-hidden="true"');
    expect(openTag(svg)).not.toContain('role="img"');
  });

  it('shows the mark alone, named "ephemeral", in the landing hero', () => {
    const svg = openTag(svgOf(hero));

    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-label="ephemeral"');
    expect(svg).not.toContain('aria-hidden');
  });

  it('cuts the hand out with evenodd, in currentColor, without masks, ids or hex colors', () => {
    for (const svg of [svgOf(header), svgOf(hero)]) {
      expect(svg).toContain('fill-rule="evenodd"');
      expect(svg).toContain('fill="currentColor"');
      expect(svg).not.toContain('<mask');
      expect(svg).not.toMatch(/\sid=/);
      expect(svg).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    }
  });
});
