import { DatabaseClient } from '../../infrastructure/db/client';
import { DeviceRepository } from '../../infrastructure/db/repositories/device.repo';
import { OrderRepository } from '../../infrastructure/db/repositories/order.repo';
import { PaymentRepository } from '../../infrastructure/db/repositories/payment.repo';
import { defaultCentralConfig } from '../../config/env';
import { OrderCreateRequest, OrderCreateResponse, KioskWebSocketMessage } from '../types/payment.types';
import { GatewayFactory } from '../../factories/gateway.factory';
import { GatewayAdapterOptions } from '../../adapters/gateways/gateway.interface';
import { idempotencyService } from '../../infrastructure/cache/idempotency.service';
import { kioskHubService } from '../../infrastructure/realtime/kioskHub.service';

export interface OrderServiceOptions extends GatewayAdapterOptions {
  gatewayName?: string;
  commissionPercent?: number;
  commissionMaxCapPaise?: number;
}

export interface OrderSyncResponse {
  orderId: string;
  jobId: string;
  kioskId: string;
  status: 'paid' | 'failed' | 'pending';
  orderStatus: string;
  latestPaymentStatus?: string;
  failureReason?: string;
  paymentId?: string;
  amount: number;
  method?: string | null;
}

export class OrderService {
  /**
   * Creates an order with capped dynamic platform commission and relays it
   * through the active Payment Gateway Adapter (Mock, Cashfree, or Razorpay).
   * If db is available, persists the order in platform_orders.
   */
  static async createOrder(
    db: DatabaseClient | undefined,
    data: OrderCreateRequest,
    options: OrderServiceOptions = {}
  ): Promise<OrderCreateResponse> {
    let commissionPercent = options.commissionPercent ?? defaultCentralConfig.COMMISSION_PERCENT;
    const maxCapPaise = options.commissionMaxCapPaise ?? defaultCentralConfig.COMMISSION_MAX_CAP_PAISE;

    // Check if device exists and has a specific commission rate or sub_merchant_id
    let subMerchantId: string | undefined;
    let vendorPendingKyc = false;
    if (db) {
      try {
        const device = await DeviceRepository.findById(db, data.kioskId.trim());
        if (device) {
          if (typeof device.commission_rate === 'number' && !isNaN(device.commission_rate)) {
            commissionPercent = device.commission_rate;
          }
          if (device.sub_merchant_id) {
            // Gate Easy Split payouts when a vendor record exists and KYC is not yet VERIFIED
            try {
              const vendor = await db
                .prepare('SELECT kyc_status, cashfree_status FROM vendors WHERE vendor_id = ?')
                .bind(device.sub_merchant_id)
                .first<{ kyc_status?: string; cashfree_status?: string }>();
              if (!vendor || (vendor.kyc_status === 'VERIFIED' && vendor.cashfree_status !== 'INACTIVE')) {
                subMerchantId = device.sub_merchant_id;
              } else {
                vendorPendingKyc = true;
              }
            } catch {
              subMerchantId = device.sub_merchant_id;
            }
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
        notes: {
          ...(data.notes || {}),
          ...(vendorPendingKyc ? { vendorPendingKyc: 'true' } : {}),
        },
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
        paymentMethods: options.paymentMethods,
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

  /**
   * Authoritatively reconciles an order against the gateway when webhooks lag or on ?cf_return=true.
   * Transitions DB and pushes PAYMENT_AUTHORIZED to the kiosk idempotently if settled.
   */
  static async syncOrderStatus(
    db: DatabaseClient | undefined,
    orderId: string,
    options: OrderServiceOptions = {}
  ): Promise<OrderSyncResponse | null> {
    if (!db) return null;

    const order = await OrderRepository.findById(db, orderId);
    if (!order) return null;

    let notes: Record<string, any> = {};
    try {
      if (order.notes_json) notes = JSON.parse(order.notes_json);
    } catch {}

    const existingPayment = await PaymentRepository.findByOrderId(db, orderId);
    if (order.status === 'paid') {
      return {
        orderId: order.order_id,
        jobId: order.job_id,
        kioskId: order.device_id,
        status: 'paid',
        orderStatus: 'PAID',
        latestPaymentStatus: 'SUCCESS',
        paymentId: existingPayment?.payment_id,
        amount: order.amount_paise,
        method: existingPayment?.method ?? null,
      };
    }

    const gatewayName = options.gatewayName || notes.gateway || defaultCentralConfig.PAYMENT_GATEWAY;
    const adapter = GatewayFactory.getAdapter(gatewayName);

    if (typeof adapter.fetchOrderStatus !== 'function') {
      return {
        orderId: order.order_id,
        jobId: order.job_id,
        kioskId: order.device_id,
        status: 'pending',
        orderStatus: 'ACTIVE',
        amount: order.amount_paise,
      };
    }

    const gwStatus = await adapter.fetchOrderStatus(orderId, options);

    if (gwStatus.orderStatus === 'PAID') {
      // Guard against tampered/mismatched payment amounts (allow <= 1 paise rounding tolerance)
      if (
        gwStatus.amountInPaise !== undefined &&
        Math.abs(gwStatus.amountInPaise - order.amount_paise) > 1
      ) {
        console.warn(
          `[OrderService.syncOrderStatus] Amount mismatch for ${orderId}: expected ${order.amount_paise}, got ${gwStatus.amountInPaise}`
        );
        return {
          orderId: order.order_id,
          jobId: order.job_id,
          kioskId: order.device_id,
          status: 'failed',
          orderStatus: 'FAILED',
          failureReason: 'Payment amount mismatch detected',
          amount: order.amount_paise,
        };
      }

      const resolvedPaymentId = gwStatus.paymentId || `sync_${orderId}`;
      try {
        await PaymentRepository.create(db, {
          paymentId: resolvedPaymentId,
          orderId: order.order_id,
          deviceId: order.device_id,
          amountPaise: order.amount_paise,
          status: 'captured',
          method: gwStatus.method ?? undefined,
          rawPayload: gwStatus.rawResponse,
        });
        await OrderRepository.updateStatus(db, order.order_id, 'paid');
        await idempotencyService.checkAndSet(resolvedPaymentId);
      } catch (err) {
        console.warn('[OrderService.syncOrderStatus] Non-fatal persistence warning:', err);
      }

      const wsMessage: KioskWebSocketMessage = {
        type: 'PAYMENT_AUTHORIZED',
        jobId: order.job_id,
        orderId: order.order_id,
        amount: order.amount_paise,
        paymentId: resolvedPaymentId,
        timestamp: Math.floor(Date.now() / 1000),
      };
      kioskHubService.dispatchToKiosk(order.device_id, wsMessage);

      return {
        orderId: order.order_id,
        jobId: order.job_id,
        kioskId: order.device_id,
        status: 'paid',
        orderStatus: 'PAID',
        latestPaymentStatus: 'SUCCESS',
        paymentId: resolvedPaymentId,
        amount: order.amount_paise,
        method: gwStatus.method ?? null,
      };
    }

    const latestAttempt = String(gwStatus.latestPaymentStatus || '').toUpperCase();
    const isFailedOrExpired =
      gwStatus.orderStatus === 'EXPIRED' ||
      gwStatus.orderStatus === 'TERMINATED' ||
      gwStatus.orderStatus === 'FAILED' ||
      latestAttempt === 'FAILED' ||
      latestAttempt === 'USER_DROPPED';

    return {
      orderId: order.order_id,
      jobId: order.job_id,
      kioskId: order.device_id,
      status: isFailedOrExpired ? 'failed' : 'pending',
      orderStatus: gwStatus.orderStatus,
      latestPaymentStatus: gwStatus.latestPaymentStatus,
      failureReason: gwStatus.failureReason,
      paymentId: gwStatus.paymentId,
      amount: order.amount_paise,
      method: gwStatus.method ?? null,
    };
  }
}
