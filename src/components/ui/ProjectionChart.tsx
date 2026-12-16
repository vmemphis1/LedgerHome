import { Area, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, AreaChart } from 'recharts';
import type { ComputedHouseholdMetrics } from '../../types/finance';
import { formatCurrency } from '../../utils/format';

export function ProjectionChart({ metrics, symbol, height = 180 }: {
  metrics: ComputedHouseholdMetrics;
  symbol: string;
  height?: number;
}) {
  const data = metrics.projection.map(row => ({
    year: row.year,
    value: row.etfTotal,
  }));
  return (
    <div className="min-w-0">
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={data} margin={{ right: 16, top: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} strokeOpacity={0.4} />
          <XAxis dataKey="year" tickFormatter={y => y ? `Yr ${y}` : 'Now'} tickLine={false}
            axisLine={false} minTickGap={12} tick={{ fontSize: 11, fill: '#728297' }} />
          <YAxis tickFormatter={v => formatCurrency(v, { symbol, compact: true })} width={65}
            tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#728297' }} />
          <Tooltip labelFormatter={y => y ? `Year ${y}` : 'Today'} formatter={(v: number) => formatCurrency(v, { symbol })} />
          <Area dataKey="value" name="Portfolio" stroke="#0084c9" strokeWidth={2.5}
            fill="#38b9ec" fillOpacity={0.16} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
