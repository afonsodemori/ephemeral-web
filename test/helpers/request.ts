import http from 'node:http';
import { url } from '@nuxt/test-utils/e2e';

export interface RequestOptions {
  host: string;
  method?: string;
  headers?: http.OutgoingHttpHeaders;
  body?: string | Buffer;
}

export interface Response {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
  /** The body as received, for binary responses (files). */
  raw: Buffer;
}

/**
 * Sends a request to the test server with an explicit `Host` header.
 * Uses node:http because undici's fetch doesn't reliably let you set `Host`.
 * Never follows redirects.
 */
export function request(path: string, options: RequestOptions): Promise<Response> {
  const server = new URL(url('/'));

  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: server.hostname,
        port: server.port,
        path,
        method: options.method ?? 'GET',
        headers: { ...options.headers, host: options.host },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('error', reject);
        res.on('end', () => {
          const raw = Buffer.concat(chunks);
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body: raw.toString('utf8'), raw });
        });
      },
    );
    req.on('error', reject);
    req.end(options.body);
  });
}
