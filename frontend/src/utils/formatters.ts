export function formatRelativeTime(isoString?: string | null): string {
  if (!isoString) return 'Never';
  const parsed = new Date(isoString).getTime();
  if (Number.isNaN(parsed)) return 'Unknown';

  const diffSec = Math.floor((Date.now() - parsed) / 1000);
  if (diffSec < 60) return `${Math.max(0, diffSec)}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function formatCommissionRate(rate?: number | null): string {
  const numeric = Number(rate ?? 0.05);
  if (!Number.isFinite(numeric)) return '5.0%';
  return `${(numeric * 100).toFixed(1)}%`;
}

export function formatCurrencyINR(amount?: number | null): string {
  const value = Number(amount ?? 0);
  if (!Number.isFinite(value)) return '₹0';
  return `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}
