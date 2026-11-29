import { Context } from 'hono';
import { Bindings, Variables, getConfig } from '../../config/env';
import { VendorService, VendorGatewayOptions } from '../services/vendor.service';
import { BindVendorRequest, VendorOnboardingRequest } from '../types/vendor.types';

function extractVendorGatewayOptions(c: Context<{ Bindings: Bindings; Variables: Variables }>): VendorGatewayOptions {
  const cfg = getConfig(c.env);
  return {
    gatewayName: (c.env?.PAYMENT_GATEWAY as string) || cfg.PAYMENT_GATEWAY,
    gatewayUrl: (c.env?.MOCK_GATEWAY_URL as string) || undefined,
    clientId: (c.env?.CASHFREE_CLIENT_ID as string) || cfg.CASHFREE_CLIENT_ID || undefined,
    clientSecret: (c.env?.CASHFREE_CLIENT_SECRET as string) || cfg.CASHFREE_CLIENT_SECRET || undefined,
    cashfreeEnv: cfg.CASHFREE_ENV,
  };
}

export class VendorController {
  static async createVendor(c: Context<{ Bindings: Bindings; Variables: Variables }>) {
    let body: VendorOnboardingRequest;
    try {
      body = await c.req.json<VendorOnboardingRequest>();
    } catch {
      return c.json({ success: false, message: 'Malformed JSON payload' }, 400);
    }

    try {
      const vendor = await VendorService.createAndOnboardVendor(
        c.env.DB,
        body,
        extractVendorGatewayOptions(c)
      );
      return c.json({ success: true, vendor }, 201);
    } catch (err: any) {
      return c.json(
        { success: false, message: err?.message || 'Vendor onboarding failed', details: err?.details },
        (err?.statusCode || 500) as any
      );
    }
  }

  static async listVendors(c: Context<{ Bindings: Bindings; Variables: Variables }>) {
    const vendors = await VendorService.listVendors(c.env.DB);
    return c.json({ success: true, count: vendors.length, vendors });
  }

  static async syncVendor(c: Context<{ Bindings: Bindings; Variables: Variables }>) {
    const vendorId = (c.req.param('vendorId') || '').trim();
    if (!vendorId) {
      return c.json({ success: false, message: 'vendorId is required' }, 400);
    }

    try {
      const vendor = await VendorService.syncVendorKycStatus(
        c.env.DB,
        vendorId,
        extractVendorGatewayOptions(c)
      );
      if (!vendor) {
        return c.json({ success: false, message: 'Vendor not found' }, 404);
      }
      return c.json({ success: true, vendor });
    } catch (err: any) {
      return c.json(
        { success: false, message: err?.message || 'Vendor KYC sync failed' },
        (err?.statusCode || 502) as any
      );
    }
  }

  static async bindDeviceVendor(c: Context<{ Bindings: Bindings; Variables: Variables }>) {
    const deviceId = (c.req.param('id') || '').trim();
    let body: BindVendorRequest;
    try {
      body = await c.req.json<BindVendorRequest>();
    } catch {
      return c.json({ success: false, message: 'Malformed JSON payload' }, 400);
    }

    if (!deviceId || !body?.vendorId) {
      return c.json({ success: false, message: 'device id and vendorId are required' }, 400);
    }

    try {
      const result = await VendorService.bindDeviceVendor(
        c.env.DB,
        deviceId,
        body.vendorId.trim(),
        body.commissionRate
      );
      return c.json(result, 200);
    } catch (err: any) {
      return c.json(
        { success: false, message: err?.message || 'Failed to bind vendor' },
        (err?.statusCode || 500) as any
      );
    }
  }
}
