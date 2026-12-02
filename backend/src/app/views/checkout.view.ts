export function buildKioskReturnUrl(origin: string, orderId: string, cfStatus?: string): string {
  const normalizedOrigin = origin.replace(/\/+$/, '');
  const base = `${normalizedOrigin}/?order_id=${encodeURIComponent(orderId)}&cf_return=true`;
  return cfStatus ? `${base}&cf_status=${encodeURIComponent(cfStatus)}` : base;
}
