import { useQuery } from '@tanstack/react-query'
import dayjs from 'dayjs'
import { api, type DimensionSnapshot } from '../api/client'
import { DimensionCard } from '../components/DimensionCard'
import { VulnerabilityPanel } from '../components/VulnerabilityPanel'
import { TimeRangeFilter, useTimeRange } from '../components/TimeRangeFilter'

function SummaryBar({ drag, favorable, neutral, unknown, deteriorating }: {
  drag: number; favorable: number; neutral: number; unknown: number; deteriorating: number
}) {
  return (
    <div className="rounded-xl bg-gray-900 border border-gray-800 p-6">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2 mb-3">
        <span>
          <span className="text-4xl font-bold text-red-400">{drag}</span>
          <span className="text-gray-400 ml-2 text-sm">结构拖累</span>
        </span>
        <span>
          <span className="text-4xl font-bold text-green-400">{favorable}</span>
          <span className="text-gray-400 ml-2 text-sm">结构利好</span>
        </span>
        <span>
          <span className="text-4xl font-bold text-yellow-400">{neutral}</span>
          <span className="text-gray-400 ml-2 text-sm">中性</span>
        </span>
        <span className="border-l border-gray-700 pl-6">
          <span className="text-3xl font-bold text-orange-400">{deteriorating}</span>
          <span className="text-gray-400 ml-2 text-sm">▲ 压力上升（3月趋势）</span>
        </span>
      </div>
      <div className="flex rounded-full overflow-hidden h-2 gap-px">
        {drag > 0 && <div className="bg-red-500" style={{ flex: drag }} />}
        {favorable > 0 && <div className="bg-green-500" style={{ flex: favorable }} />}
        {neutral > 0 && <div className="bg-yellow-500" style={{ flex: neutral }} />}
        {unknown > 0 && <div className="bg-gray-600" style={{ flex: unknown }} />}
      </div>
      <p className="text-xs text-gray-600 mt-3">
        结构层：5维度历史分位 · 趋势层：3个月分位变化方向 · 脆弱层：金融条件 / 杠杆 / 信用动量
      </p>
    </div>
  )
}

function Section({ title, color, dims, chartStart }: {
  title: string; color: string; dims: DimensionSnapshot[]; chartStart?: string
}) {
  if (!dims.length) return null
  return (
    <section className="mb-8">
      <h2 className={`text-sm font-semibold ${color} uppercase tracking-wider mb-3`}>
        {title}
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {dims.map(d => <DimensionCard key={d.dimension_id} dim={d} chartStart={chartStart} />)}
      </div>
    </section>
  )
}

export function Dashboard() {
  const { rangeMonths, customStart, chartStart, handleMonths, setCustomStart } = useTimeRange(12)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['snapshot'],
    queryFn: () => api.getSnapshot(),
    refetchInterval: 60_000,
  })

  const { data: vuln } = useQuery({
    queryKey: ['vulnerability'],
    queryFn: () => api.getVulnerability(),
    refetchInterval: 60_000,
  })

  const handleRefresh = async () => {
    await api.refresh()
    refetch()
  }

  const visibleDims = data?.dimensions.filter(d => d.dimension_id !== 'primary_supply') ?? []
  const dragDims    = visibleDims.filter(d => d.is_drag === true)
  const goodDims    = visibleDims.filter(d => d.is_drag === false)
  const neutralDims = visibleDims.filter(d => d.is_drag === null && d.rank_result.level === '平')
  const otherDims   = visibleDims.filter(d => d.is_drag === null && d.rank_result.level !== '平')

  return (
    <div className="min-h-screen bg-gray-950">
      <header className="border-b border-gray-800 bg-gray-950/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h1 className="text-lg font-bold text-gray-100">
                美国市场供需韧性状态显示器
              </h1>
              <p className="text-xs text-gray-500">
                US Market Supply-Demand Resilience Monitor · v7 · 双层信号（结构+脆弱性）
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-gray-600">
                as of {data ? dayjs(data.decision_date).format('YYYY-MM-DD') : '—'}
              </span>
              <button
                onClick={handleRefresh}
                className="text-xs bg-gray-800 hover:bg-gray-700 text-gray-300 px-3 py-1.5 rounded-lg transition-colors"
              >
                刷新数据
              </button>
            </div>
          </div>
          <TimeRangeFilter
            months={customStart ? null : rangeMonths}
            customStart={customStart}
            onMonths={handleMonths}
            onCustom={setCustomStart}
          />
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8">
        {isLoading && (
          <div className="flex items-center justify-center h-64 text-gray-600 text-sm">
            加载中…
          </div>
        )}
        {isError && (
          <div className="rounded-xl bg-red-950/30 border border-red-800 p-6 text-red-400 text-sm">
            数据加载失败。请确认后端已运行。
          </div>
        )}
        {data && (
          <>
            <div className="mb-6">
              <SummaryBar
                drag={data.drag_count}
                favorable={data.favorable_count}
                neutral={data.neutral_count}
                unknown={data.unknown_count}
                deteriorating={data.deteriorating_count}
              />
            </div>
            {vuln && (
              <div className="mb-8">
                <VulnerabilityPanel data={vuln} deteriorating_count={data.deteriorating_count} />
              </div>
            )}
            <Section title="▲ 结构拖累" color="text-red-400"    dims={dragDims}    chartStart={chartStart ?? undefined} />
            <Section title="▼ 结构利好" color="text-green-400"  dims={goodDims}    chartStart={chartStart ?? undefined} />
            <Section title="◼ 中性"     color="text-yellow-400" dims={neutralDims} chartStart={chartStart ?? undefined} />
            <Section title="— 数据不足" color="text-gray-500"   dims={otherDims}   chartStart={chartStart ?? undefined} />
          </>
        )}
      </main>
    </div>
  )
}
