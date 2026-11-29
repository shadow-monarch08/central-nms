import { defaultCentralConfig } from '../config/env';
import { IPaymentGatewayAdapter } from '../adapters/gateways/gateway.interface';
import { MockGatewayAdapter } from '../adapters/gateways/mockGateway.adapter';
import { RazorpayAdapter } from '../adapters/gateways/razorpay.adapter';
import { CashfreeAdapter } from '../adapters/gateways/cashfree.adapter';

export class GatewayFactory {
  private static mockInstance = new MockGatewayAdapter();
  private static razorpayInstance = new RazorpayAdapter();
  private static cashfreeInstance = new CashfreeAdapter();

  /**
   * Resolves the active Payment Gateway Strategy Adapter dynamically.
   * Allows zero-downtime switching between 'mock', 'cashfree', and 'razorpay'.
   */
  static getAdapter(gatewayName?: string): IPaymentGatewayAdapter {
    const selected = (
      gatewayName ||
      defaultCentralConfig.PAYMENT_GATEWAY ||
      process.env.PAYMENT_GATEWAY ||
      'mock'
    )
      .trim()
      .toLowerCase();

    switch (selected) {
      case 'cashfree':
        return this.cashfreeInstance;
      case 'razorpay':
        return this.razorpayInstance;
      case 'mock':
      default:
        return this.mockInstance;
    }
  }
}
