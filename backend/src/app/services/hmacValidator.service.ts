import crypto from 'crypto';
import { defaultCentralConfig } from '../../config/env';

export interface TimestampVerificationResult {
  valid: boolean;
  skewSeconds?: number;
  error?: string;
}

export class HmacValidatorService {
  /**
   * Validates raw buffer HMAC-SHA256 signature in constant time using crypto.timingSafeEqual.
   * Completely immune to timing side-channel attacks and formatting variations.
   */
  verifySignature(
    rawBody: Buffer | string,
    signature: string | undefined | null,
    secret: string = defaultCentralConfig.WEBHOOK_SECRET
  ): boolean {
    if (!signature || typeof signature !== 'string') {
      return false;
    }

    let cleanSig = signature.trim().toLowerCase();
    if (cleanSig.startsWith('sha256=')) {
      cleanSig = cleanSig.slice(7).trim();
    }

    // HMAC-SHA256 produces a 32-byte digest, represented as a 64-character lowercase hex string
    if (cleanSig.length !== 64 || !/^[0-9a-f]{64}$/.test(cleanSig)) {
      return false;
    }

    try {
      const rawBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8');

      const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(rawBuffer)
        .digest('hex');

      const sigBuffer = Buffer.from(cleanSig, 'hex');
      const expectedBuffer = Buffer.from(expectedSignature, 'hex');

      if (sigBuffer.length !== expectedBuffer.length) {
        return false;
      }

      return crypto.timingSafeEqual(sigBuffer, expectedBuffer);
    } catch {
      return false;
    }
  }

  /**
   * Verifies that the request timestamp does not exceed the allowed clock skew tolerance (Pillar 2).
   * Supports both second and millisecond unix timestamps.
   */
  verifyTimestamp(
    timestamp: number | string | undefined | null,
    toleranceSeconds: number = defaultCentralConfig.TIMESTAMP_SKEW_TOLERANCE_SECONDS
  ): TimestampVerificationResult {
    if (timestamp === undefined || timestamp === null || timestamp === '') {
      return {
        valid: false,
        error: 'Timestamp is required',
      };
    }

    let tsNum: number;
    if (typeof timestamp === 'string') {
      tsNum = parseInt(timestamp, 10);
    } else {
      tsNum = timestamp;
    }

    if (isNaN(tsNum) || !isFinite(tsNum) || tsNum <= 0) {
      return {
        valid: false,
        error: 'Invalid timestamp: must be a positive integer unix timestamp',
      };
    }

    // Convert millisecond timestamps to seconds
    if (tsNum > 1e11) {
      tsNum = Math.floor(tsNum / 1000);
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    const skew = Math.abs(nowSeconds - tsNum);

    if (skew > toleranceSeconds) {
      return {
        valid: false,
        skewSeconds: skew,
        error: `Timestamp skew of ${skew}s exceeds tolerance limit of ${toleranceSeconds}s`,
      };
    }

    return {
      valid: true,
      skewSeconds: skew,
    };
  }
}

export const hmacValidator = new HmacValidatorService();
