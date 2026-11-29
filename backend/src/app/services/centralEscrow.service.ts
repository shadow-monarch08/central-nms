import { defaultCentralConfig } from '../../config/env';
import { EscrowRecord } from '../types/payment.types';
import { GatewayFactory } from '../../factories/gateway.factory';
import { GatewayAdapterOptions } from '../../adapters/gateways/gateway.interface';

export class CentralEscrowService {
  private escrowStore: Map<string, EscrowRecord> = new Map();
  private timers: Map<string, NodeJS.Timeout> = new Map();

  /**
   * Schedules a 10-minute delayed refund watchdog timer.
   * If not cancelled by a cashier counter claim (cash/reprint) within the buffer,
   * the central server automatically executes the irreversible gateway refund.
   */
  scheduleRefund(params: {
    orderId: string;
    paymentId: string;
    amountInPaise: number;
    delayMs?: number;
    reason?: string;
    gatewayUrl?: string;
    gatewayName?: string;
    adapterOptions?: GatewayAdapterOptions;
  }): EscrowRecord {
    const {
      orderId,
      paymentId,
      amountInPaise,
      delayMs = defaultCentralConfig.ESCROW_DELAY_MS,
      reason = 'HARDWARE_JAM',
      gatewayUrl,
      gatewayName,
      adapterOptions,
    } = params;

    // Check if an escrow record already exists and has been resolved
    const existing = this.escrowStore.get(orderId);
    if (existing && existing.status !== 'PENDING_CLAIM') {
      return existing; // Cannot re-schedule already settled or refunded escrow
    }

    // Cancel existing timer if one is already scheduled for this order
    this.cancelExistingTimer(orderId);

    const now = Date.now();
    const record: EscrowRecord = {
      orderId,
      paymentId,
      amountInPaise,
      status: 'PENDING_CLAIM',
      scheduledAt: now,
      expiresAt: now + delayMs,
      reason,
    };

    this.escrowStore.set(orderId, record);

    const resolvedOptions: GatewayAdapterOptions = {
      ...adapterOptions,
      ...(gatewayUrl ? { gatewayUrl } : {}),
    };

    const timer = setTimeout(async () => {
      await this.executeGatewayRefund(orderId, gatewayName, resolvedOptions);
    }, delayMs);

    if (timer && typeof timer.unref === 'function') {
      timer.unref();
    }

    this.timers.set(orderId, timer);
    return record;
  }

  /**
   * Cancels a pending refund watchdog timer (e.g. shopkeeper settled in cash or resolved via reprint).
   */
  cancelRefund(orderId: string, reason: string): EscrowRecord | null {
    const record = this.escrowStore.get(orderId);
    if (!record) return null;

    if (record.status !== 'PENDING_CLAIM') {
      return record; // Already settled or refunded
    }

    this.cancelExistingTimer(orderId);

    if (reason === 'SETTLED_CASH_MANUAL') {
      record.status = 'CANCELLED_CASH_SETTLED';
    } else if (reason === 'RESOLVED_VIA_REPRINT') {
      record.status = 'CANCELLED_REPRINT';
    } else {
      record.status = 'CANCELLED_CASH_SETTLED';
    }

    return record;
  }

  /**
   * Immediately executes a digital refund, bypassing the remaining timer.
   */
  async triggerRefundNow(
    orderId: string,
    gatewayUrl?: string,
    gatewayName?: string,
    adapterOptions?: GatewayAdapterOptions
  ): Promise<EscrowRecord | null> {
    const record = this.escrowStore.get(orderId);
    if (!record) return null;

    this.cancelExistingTimer(orderId);

    const resolvedOptions: GatewayAdapterOptions = {
      ...adapterOptions,
      ...(gatewayUrl ? { gatewayUrl } : {}),
    };

    return await this.executeGatewayRefund(orderId, gatewayName, resolvedOptions);
  }

  /**
   * Calls the active Payment Gateway Adapter to return funds to customer.
   */
  private async executeGatewayRefund(
    orderId: string,
    gatewayName?: string,
    adapterOptions?: GatewayAdapterOptions
  ): Promise<EscrowRecord | null> {
    const record = this.escrowStore.get(orderId);
    if (!record || record.status !== 'PENDING_CLAIM') {
      return record || null;
    }

    // Set transitional state to avoid double-refund race condition
    record.status = 'REFUNDING';

    try {
      const adapter = GatewayFactory.getAdapter(gatewayName);
      const result = await adapter.executeRefund(
        {
          orderId,
          paymentId: record.paymentId,
          amountInPaise: record.amountInPaise,
          reason: record.reason,
          notes: { orderId },
        },
        adapterOptions
      );

      if (result.status === 'failed') {
        record.status = 'REFUND_FAILED';
      } else {
        record.status = 'REFUNDED_VIA_GATEWAY';
        record.gatewayRefundId = result.refundId;
      }
    } catch {
      record.status = 'REFUND_FAILED';
    }

    this.timers.delete(orderId);
    return record;
  }

  private cancelExistingTimer(orderId: string): void {
    const existingTimer = this.timers.get(orderId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      this.timers.delete(orderId);
    }
  }

  getEscrowStatus(orderId: string): EscrowRecord | null {
    return this.escrowStore.get(orderId) || null;
  }

  listPending(): EscrowRecord[] {
    return Array.from(this.escrowStore.values()).filter((r) => r.status === 'PENDING_CLAIM');
  }

  clearAll(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.escrowStore.clear();
  }
}

export const centralEscrowService = new CentralEscrowService();
