export interface CreateGatewayOrderParams {
  amountInPaise: number;
  currency: string;
  jobId: string;
  kioskId: string;
  subMerchantId?: string;
  platformCommissionPaise: number;
  notes?: Record<string, any>;
  returnOrigin?: string;
}

export interface GatewayOrderResult {
  orderId: string;
  amountInPaise: number;
  currency: string;
  checkoutUrl: string;
  paymentSessionId?: string;
  rawResponse?: any;
}

export interface GatewayRefundParams {
  orderId?: string;
  paymentId: string;
  amountInPaise: number;
  reason?: string;
  notes?: Record<string, any>;
}

export interface GatewayRefundResult {
  refundId: string;
  status: 'processed' | 'pending' | 'failed';
  rawResponse?: any;
}

export interface GatewayAdapterOptions {
  gatewayUrl?: string;
  centralPublicUrl?: string;
  keyId?: string;
  keySecret?: string;
  routeEnabled?: boolean;
  clientId?: string;
  clientSecret?: string;
  cashfreeEnv?: 'sandbox' | 'production';
  easySplitEnabled?: boolean;
  paymentMethods?: string;
}

export interface GatewayOrderStatusResult {
  orderId: string;
  orderStatus: 'ACTIVE' | 'PAID' | 'EXPIRED' | 'TERMINATED' | 'FAILED' | 'UNKNOWN';
  paymentId?: string;
  amountInPaise?: number;
  method?: string | null;
  latestPaymentStatus?: 'SUCCESS' | 'FAILED' | 'USER_DROPPED' | 'PENDING' | 'NOT_ATTEMPTED' | string;
  failureReason?: string;
  rawResponse?: any;
}

export interface ParsedWebhookEvent {
  event: string;
  eventId: string;
  orderId?: string;
  paymentId?: string;
  amount?: number;
  kioskId?: string;
  jobId?: string;
  method?: string | null;
  fee?: number | null;
  status: 'captured' | 'failed' | 'refunded' | 'unknown';
  rawStatus?: string;
  timestamp?: number;
  rawPayload: any;
}

export interface IPaymentGatewayAdapter {
  readonly name: string;

  createOrder(
    params: CreateGatewayOrderParams,
    options?: GatewayAdapterOptions
  ): Promise<GatewayOrderResult>;

  executeRefund(
    params: GatewayRefundParams,
    options?: GatewayAdapterOptions
  ): Promise<GatewayRefundResult>;

  verifyWebhookSignature(
    rawBuffer: Buffer,
    headers: Record<string, string | string[] | undefined>,
    secret: string
  ): boolean;

  parseWebhook(
    rawBuffer: Buffer,
    headers?: Record<string, string | string[] | undefined>
  ): ParsedWebhookEvent;

  fetchOrderStatus?(
    orderId: string,
    options?: GatewayAdapterOptions
  ): Promise<GatewayOrderStatusResult>;
}
