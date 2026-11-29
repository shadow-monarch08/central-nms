/**
 * Cryptographic utilities using the Web Crypto API (crypto.subtle)
 * Compatible with Cloudflare Workers, Node 18+, and modern browsers.
 */

/**
 * Computes an HMAC-SHA256 hex digest for the given secret and message.
 */
export async function computeHmac(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const keyData = encoder.encode(secret);
  const msgData = encoder.encode(message);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signatureBuffer = await crypto.subtle.sign('HMAC', cryptoKey, msgData);
  return Array.from(new Uint8Array(signatureBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Verifies an HMAC-SHA256 signature against an expected signature using constant-time comparison.
 */
export async function verifyHmac(secret: string, message: string, signature: string): Promise<boolean> {
  try {
    const expected = await computeHmac(secret, message);
    if (expected.length !== signature.length) {
      return false;
    }
    // Constant-time comparison to prevent timing attacks
    let match = 0;
    for (let i = 0; i < expected.length; i++) {
      match |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
    }
    return match === 0;
  } catch (e) {
    console.error('HMAC verification error:', e);
    return false;
  }
}

/**
 * Computes a SHA-256 hex digest of a request body (string or object).
 */
export async function hashBody(body: string | unknown): Promise<string> {
  const encoder = new TextEncoder();
  const serialized = typeof body === 'string' ? body : JSON.stringify(body || {});
  const msgData = encoder.encode(serialized);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgData);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Constant-time string comparison safe across Workers and Node.js runtimes.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const bufA = encoder.encode(a);
  const bufB = encoder.encode(b);
  const maxLen = Math.max(bufA.length, bufB.length);
  let diff = bufA.length ^ bufB.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (bufA[i] ?? 0) ^ (bufB[i] ?? 0);
  }
  return diff === 0;
}
