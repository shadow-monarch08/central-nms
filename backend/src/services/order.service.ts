import { DatabaseClient } from '../db/client';
import { DeviceRepository } from '../db/repositories/device.repo';
import { OrderRepository } from '../db/repositories/order.repo';
import { defaultCentralConfig } from '../config/env';
import { OrderCreateRequest, OrderCreateResponse } from '../types/payment.types';
import { GatewayFactory } from './gateways/gateway.factory';

export class OrderService {
  /**
   * Creates an order with capped dynamic platform commission and relays it
   * through the active Payment Gateway Adapter (Mock, Cashfree, or Razorpay).
   * If db is available, persists the order in platform_orders.
   */
  static async createOrder(
    db: DatabaseClient | undefined,
    data: OrderCreateRequest,
    options: {
      gatewayName?: string;
      gatewayUrl?: string;
      centralPublicUrl?: string;
      keyId?: string;
      keySecret?: string;
      routeEnabled?: boolean;
      clientId?: string;
      clientSecret?: string;
      cashfreeEnv?: 'sandbox' | 'production';
      easySplitEnabled?: boolean;
      commissionPercent?: number;
      commissionMaxCapPaise?: number;
    } = {}
  ): Promise<OrderCreateResponse> {
    let commissionPercent = options.commissionPercent ?? defaultCentralConfig.COMMISSION_PERCENT;
    const maxCapPaise = options.commissionMaxCapPaise ?? defaultCentralConfig.COMMISSION_MAX_CAP_PAISE;

    // Check if device exists and has a specific commission rate or sub_merchant_id
    let subMerchantId: string | undefined;
    if (db) {
      try {
        const device = await DeviceRepository.findById(db, data.kioskId.trim());
        if (device) {
          if (typeof device.commission_rate === 'number' && !isNaN(device.commission_rate)) {
            commissionPercent = device.commission_rate;
          }
          if (device.sub_merchant_id) {
            subMerchantId = device.sub_merchant_id;
          }
        }
      } catch {
        // Continue with default commission if DB lookup fails
      }
    }

    // Capped dynamic platform commission calculation
    // commission = min(round(amountInPaise * commissionPercent), maxCapPaise)
    const rawCommission = Math.round(data.amountInPaise * commissionPercent);
    const commission = Math.min(rawCommission, maxCapPaise);

    const adapter = GatewayFactory.getAdapter(options.gatewayName);
    const gatewayResult = await adapter.createOrder(
      {
        amountInPaise: data.amountInPaise,
        currency: data.currency || 'INR',
        jobId: data.jobId.trim(),
        kioskId: data.kioskId.trim(),
        subMerchantId,
        platformCommissionPaise: commission,
        notes: data.notes,
        returnOrigin: data.returnOrigin,
      },
      {
        gatewayUrl: options.gatewayUrl,
        centralPublicUrl: options.centralPublicUrl,
        keyId: options.keyId,
        keySecret: options.keySecret,
        routeEnabled: options.routeEnabled,
        clientId: options.clientId,
        clientSecret: options.clientSecret,
        cashfreeEnv: options.cashfreeEnv,
        easySplitEnabled: options.easySplitEnabled,
      }
    );

    const gatewayEnv: 'sandbox' | 'production' =
      adapter.name === 'cashfree'
        ? options.cashfreeEnv || defaultCentralConfig.CASHFREE_ENV
        : adapter.name === 'razorpay'
        ? (options.keyId || defaultCentralConfig.RAZORPAY_KEY_ID || '').startsWith('rzp_live_')
          ? 'production'
          : 'sandbox'
        : 'sandbox';

    const responsePayload: OrderCreateResponse = {
      orderId: gatewayResult.orderId,
      checkoutUrl: gatewayResult.checkoutUrl,
      ...(gatewayResult.paymentSessionId ? { paymentSessionId: gatewayResult.paymentSessionId } : {}),
      gateway: adapter.name,
      gatewayEnv,
      amount: data.amountInPaise,
      commission,
      currency: gatewayResult.currency || 'INR',
      kioskId: data.kioskId.trim(),
      jobId: data.jobId.trim(),
    };

    // Persist in platform_orders if DB is provided
    if (db) {
      try {
        await OrderRepository.create(db, {
          orderId: gatewayResult.orderId,
          deviceId: data.kioskId.trim(),
          jobId: data.jobId.trim(),
          amountPaise: data.amountInPaise,
          commissionPaise: commission,
          currency: responsePayload.currency,
          checkoutUrl: gatewayResult.checkoutUrl,
          notes: {
            ...(data.notes || {}),
            kioskId: data.kioskId.trim(),
            jobId: data.jobId.trim(),
            platformCommissionPaise: commission,
            ...(subMerchantId ? { subMerchantId } : {}),
            ...(gatewayResult.paymentSessionId ? { paymentSessionId: gatewayResult.paymentSessionId } : {}),
            ...(data.returnOrigin ? { returnOrigin: data.returnOrigin } : {}),
            gateway: adapter.name,
          },
        });
      } catch (err) {
        console.warn(`[OrderService] Failed to persist platform_order in DB:`, err);
      }
    }

    return responsePayload;
  }
}
