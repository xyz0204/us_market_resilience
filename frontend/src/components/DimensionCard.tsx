import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { LineChart, Line, ResponsiveContainer, Tooltip, ReferenceLine } from 'recharts'
import clsx from 'clsx'
import type { DimensionSnapshot } from '../api/client'
import { api } from '../api/client'
import { RankBar } from './RankBar'

interface Props {
  dim: DimensionSnapshot
  chartStart?: string   // undefined = no chart shown; string = fetch from this date
}

function Sparkline({ dimensionId, chartStart, color }: {
  dimensionId: string
  chartStart: string
  color: string
}) {
  const { data } = useQuery({
    queryKey: ['history', dimensionId, chartStart ?? 'all'],
    queryFn: () => api.getDimensionHistory(dimensionId, chartStart),
    staleTime: 5 * 60_000,
  })

  if (!data || data.length < 2) return null

  const points = data
    .filter(p => p.percentile !== null)
    .map(p => ({ month: p.month, pct: p.percentile }))

  if (points.length < 2) return null

  return (
    <div className="mt-3 h-12">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 2, right: 2, left: 2, bottom: 2 }}>
          <ReferenceLine y={33.3} stroke="#374151" strokeDasharray="2 2" strokeWidth={0.5} />
          <ReferenceLine y={66.7} stroke="#374151" strokeDasharray="2 2" strokeWidth={0.5} />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const d = payload[0].payload
              return (
                <div className="bg-gray-900 border border-gray-700 rounded px-2 py-1 text-xs text-gray-300">
                  {d.month}：{(d.pct as number).toFixed(0)}th pct
                </div>
              )
            }}
          />
          <Line
            type="monotone"
            dataKey="pct"
            stroke={color}
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

export function DimensionCard({ dim, chartStart }: Props) {
  const navigate = useNavigate()
  const rr = dim.rank_result

  const borderColor =
    dim.is_drag === true
      ? 'border-drag/40 hover:border-drag'
      : dim.is_drag === false
      ? 'border-favorable/40 hover:border-favorable'
      : 'border-gray-700 hover:border-gray-500'

  const sparkColor =
    dim.is_drag === true   ? '#f87171' :   // red-400
    dim.is_drag === false  ? '#4ade80' :   // green-400
                             '#60a5fa'     // blue-400

  const val = rr.current_value !== null
    ? `${rr.current_value.toFixed(2)} ${dim.unit}`
    : '—'

  return (
    <button
      onClick={() => navigate(`/dimension/${dim.dimension_id}`)}
      className={clsx(
        'text-left w-full bg-gray-900 rounded-xl border p-4',
        'transition-all duration-200 hover:bg-gray-800',
        borderColor
      )}
    >
      <div className="mb-3">
        <div className="text-base font-semibold text-gray-100">{dim.label_zh}</div>
        <div className="text-xs text-gray-500">{dim.label_en}</div>
      </div>

      <div className="flex items-baseline justify-between mb-3">
        <div className="text-xl font-mono font-medium text-gray-200">{val}</div>
        {dim.trend && dim.trend.delta_pct !== null && (
          <div className={clsx(
            'text-xs font-mono px-2 py-0.5 rounded flex items-center gap-1',
            dim.trend_deteriorating === true
              ? 'bg-orange-950/50 text-orange-400'
              : dim.trend_deteriorating === false
              ? 'bg-green-950/50 text-green-400'
              : 'bg-gray-800 text-gray-500'
          )}>
            {dim.trend_deteriorating === true
              ? '▲ 压力↑'
              : dim.trend_deteriorating === false
              ? '▼ 压力↓'
              : '— 稳定'}
            <span className="opacity-70 ml-0.5">
              {dim.trend.delta_pct >= 0 ? '+' : ''}{dim.trend.delta_pct.toFixed(1)}pp
            </span>
          </div>
        )}
      </div>

      <RankBar percentile={rr.percentile} />

      {chartStart && (
        <Sparkline
          dimensionId={dim.dimension_id}
          chartStart={chartStart}
          color={sparkColor}
        />
      )}

      <div className="mt-2 flex items-center justify-between text-xs text-gray-600">
        <span>{rr.history_count} months history</span>
        {dim.stale_warning && (
          <span className="text-yellow-500">⚠ stale signal</span>
        )}
        {rr.sentinel && (
          <span className="text-gray-500 truncate">{rr.sentinel}</span>
        )}
      </div>
    </button>
  )
}
