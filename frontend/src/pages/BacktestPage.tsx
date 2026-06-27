import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  LineChart, Line, XAxis, YAxis, Tooltip, Legend,
  ReferenceLine, ResponsiveContainer, CartesianGrid,
} from 'recharts'
import clsx from 'clsx'
import { api, type BacktestResult } from '../api/client'

const EVENTS = [
  { month: '2018-09', label: 'Q4 2018 急跌',         desc: '美联储持续加息，10月标普单月跌 6.9%，全季跌约 14%' },
  { month: '2020-01', label: 'COVID-19 冲击前夕',     desc: '疫情冲击爆发前，2-3月标普随后跌约 34%' },
  { month: '2021-12', label: '美联储转鹰 / 加息预期', desc: 'Taper提速，加息预期骤升，2022年全年标普跌约 19%' },
  { month: '2023-07', label: '评级下调 + 高利率压力', desc: 'Fitch下调美国主权评级，高利率维持高位，8月回调' },
  { month: '2024-11', label: '关税政策不确定性',       desc: '特朗普当选，关税预期冲击，市场短期剧烈波动' },
  { month: '2026-01', label: '2026年初调整',           desc: '最近一次市场明显回调' },
]

const DIM_COLORS: Record<string, string> = {
  interest_rate_policy: '#a78bfa',
  duration_supply:      '#fb923c',
  liquidity:            '#60a5fa',
  volatility_structure: '#fbbf24',
  inflation:            '#f87171',
}

const DIM_ZH: Record<string, string> = {
  interest_rate_policy: '利率/政策',
  duration_supply:      '久期供给',
  liquidity:            '流动性',
  volatility_structure: '风险溢价',
  inflation:            '通胀',
}

function pctCell(isDrag: boolean | null) {
  if (isDrag === true)  return 'bg-red-950/50 text-red-300'
  if (isDrag === false) return 'bg-green-950/50 text-green-300'
  return 'bg-gray-800/40 text-gray-400'
}

