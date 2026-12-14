export function formatCurrency(
  value: number,
  options?: { symbol?: string; decimals?: number; showSign?: boolean; compact?: boolean }
): string {
  const symbol = options?.symbol ?? '$';
  const decimals = options?.decimals ?? 0;
  const safeVal = Number.isFinite(value) ? value : 0;

  if (options?.compact) {
    const abs = Math.abs(safeVal);
    const sign = safeVal < 0 ? '-' : options?.showSign && safeVal > 0 ? '+' : '';
    if (abs >= 1_000_000) {
      return `${sign}${symbol}${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2)}M`;
    }
    if (abs >= 1_000) {
      return `${sign}${symbol}${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}k`;
    }
    return `${sign}${symbol}${abs.toFixed(decimals)}`;
  }

  const abs = Math.abs(safeVal);
  const formatted = abs.toLocaleString('en-AU', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  if (safeVal < -0.004) return `-${symbol}${formatted}`;
  if (options?.showSign && safeVal > 0.004) return `+${symbol}${formatted}`;
  return `${symbol}${formatted}`;
}

export function formatPercent(decimalValue: number, decimals = 1): string {
  const safeVal = Number.isFinite(decimalValue) ? decimalValue : 0;
  return `${(safeVal * 100).toFixed(decimals)}%`;
}

export function formatDisplayDate(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
