export interface OrderCreateRequest {
  kioskId: string;
  amountInPaise: number;
  jobId: string;
  notes?: Record<string, any>;
  currency?: string;
  returnOrigin?: string;
}

export interface OrderCreateResponse {
  orderId: string;
  checkoutUrl: string;
  paymentSessionId?: string;
  gateway?: string;
  gatewayEnv?: 'sandbox' | 'production';
  amount: number;
  commission: number;
  currency: string;
  kioskId: string;
  jobId: string;
}

export interface KioskWebSocketMessage {
  type: 'PAYMENT_AUTHORIZED' | 'PAYMENT_FAILED' | 'PING' | 'PONG' | 'INFO';
  jobId?: string;
  orderId?: string;
  amount?: number;
  paymentId?: string;
  timestamp?: number;
  message?: string;
  [key: string]: any;
}

export interface EscrowScheduleRequest {
  orderId: string;
  paymentId: string;
  amountInPaise: number;
  delayMs?: number;
  reason?: string;
}

export interface EscrowCancelRequest {
  orderId: string;
  reason: 'SETTLED_CASH_MANUAL' | 'RESOLVED_VIA_REPRINT' | 'SHOPKEEPER_OVERRIDE' | string;
}

export interface EscrowRecord {
  orderId: string;
  paymentId: string;
  amountInPaise: number;
  status:
    | 'PENDING_CLAIM'
    | 'REFUNDING'
    | 'CANCELLED_CASH_SETTLED'
    | 'CANCELLED_REPRINT'
    | 'REFUNDED_VIA_GATEWAY'
    | 'REFUND_FAILED';
  scheduledAt: number;
  expiresAt: number;
  reason: string;
  gatewayRefundId?: string;
}

export interface PlatformOrderRecord {
  order_id: string;
  device_id: string;
  job_id: string;
  amount_paise: number;
  commission_paise: number;
  currency: string;
  status: 'created' | 'paid' | 'refunded' | 'cancelled';
  checkout_url?: string | null;
  notes_json?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface PaymentRecord {
  payment_id: string;
  order_id: string;
  device_id: string;
  amount_paise: number;
  status: 'captured' | 'failed' | 'refunded';
  method?: string | null;
  gateway_fee_paise?: number | null;
  raw_payload_json?: string | null;
  created_at: string;
  updated_at?: string | null;
}
