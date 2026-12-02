import dotenv from 'dotenv';
import { DatabaseClient } from '../infrastructure/db/client';
dotenv.config();

/**
 * Environment Bindings for Cloudflare Workers & Hono
 */
export interface Bindings {
  DB: DatabaseClient;
  ASSETS?: Fetcher;
  ENVIRONMENT?: 'development' | 'staging' | 'production';
  SERVE_ADMIN_UI?: boolean | string;
  FLEET_PROVISION_KEY?: string;
  PORT?: number | string;
  WEBHOOK_SECRET?: string;
  MOCK_GATEWAY_URL?: string;
  REDIS_URL?: string;
  REDIS_ENABLED?: boolean | string;
  IDEMPOTENCY_TTL_SECONDS?: number | string;
  TIMESTAMP_SKEW_TOLERANCE_SECONDS?: number | string;
  COMMISSION_PERCENT?: number | string;
  COMMISSION_MAX_CAP_PAISE?: number | string;
  KIOSK_API_TOKEN?: string;
  ESCROW_DELAY_MS?: number | string;
  PAYMENT_GATEWAY?: 'mock' | 'razorpay' | 'cashfree';
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  RAZORPAY_ACCOUNT_ID?: string;
  RAZORPAY_ROUTE_ENABLED?: boolean | string;
  RAZORPAY_API_BASE_URL?: string;
  CASHFREE_CLIENT_ID?: string;
  CASHFREE_CLIENT_SECRET?: string;
  CASHFREE_ENV?: 'sandbox' | 'production' | string;
  CASHFREE_EASY_SPLIT_ENABLED?: boolean | string;
  CASHFREE_API_BASE_URL?: string;
  CASHFREE_PAYMENT_METHODS?: string;
  CENTRAL_PUBLIC_URL?: string;
  ADMIN_API_KEY?: string;
  ORDER_AUTH_REQUIRED?: boolean | string;
  ALLOW_SHARED_KIOSK_TOKEN?: boolean | string;
}

export interface Variables {
  deviceId?: string;
}

export interface CentralConfig {
  PORT: number;
  NODE_ENV: string;
  WEBHOOK_SECRET: string;
  MOCK_GATEWAY_URL: string;
  REDIS_URL: string;
  REDIS_ENABLED: boolean;
  IDEMPOTENCY_TTL_SECONDS: number;
  TIMESTAMP_SKEW_TOLERANCE_SECONDS: number;
  COMMISSION_PERCENT: number;
  COMMISSION_MAX_CAP_PAISE: number;
  KIOSK_API_TOKEN: string;
  ESCROW_DELAY_MS: number;
  PAYMENT_GATEWAY: string;
  RAZORPAY_KEY_ID: string;
  RAZORPAY_KEY_SECRET: string;
  RAZORPAY_WEBHOOK_SECRET: string;
  RAZORPAY_ACCOUNT_ID: string;
  RAZORPAY_ROUTE_ENABLED: boolean;
  RAZORPAY_API_BASE_URL: string;
  CASHFREE_CLIENT_ID: string;
  CASHFREE_CLIENT_SECRET: string;
  CASHFREE_ENV: 'sandbox' | 'production';
  CASHFREE_EASY_SPLIT_ENABLED: boolean;
  CASHFREE_API_BASE_URL: string;
  CASHFREE_PAYMENT_METHODS: string;
  CENTRAL_PUBLIC_URL: string;
  ADMIN_API_KEY: string;
  ORDER_AUTH_REQUIRED: boolean;
  ALLOW_SHARED_KIOSK_TOKEN: boolean;
  SERVE_ADMIN_UI: boolean;
}

