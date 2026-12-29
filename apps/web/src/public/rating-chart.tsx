import { formatRating } from '../lib/format-rating';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { PublicPlayerSummary } from '@idg/shared';

export default function RatingChart({ history }: { history: PublicPlayerSummary['history'] }) {
  const data = history.map((entry) => ({ date: entry.date.split('-').reverse().join('/'), rating: entry.after }));
  return <ResponsiveContainer width="100%" height={220}><LineChart data={data} margin={{ right: 14, left: -6 }}>
    <XAxis dataKey="date" minTickGap={28} tick={{ fontSize: 10 }} /><YAxis tickFormatter={(value: number) => formatRating(value)} domain={[0, 100]} tick={{ fontSize: 11 }} />
    <Tooltip formatter={(value) => typeof value === 'number' ? formatRating(value) : value} />
    <Line type="linear" dataKey="rating" name="Rating" stroke="#245b45" strokeWidth={2} dot={{ r: 3 }} />
  </LineChart></ResponsiveContainer>;
}
