import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import app from '../src/index';
import { getOrCreateNodeDatabase } from '../src/infrastructure/db/nodeDb';
import { DeviceRepository } from '../src/infrastructure/db/repositories/device.repo';
import { VendorService } from '../src/app/services/vendor.service';

describe('Easy Split Vendor Onboarding & KYC API (/api/v1/vendors)', () => {
  let cfVendorMock: http.Server;
  let mockPort: number;
  let mockVendorStatus = 'UNDER_REVIEW';
  let lastRequestBody: any = null;
  const prevAdminKey = process.env.ADMIN_API_KEY;
  const prevGateway = process.env.PAYMENT_GATEWAY;
  const prevCfId = process.env.CASHFREE_CLIENT_ID;
  const prevCfSecret = process.env.CASHFREE_CLIENT_SECRET;

  before(async () => {
    process.env.ADMIN_API_KEY = 'test_admin_secret_key_2026';
    cfVendorMock = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => {
        body += c;
      });
      req.on('end', () => {
        lastRequestBody = body ? JSON.parse(body) : null;

        if (req.url === '/easy-split/vendors' && req.method === 'POST') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              vendor_id: lastRequestBody.vendor_id,
              status: 'ACTIVE',
              kyc_status: mockVendorStatus,
            })
          );
          return;
        }

        if (req.url?.startsWith('/easy-split/vendors/') && req.method === 'GET') {
          const vendorId = decodeURIComponent(req.url.split('/').pop() || '');
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              vendor_id: vendorId,
              status: 'ACTIVE',
              kyc_status: mockVendorStatus,
            })
          );
          return;
        }

        res.writeHead(404);
        res.end(JSON.stringify({ message: 'Not Found' }));
      });
    });

    await new Promise<void>((resolve) => {
      cfVendorMock.listen(0, '127.0.0.1', () => {
        mockPort = (cfVendorMock.address() as any).port;
        resolve();
      });
    });
  });

  after(async () => {
    if (prevAdminKey === undefined) delete process.env.ADMIN_API_KEY;
    else process.env.ADMIN_API_KEY = prevAdminKey;
    if (prevGateway === undefined) delete process.env.PAYMENT_GATEWAY;
    else process.env.PAYMENT_GATEWAY = prevGateway;
    if (prevCfId === undefined) delete process.env.CASHFREE_CLIENT_ID;
    else process.env.CASHFREE_CLIENT_ID = prevCfId;
    if (prevCfSecret === undefined) delete process.env.CASHFREE_CLIENT_SECRET;
    else process.env.CASHFREE_CLIENT_SECRET = prevCfSecret;

    await new Promise<void>((resolve) => cfVendorMock.close(() => resolve()));
  });

  test('rejects missing or invalid x-admin-key on /api/v1/vendors', async () => {
    const missingRes = await app.request(new Request('http://localhost/api/v1/vendors'));
    assert.equal(missingRes.status, 401);

    const wrongRes = await app.request(
      new Request('http://localhost/api/v1/vendors', {
        headers: { 'x-admin-key': 'wrong_key' },
      })
    );
    assert.equal(wrongRes.status, 403);
  });

  test('onboards INDIVIDUAL shop owner via Cashfree Easy Split, masks sensitive PII, syncs KYC, and binds kiosk', async () => {
    const { d1 } = getOrCreateNodeDatabase();
    mockVendorStatus = 'UNDER_REVIEW';

    const created = await VendorService.createAndOnboardVendor(
      d1,
      {
        vendorId: 'vnd_campus_copy_01',
        name: 'Campus Copy Center',
        email: 'owner@campuscopy.in',
        phone: '9876543210',
        accountType: 'INDIVIDUAL',
        bank: {
          accountNumber: '123456789012',
          accountHolder: 'Rajesh Sharma',
          ifsc: 'HDFC0001234',
        },
        kycDetails: {
          pan: 'ABCDE1234F',
        },
      },
      {
        gatewayName: 'cashfree',
        gatewayUrl: `http://127.0.0.1:${mockPort}`,
        clientId: 'TEST_CLIENT_ID',
        clientSecret: 'TEST_CLIENT_SECRET',
      }
    );

    assert.equal(created.vendor_id, 'vnd_campus_copy_01');
    assert.equal(created.kyc_status, 'UNDER_REVIEW');
    assert.equal(created.bank_last4, '9012');
    assert.equal(created.pan_masked, 'AB******4F');
    assert.equal(lastRequestBody.kyc_details.account_type, 'INDIVIDUAL');
    assert.equal(lastRequestBody.kyc_details.pan, 'ABCDE1234F');
    assert.equal(lastRequestBody.verify_account, true);

    // Simulate Cashfree KYC approval and sync
    mockVendorStatus = 'VERIFIED';
    const synced = await VendorService.syncVendorKycStatus(d1, 'vnd_campus_copy_01', {
      gatewayName: 'cashfree',
      gatewayUrl: `http://127.0.0.1:${mockPort}`,
      clientId: 'TEST_CLIENT_ID',
      clientSecret: 'TEST_CLIENT_SECRET',
    });
    assert.equal(synced?.kyc_status, 'VERIFIED');

    // Bind kiosk device via admin-protected HTTP route
    await DeviceRepository.ensureDeviceExists(d1, 'pi_campus_node_01');
    const bindRes = await app.request(
      new Request('http://localhost/api/v1/devices/pi_campus_node_01/bind-vendor', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': 'test_admin_secret_key_2026',
        },
        body: JSON.stringify({
          vendorId: 'vnd_campus_copy_01',
          commissionRate: 0.05,
        }),
      })
    );
    assert.equal(bindRes.status, 200);
    const bindJson = (await bindRes.json()) as any;
    assert.equal(bindJson.vendorId, 'vnd_campus_copy_01');
    assert.equal(bindJson.kycStatus, 'VERIFIED');

    const deviceRow = await DeviceRepository.findById(d1, 'pi_campus_node_01');
    assert.equal(deviceRow?.sub_merchant_id, 'vnd_campus_copy_01');
    assert.equal(deviceRow?.commission_rate, 0.05);
  });
});