export function getConfig(env?: Partial<Bindings>): CentralConfig {
  const port = parseInt(String(env?.PORT || process.env.PORT || '4000'), 10);
  const webhookSecret = String(
    env?.WEBHOOK_SECRET || process.env.WEBHOOK_SECRET || 'mock_webhook_secret_key_super_secure_2026'
  );
  const rawCfEnv = String(env?.CASHFREE_ENV || process.env.CASHFREE_ENV || 'sandbox').toLowerCase();
  const nodeEnv = String(env?.ENVIRONMENT || process.env.NODE_ENV || 'development');
  const isProd = nodeEnv.toLowerCase() === 'production';
  const rawOrderAuth = env?.ORDER_AUTH_REQUIRED ?? process.env.ORDER_AUTH_REQUIRED;
  const orderAuthRequired =
    rawOrderAuth !== undefined ? String(rawOrderAuth).toLowerCase() === 'true' : isProd;
  const rawPaymentMethods = env?.CASHFREE_PAYMENT_METHODS ?? process.env.CASHFREE_PAYMENT_METHODS;
  const paymentMethods =
    rawPaymentMethods !== undefined ? String(rawPaymentMethods).trim() : 'upi';

  return {
    PORT: port,
    NODE_ENV: nodeEnv,
    WEBHOOK_SECRET: webhookSecret,
    MOCK_GATEWAY_URL: String(env?.MOCK_GATEWAY_URL || process.env.MOCK_GATEWAY_URL || 'http://127.0.0.1:5001'),
    REDIS_URL: String(env?.REDIS_URL || process.env.REDIS_URL || 'redis://127.0.0.1:6379'),
    REDIS_ENABLED: String(env?.REDIS_ENABLED ?? process.env.REDIS_ENABLED) === 'true',
    IDEMPOTENCY_TTL_SECONDS: parseInt(String(env?.IDEMPOTENCY_TTL_SECONDS || process.env.IDEMPOTENCY_TTL_SECONDS || '86400'), 10),
    TIMESTAMP_SKEW_TOLERANCE_SECONDS: parseInt(String(env?.TIMESTAMP_SKEW_TOLERANCE_SECONDS || process.env.TIMESTAMP_SKEW_TOLERANCE_SECONDS || '300'), 10),
    COMMISSION_PERCENT: parseFloat(String(env?.COMMISSION_PERCENT || process.env.COMMISSION_PERCENT || '0.05')),
    COMMISSION_MAX_CAP_PAISE: parseInt(String(env?.COMMISSION_MAX_CAP_PAISE || process.env.COMMISSION_MAX_CAP_PAISE || '3000'), 10),
    KIOSK_API_TOKEN: String(env?.KIOSK_API_TOKEN || process.env.KIOSK_API_TOKEN || 'kiosk_secure_token_secret'),
    ESCROW_DELAY_MS: parseInt(String(env?.ESCROW_DELAY_MS || process.env.ESCROW_DELAY_MS || '600000'), 10),
    PAYMENT_GATEWAY: String(env?.PAYMENT_GATEWAY || process.env.PAYMENT_GATEWAY || 'mock').toLowerCase(),
    RAZORPAY_KEY_ID: String(env?.RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || ''),
    RAZORPAY_KEY_SECRET: String(env?.RAZORPAY_KEY_SECRET || process.env.RAZORPAY_KEY_SECRET || ''),
    RAZORPAY_WEBHOOK_SECRET: String(
      env?.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET || webhookSecret
    ),
    RAZORPAY_ACCOUNT_ID: String(env?.RAZORPAY_ACCOUNT_ID || process.env.RAZORPAY_ACCOUNT_ID || ''),
    RAZORPAY_ROUTE_ENABLED: String(env?.RAZORPAY_ROUTE_ENABLED ?? process.env.RAZORPAY_ROUTE_ENABLED) === 'true',
    RAZORPAY_API_BASE_URL: String(
      env?.RAZORPAY_API_BASE_URL || process.env.RAZORPAY_API_BASE_URL || 'https://api.razorpay.com/v1'
    ),
    CASHFREE_CLIENT_ID: String(env?.CASHFREE_CLIENT_ID || process.env.CASHFREE_CLIENT_ID || ''),
    CASHFREE_CLIENT_SECRET: String(env?.CASHFREE_CLIENT_SECRET || process.env.CASHFREE_CLIENT_SECRET || ''),
    CASHFREE_ENV: rawCfEnv === 'production' ? 'production' : 'sandbox',
    CASHFREE_EASY_SPLIT_ENABLED: String(env?.CASHFREE_EASY_SPLIT_ENABLED ?? process.env.CASHFREE_EASY_SPLIT_ENABLED) === 'true',
    CASHFREE_API_BASE_URL: String(env?.CASHFREE_API_BASE_URL || process.env.CASHFREE_API_BASE_URL || ''),
    CASHFREE_PAYMENT_METHODS: paymentMethods,
    CENTRAL_PUBLIC_URL: String(
      env?.CENTRAL_PUBLIC_URL || process.env.CENTRAL_PUBLIC_URL || `http://127.0.0.1:${port}`
    ).replace(/\/+$/, ''),
    ADMIN_API_KEY: String(env?.ADMIN_API_KEY || process.env.ADMIN_API_KEY || ''),
    ORDER_AUTH_REQUIRED: orderAuthRequired,
    ALLOW_SHARED_KIOSK_TOKEN:
      !isProd &&
      String(env?.ALLOW_SHARED_KIOSK_TOKEN ?? process.env.ALLOW_SHARED_KIOSK_TOKEN) === 'true',
    SERVE_ADMIN_UI: String(env?.SERVE_ADMIN_UI ?? process.env.SERVE_ADMIN_UI) === 'true',
  };
}

export const defaultCentralConfig = getConfig();
