import { describe, expect, it } from 'vitest';
import { resolveHostRole } from '../../server/utils/host-role';

const dev = {
  appUrl: 'http://ephemeral.localhost:3000',
  shortUrl: 'http://fns.localhost:3000',
  contentUrl: 'http://usercontent.localhost:3000',
};

const prod = {
  appUrl: 'https://ephemeral.afonso.dev',
  shortUrl: 'https://fns.fyi',
  contentUrl: 'https://ephemeralusercontent.demori.xyz',
};

describe('resolveHostRole', () => {
  it.each([
    ['ephemeral.localhost:3000', 'app'],
    ['fns.localhost:3000', 'short'],
    ['usercontent.localhost:3000', 'content'],
  ] as const)('matches %s with a port as %s', (host, role) => {
    expect(resolveHostRole(host, dev)).toBe(role);
  });

  it.each([
    ['ephemeral.afonso.dev', 'app'],
    ['fns.fyi', 'short'],
    ['ephemeralusercontent.demori.xyz', 'content'],
  ] as const)('matches %s without a port as %s', (host, role) => {
    expect(resolveHostRole(host, prod)).toBe(role);
  });

  it('ignores case', () => {
    expect(resolveHostRole('FNS.fyi', prod)).toBe('short');
  });

  it('treats a different port as unknown', () => {
    expect(resolveHostRole('fns.localhost:4000', dev)).toBe('unknown');
    expect(resolveHostRole('fns.localhost', dev)).toBe('unknown');
    expect(resolveHostRole('fns.fyi:8080', prod)).toBe('unknown');
  });

  it('treats other hosts as unknown', () => {
    expect(resolveHostRole('example.com', prod)).toBe('unknown');
    expect(resolveHostRole('127.0.0.1:3000', dev)).toBe('unknown');
    expect(resolveHostRole(undefined, prod)).toBe('unknown');
    expect(resolveHostRole('', prod)).toBe('unknown');
  });
});
