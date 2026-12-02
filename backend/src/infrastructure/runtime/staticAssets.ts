import { Context } from 'hono';
import { Bindings } from '../../config/env';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
};

function resolveNodeDistDir(): string | null {
  if (typeof process === 'undefined' || !process.versions?.node) {
    return null;
  }

  try {
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    const candidates = [
      path.resolve(__dirname, '../../../frontend/dist'),
      path.resolve(__dirname, '../../../../frontend/dist'),
      path.resolve(process.cwd(), '../frontend/dist'),
      path.resolve(process.cwd(), 'central-nms/frontend/dist'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(path.join(candidate, 'index.html'))) {
        return candidate;
      }
    }
  } catch {
    // Ignore fs resolution failures
  }
  return null;
}

function getMimeType(filePath: string): string {
  const dotIdx = filePath.lastIndexOf('.');
  if (dotIdx === -1) return 'application/octet-stream';
  const ext = filePath.slice(dotIdx).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

export async function serveFrontendIndexHtml<E extends { Bindings: Bindings }>(
  c: Context<E>,
  statusCode: 200 | 404 | 503 = 200
): Promise<Response> {
  if (c.env?.ASSETS) {
    try {
      const indexUrl = new URL('/index.html', c.req.url);
      const assetRes = await c.env.ASSETS.fetch(new Request(indexUrl.toString()));
      if (assetRes.ok) {
        const html = await assetRes.text();
        return c.html(html, statusCode);
      }
    } catch {
      // Fall through to Node or fallback HTML
    }
  }

  const distDir = resolveNodeDistDir();
  if (distDir) {
    try {
      const fs = require('fs') as typeof import('fs');
      const path = require('path') as typeof import('path');
      const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8');
      return c.html(html, statusCode);
    } catch {
      // Fall through
    }
  }

  const fallbackHtml = `<!DOCTYPE html><html lang="en" data-theme="dark"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PrintPulse Checkout</title></head><body style="background:#1A1D20;color:#E6E8EA;font-family:monospace;padding:32px;text-align:center;"><h2>Checkout UI Bundle Not Built</h2><p>Run <code>npm run build --prefix central-nms/frontend</code> to generate static checkout assets.</p></body></html>`;
  return c.html(fallbackHtml, statusCode);
}

export async function serveFrontendStaticAsset<E extends { Bindings: Bindings }>(
  c: Context<E>
): Promise<Response | null> {
  const reqPath = c.req.path;
  if (!reqPath.startsWith('/assets/') && reqPath !== '/favicon.svg') {
    return null;
  }

  if (c.env?.ASSETS) {
    try {
      const assetRes = await c.env.ASSETS.fetch(c.req.raw);
      if (assetRes.status !== 404) {
        return assetRes;
      }
    } catch {
      // Fall through to Node
    }
  }

  const distDir = resolveNodeDistDir();
  if (!distDir) return null;

  try {
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    const relative = reqPath.replace(/^\/+/, '');
    const resolved = path.resolve(distDir, relative);
    if (!resolved.startsWith(distDir + path.sep)) {
      return c.text('Forbidden', 403);
    }
    if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
      return null;
    }

    const buffer = fs.readFileSync(resolved);
    const headers: Record<string, string> = {
      'Content-Type': getMimeType(resolved),
    };
    if (reqPath.startsWith('/assets/')) {
      headers['Cache-Control'] = 'public, max-age=31536000, immutable';
    }
    return new Response(buffer, { status: 200, headers });
  } catch {
    return null;
  }
}
