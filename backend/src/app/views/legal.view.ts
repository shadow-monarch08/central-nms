import { renderStatusCardHtml } from './checkout.view';

export type LegalPageKind = 'terms' | 'refunds' | 'privacy' | 'contact';

const LEGAL_CONTENT: Record<
  LegalPageKind,
  { title: string; heading: string; message: string; subMessage: string }
> = {
  terms: {
    title: 'Terms & Conditions — PrintPulse',
    heading: 'TERMS & CONDITIONS',
    message:
      'Self-service document printing billed in Indian Rupees (INR) per page, color mode, and duplex selection prior to checkout.',
    subMessage:
      'Printing begins immediately upon verified digital payment authorization. Orders are bound to the selected kiosk node.',
  },
  refunds: {
    title: 'Refund & Cancellation Policy — PrintPulse',
    heading: 'REFUND & CANCELLATION POLICY',
    message:
      'Completed digital orders cannot be cancelled once rasterized and dispatched to the printer hardware.',
    subMessage:
      'If a printer hardware jam or out-of-paper fault interrupts a paid print job, customers receive a 4-digit counter resolution code or an automatic digital refund to the original UPI source within 5–7 business days.',
  },
  privacy: {
    title: 'Privacy Policy — PrintPulse',
    heading: 'PRIVACY POLICY',
    message:
      'Uploaded documents are processed temporarily at the local print kiosk and automatically purged after completion or refund settlement.',
    subMessage:
      'Payment processing is handled securely via Cashfree Payments. PrintPulse never stores UPI PINs or bank credentials.',
  },
  contact: {
    title: 'Contact Support — PrintPulse',
    heading: 'CONTACT SUPPORT',
    message: 'PrintPulse Automated Kiosk Network — India (INR Services).',
    subMessage:
      'For payment or print resolution support, contact support@printpulse.in with your Order Reference ID.',
  },
};

export function renderLegalPageHtml(page: LegalPageKind): string {
  return renderStatusCardHtml(LEGAL_CONTENT[page]);
}