function EventSection({ event }: { event: typeof EVENTS[0] }) {
  const { data, isLoading } = useQuery({
    queryKey: ['backtest', event.month],
    queryFn: () => api.getBacktest(event.month),
    staleTime: 10 * 60_000,
  })

  const chartData = data?.rows.map(row => {
    const pt: Record<string, string | number | null> = { month: row.month }
    for (const dim of (data.dim_order ?? [])) {
      pt[dim] = row.dims[dim]?.percentile ?? null
    }
    return pt
  }) ?? []

  return (
    <section className="mb-14">
      <div className="mb-4 flex items-start gap-3">
        <div className="mt-1 w-1 h-10 rounded-full bg-yellow-500 shrink-0" />
        <div>
          <h2 className="text-base font-bold text-gray-100">{event.label}</h2>
          <p className="text-xs text-gray-500 mt-0.5">{event.desc}</p>
          <p className="text-xs text-gray-600 mt-0.5">观测窗口：事件月 {event.month} 前3个月 · 事件月 · 后2个月</p>
        </div>
      </div>

      {isLoading && (
        <div className="text-gray-600 text-sm py-8 text-center">加载中…</div>
      )}

      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

          {/* ── Table ── */}
          <div className="bg-gray-900 rounded-xl border border-gray-800 overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-gray-800">
                  <th className="text-left px-4 py-2.5 text-gray-500 font-normal">维度</th>
                  {data.rows.map(row => (
                    <th
                      key={row.month}
                      className={clsx(
                        'px-3 py-2.5 font-mono text-center',
                        row.month === event.month
                          ? 'text-yellow-400 bg-yellow-950/25'
                          : 'text-gray-500 font-normal',
                      )}
                    >
                      {row.month}
                      {row.month === event.month && (
                        <div className="text-yellow-600 text-[9px] font-normal leading-tight">调整月</div>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.dim_order.map(dim => (
                  <tr key={dim} className="border-b border-gray-800/50 last:border-0">
                    <td className="px-4 py-2.5 text-gray-300 whitespace-nowrap">
                      <span
                        className="inline-block w-2 h-2 rounded-full mr-1.5 shrink-0"
                        style={{ backgroundColor: DIM_COLORS[dim] }}
                      />
                      {DIM_ZH[dim]}
                    </td>
                    {data.rows.map(row => {
                      const d = row.dims[dim]
                      return (
                        <td
                          key={row.month}
                          className={clsx(
                            'px-3 py-2.5 text-center font-mono rounded-sm',
                            row.month === event.month ? 'ring-inset ring-1 ring-yellow-900/50' : '',
                            d ? pctCell(d.is_drag) : 'text-gray-600',
                          )}
                        >
                          {d?.percentile != null ? `${Math.round(d.percentile)}th` : '—'}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="px-4 py-2 border-t border-gray-800 flex gap-4 text-[10px] text-gray-600">
              <span><span className="inline-block w-2 h-2 rounded-sm bg-red-950/50 mr-1" />拖累（高分位）</span>
              <span><span className="inline-block w-2 h-2 rounded-sm bg-green-950/50 mr-1" />利好（低分位）</span>
              <span><span className="inline-block w-2 h-2 rounded-sm bg-gray-800/40 mr-1" />中性</span>
            </div>
          </div>

          {/* ── Chart ── */}
          <div className="bg-gray-900 rounded-xl border border-gray-800 p-4">
            <div className="text-xs text-gray-500 mb-1">PIT 百分位走势</div>
            <div className="text-[10px] text-gray-600 mb-3">
              虚线：33th / 67th 分位阈值 · 高于67 = 历史拖累区 · 低于33 = 历史利好区
            </div>
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
                <CartesianGrid stroke="#1f2937" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fill: '#6b7280', fontSize: 10 }}
                  tickFormatter={m => m === event.month ? `★${m}` : m}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fill: '#6b7280', fontSize: 10 }}
                  width={26}
                  tickFormatter={v => `${v}`}
                />
                <ReferenceLine y={33} stroke="#374151" strokeDasharray="4 2" strokeWidth={1} />
                <ReferenceLine y={67} stroke="#374151" strokeDasharray="4 2" strokeWidth={1} />
                <Tooltip
                  contentStyle={{
                    background: '#0f172a',
                    border: '1px solid #374151',
                    borderRadius: 6,
                    fontSize: 11,
                  }}
                  formatter={(val: number, name: string) => [
                    val != null ? `${Math.round(val)}th pct` : '—',
                    DIM_ZH[name] ?? name,
                  ]}
                  labelStyle={{ color: '#9ca3af', marginBottom: 4 }}
                />
                <Legend
                  wrapperStyle={{ paddingTop: 8, fontSize: 11 }}
                  formatter={val => (
                    <span style={{ color: '#9ca3af' }}>{DIM_ZH[val] ?? val}</span>
                  )}
                />
                {data.dim_order.map(dim => (
                  <Line
                    key={dim}
                    type="monotone"
                    dataKey={dim}
                    stroke={DIM_COLORS[dim]}
                    strokeWidth={2}
                    dot={{ r: 3.5, fill: DIM_COLORS[dim], strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                    connectNulls
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>

        </div>
      )}
    </section>
  )
}

export function BacktestPage() {
  const navigate = useNavigate()

  return (
    <div className="min-h-screen bg-gray-950">
      <header className="border-b border-gray-800 bg-gray-950/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-6 py-4">
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate('/')}
              className="text-gray-500 hover:text-gray-300 transition-colors text-sm shrink-0"
            >
              ← 返回
            </button>
            <div>
              <h1 className="text-lg font-bold text-gray-100">历史调整复盘</h1>
              <p className="text-xs text-gray-500 mt-0.5">
                标普500 明显调整各维度 PIT 分位信号 · 窗口：前3个月 + 事件月 + 后2个月 · PIT 防前视排名
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8">
        {EVENTS.map(ev => <EventSection key={ev.month} event={ev} />)}
      </main>
    </div>
  )
}
