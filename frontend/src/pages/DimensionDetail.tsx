import { useParams, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import { TimeSeriesChart } from '../components/TimeSeriesChart'
import { RankBar } from '../components/RankBar'
import { TimeRangeFilter, useTimeRange } from '../components/TimeRangeFilter'

const DIM_LABELS: Record<string, { zh: string; en: string; unit: string }> = {
  interest_rate_policy: { zh: '利率/政策',   en: 'Interest Rate / Policy',  unit: 'percent'  },
  duration_supply:      { zh: '久期供给',    en: 'Duration Supply',         unit: 'percent'  },
  liquidity:            { zh: '流动性',      en: 'Liquidity',               unit: '% YoY'    },
  primary_supply:       { zh: '一级市场供给', en: 'Primary Market Supply',   unit: 'bn USD'   },
  volatility_structure: { zh: '风险溢价',    en: 'Risk Premium / HY Spread',unit: 'bps'      },
  inflation:            { zh: '通胀',        en: 'Inflation',               unit: 'pp vs 2%' },
}

export function DimensionDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const { rangeMonths, customStart, chartStart, handleMonths, setCustomStart } = useTimeRange(12)

  const meta = id ? DIM_LABELS[id] : null

  const { data: history, isLoading } = useQuery({
    queryKey: ['dimension-history', id, chartStart ?? 'all'],
    queryFn: () => api.getDimensionHistory(id!, chartStart),
    enabled: !!id && id !== 'primary_supply',
  })

  const { data: snapshot } = useQuery({
    queryKey: ['snapshot'],
    queryFn: () => api.getSnapshot(),
  })

  const currentDim = snapshot?.dimensions.find(d => d.dimension_id === id)

  if (!meta) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center text-gray-600">
        维度不存在
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-950">
      <header className="border-b border-gray-800 bg-gray-950/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-6 py-4">
          <div className="flex items-center gap-4 mb-3">
            <button
              onClick={() => navigate('/')}
              className="text-gray-500 hover:text-gray-300 transition-colors text-sm"
            >
              ← 返回
            </button>
            <div>
              <h1 className="text-lg font-bold text-gray-100">{meta.zh}</h1>
              <p className="text-xs text-gray-500">{meta.en}</p>
            </div>
          </div>
          <TimeRangeFilter
            months={rangeMonths}
            customStart={customStart}
            onMonths={handleMonths}
            onCustom={setCustomStart}
          />
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8">
        {currentDim && (
          <div className="mb-8 bg-gray-900 rounded-xl border border-gray-800 p-6">
            <div className="flex items-start gap-6">
              <div className="flex-1">
                <div className="text-3xl font-mono font-bold text-gray-100 mb-1">
                  {currentDim.rank_result.current_value !== null
                    ? currentDim.rank_result.current_value.toFixed(3)
                    : '—'}
                  <span className="text-base text-gray-500 ml-2">{meta.unit}</span>
                </div>
                <div className="text-sm text-gray-500 mb-4">
                  {currentDim.is_drag === true  && '指向拖累韧性'}
                  {currentDim.is_drag === false && '支撑韧性'}
                  {currentDim.is_drag === null  && (currentDim.rank_result.sentinel ?? '中性')}
                </div>
                <RankBar percentile={currentDim.rank_result.percentile} />
                <div className="text-xs text-gray-600 mt-2">
                  使用 {currentDim.rank_result.history_count} 个历史月份计算排名
                </div>
              </div>
              {currentDim.trend && currentDim.trend.delta_pct !== null && (
                <div className={
                  currentDim.trend_deteriorating === true  ? 'text-orange-400' :
                  currentDim.trend_deteriorating === false ? 'text-green-400'  : 'text-gray-500'
                }>
                  <div className="text-2xl font-bold">
                    {currentDim.trend_deteriorating === true  ? '▲' :
                     currentDim.trend_deteriorating === false ? '▼' : '—'}
                  </div>
                  <div className="text-xs mt-1">
                    {currentDim.trend.delta_pct >= 0 ? '+' : ''}{currentDim.trend.delta_pct.toFixed(1)}pp
                  </div>
                  <div className="text-xs text-gray-600">3月趋势</div>
                </div>
              )}
            </div>
            {currentDim.stale_warning && (
              <div className="mt-4 rounded-lg bg-yellow-950/30 border border-yellow-800 p-3 text-yellow-400 text-sm">
                ⚠ 该维度可能进入历史未见的新水平区间，PIT排名参考意义下降
              </div>
            )}
          </div>
        )}

        <div className="bg-gray-900 rounded-xl border border-gray-800 p-6">
          <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-6">
            历史走势与分位排名
          </h2>
          {id === 'primary_supply' ? (
            <div className="text-gray-600 text-sm py-12 text-center">
              一级市场供给数据尚未接入
            </div>
          ) : isLoading ? (
            <div className="text-gray-600 text-sm py-12 text-center">加载中…</div>
          ) : (
            <TimeSeriesChart
              data={history ?? []}
              unit={meta.unit}
              labelZh={meta.zh}
            />
          )}
        </div>
      </main>
    </div>
  )
}
