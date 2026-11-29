import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import { hmacValidator } from '../src/app/services/hmacValidator.service';

describe('HMAC Validator Service (Pillars 1 & 2)', () => {
  const secret = 'test_webhook_secret_key_12345';
  const testPayload = JSON.stringify({
    event: 'payment.captured',
    amount: 1500,
    jobId: 'job_test_001',
    timestamp: Math.floor(Date.now() / 1000),
  });

  const validSignature = crypto
    .createHmac('sha256', secret)
    .update(Buffer.from(testPayload, 'utf8'))
    .digest('hex');

  test('accepts valid HMAC-SHA256 signature calculated over raw Buffer', () => {
    const rawBuffer = Buffer.from(testPayload, 'utf8');
    const isValid = hmacValidator.verifySignature(rawBuffer, validSignature, secret);
    assert.equal(isValid, true);
  });

  test('accepts valid HMAC-SHA256 signature calculated over raw string', () => {
    const isValid = hmacValidator.verifySignature(testPayload, validSignature, secret);
    assert.equal(isValid, true);
  });

  test('accepts valid HMAC-SHA256 signature with sha256= prefix', () => {
    const isValid = hmacValidator.verifySignature(testPayload, `sha256=${validSignature}`, secret);
    assert.equal(isValid, true);
  });

  test('rejects tampered signature (single byte altered)', () => {
    const tamperedSig =
      validSignature.slice(0, -2) + (validSignature.endsWith('aa') ? 'bb' : 'aa');
    const isValid = hmacValidator.verifySignature(testPayload, tamperedSig, secret);
    assert.equal(isValid, false);
  });

  test('rejects tampered payload content even if signature is valid hex', () => {
    const tamperedPayload = testPayload.replace('1500', '100');
    const isValid = hmacValidator.verifySignature(tamperedPayload, validSignature, secret);
    assert.equal(isValid, false);
  });

  test('rejects wrong secret', () => {
    const isValid = hmacValidator.verifySignature(testPayload, validSignature, 'wrong_secret');
    assert.equal(isValid, false);
  });

  test('rejects missing, null, or undefined signature', () => {
    assert.equal(hmacValidator.verifySignature(testPayload, null as any, secret), false);
    assert.equal(hmacValidator.verifySignature(testPayload, undefined as any, secret), false);
    assert.equal(hmacValidator.verifySignature(testPayload, '', secret), false);
  });

  test('rejects malformed signatures (non-hex, wrong length)', () => {
    assert.equal(hmacValidator.verifySignature(testPayload, 'short', secret), false);
    assert.equal(hmacValidator.verifySignature(testPayload, 'z'.repeat(64), secret), false);
    assert.equal(hmacValidator.verifySignature(testPayload, validSignature + ' extra', secret), false);
  });

  describe('Timestamp Skew Tolerance Check', () => {
    test('passes timestamp within tolerance window (e.g. current time)', () => {
      const now = Math.floor(Date.now() / 1000);
      const res = hmacValidator.verifyTimestamp(now, 300);
      assert.equal(res.valid, true);
      assert.ok(typeof res.skewSeconds === 'number');
      assert.ok(res.skewSeconds <= 5);
    });

    test('passes timestamp in milliseconds format (> 1e11)', () => {
      const nowMs = Date.now();
      const res = hmacValidator.verifyTimestamp(nowMs, 300);
      assert.equal(res.valid, true);
      assert.ok(typeof res.skewSeconds === 'number');
      assert.ok(res.skewSeconds <= 5);
    });

    test('passes timestamp as numeric string', () => {
      const nowStr = Math.floor(Date.now() / 1000).toString();
      const res = hmacValidator.verifyTimestamp(nowStr, 300);
      assert.equal(res.valid, true);
    });

    test('rejects timestamp skewed more than 300s in the past', () => {
      const pastSkewed = Math.floor(Date.now() / 1000) - 305;
      const res = hmacValidator.verifyTimestamp(pastSkewed, 300);
      assert.equal(res.valid, false);
      assert.ok(res.error?.includes('exceeds tolerance'));
      assert.ok(res.skewSeconds! >= 305);
    });

    test('rejects timestamp skewed more than 300s in the future', () => {
      const futureSkewed = Math.floor(Date.now() / 1000) + 400;
      const res = hmacValidator.verifyTimestamp(futureSkewed, 300);
      assert.equal(res.valid, false);
      assert.ok(res.error?.includes('exceeds tolerance'));
      assert.ok(res.skewSeconds! >= 400);
    });

    test('rejects invalid or non-numeric timestamps', () => {
      const res = hmacValidator.verifyTimestamp('not_a_timestamp', 300);
      assert.equal(res.valid, false);
      assert.ok(res.error?.includes('Invalid timestamp'));
    });

    test('rejects missing, undefined, null, or empty timestamps', () => {
      assert.equal(hmacValidator.verifyTimestamp(undefined, 300).valid, false);
      assert.equal(hmacValidator.verifyTimestamp(null, 300).valid, false);
      assert.equal(hmacValidator.verifyTimestamp('', 300).valid, false);
    });
  });
});
