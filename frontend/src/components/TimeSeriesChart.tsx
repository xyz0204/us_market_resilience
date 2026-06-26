import {
  ComposedChart, Line, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, ReferenceLine, Legend,
} from 'recharts'
import type { HistoryPoint } from '../api/client'

interface Props {
  data: HistoryPoint[]
  unit: string
  labelZh: string
}

const LOWER = 33.333
const UPPER = 66.667

export function TimeSeriesChart({ data, unit, labelZh }: Props) {
  if (!data.length) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-600">
        暂无数据
      </div>
    )
  }

  // Build chart data with band fill areas
  const chartData = data.map(d => {
    const pct = d.percentile
    return {
      month: d.month,
      value: d.value,
      percentile: pct,
      // color zone for area chart
      dragZone:      pct !== null && pct > UPPER ? pct : null,
      neutralZone:   pct !== null && pct > LOWER && pct <= UPPER ? pct : null,
      favorableZone: pct !== null && pct <= LOWER ? pct : null,
    }
  })

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null
    const d = payload[0]?.payload
    return (
      <div className="bg-gray-900 border border-gray-700 rounded-lg p-3 text-sm">
        <div className="text-gray-400 mb-1">{label}</div>
        <div className="text-gray-100 font-mono">
          {d.value !== null ? `${d.value.toFixed(3)} ${unit}` : '—'}
        </div>
        {d.percentile !== null && (
          <div className="text-gray-400 text-xs mt-1">
            历史分位: {d.percentile.toFixed(1)}th pct
          </div>
        )}
        {d.percentile !== null && (
          <div className={`text-xs font-semibold mt-0.5 ${
            d.percentile > UPPER ? 'text-red-400'
            : d.percentile > LOWER ? 'text-yellow-400'
            : 'text-green-400'
          }`}>
            {d.percentile > UPPER ? '上 (高)' : d.percentile > LOWER ? '平' : '下 (低)'}
          </div>
        )}
      </div>
    )
  }

  // Determine x-axis tick frequency
  const tickInterval = Math.max(1, Math.floor(chartData.length / 12)) - 1

  return (
    <div className="space-y-6">
      {/* Value chart */}
      <div>
        <div className="text-sm text-gray-400 mb-2">原始值 ({unit})</div>
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={chartData} margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
            <XAxis
              dataKey="month"
              tick={{ fill: '#6b7280', fontSize: 11 }}
              interval={tickInterval}
            />
            <YAxis tick={{ fill: '#6b7280', fontSize: 11 }} />
            <Tooltip content={<CustomTooltip />} />
            <Line
              type="monotone"
              dataKey="value"
              stroke="#60a5fa"
              strokeWidth={1.5}
              dot={false}
              name={labelZh}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Percentile rank chart with colored zones */}
      <div>
        <div className="text-sm text-gray-400 mb-2">历史分位排名 (PIT)</div>
        <ResponsiveContainer width="100%" height={200}>
          <ComposedChart data={chartData} margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
            <XAxis
              dataKey="month"
              tick={{ fill: '#6b7280', fontSize: 11 }}
              interval={tickInterval}
            />
            <YAxis domain={[0, 100]} tick={{ fill: '#6b7280', fontSize: 11 }} />
            <Tooltip content={<CustomTooltip />} />

            {/* Band boundaries */}
            <ReferenceLine y={LOWER} stroke="#374151" strokeDasharray="4 4" />
            <ReferenceLine y={UPPER} stroke="#374151" strokeDasharray="4 4" />

            {/* Colored fill zones */}
            <Area
              type="monotone"
              dataKey="dragZone"
              fill="#ef4444"
              fillOpacity={0.15}
              stroke="none"
            />
            <Area
              type="monotone"
              dataKey="neutralZone"
              fill="#eab308"
              fillOpacity={0.12}
              stroke="none"
            />
            <Area
              type="monotone"
              dataKey="favorableZone"
              fill="#22c55e"
              fillOpacity={0.15}
              stroke="none"
            />

            {/* Percentile line */}
            <Line
              type="monotone"
              dataKey="percentile"
              stroke="#a78bfa"
              strokeWidth={1.5}
              dot={false}
              name="分位"
            />
          </ComposedChart>
        </ResponsiveContainer>

        <div className="flex gap-6 text-xs text-gray-600 mt-2 px-1">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-sm bg-red-500/40 inline-block" /> 上 (&gt;66.7)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-sm bg-yellow-500/40 inline-block" /> 平 (33.3–66.7)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-sm bg-green-500/40 inline-block" /> 下 (&lt;33.3)
          </span>
        </div>
      </div>
    </div>
  )
}
