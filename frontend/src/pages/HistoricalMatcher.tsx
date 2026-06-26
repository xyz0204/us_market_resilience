import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'

const LEVEL_STYLE: Record<string, string> = {
  '上': 'bg-red-900/50 text-red-300 border border-red-800',
  '平': 'bg-yellow-900/50 text-yellow-300 border border-yellow-800',
  '下': 'bg-green-900/50 text-green-300 border border-green-800',
}

const DIM_ORDER = [
  'interest_rate_policy', 'duration_supply', 'liquidity',
  'primary_supply', 'volatility_structure', 'inflation',
]
const DIM_LABELS: Record<string, string> = {
  interest_rate_policy: '利率', duration_supply: '久期',
  liquidity: '流动性', primary_supply: '一级供给',
  volatility_structure: '波动率', inflation: '通胀',
}

export function HistoricalMatcher() {
  const navigate = useNavigate()
  const [queryDate, setQueryDate] = useState(
    new Date().toISOString().slice(0, 10)
  )
  const [submitted, setSubmitted] = useState<string | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['matches', submitted],
    queryFn: () => api.getHistoricalMatches(submitted!),
    enabled: !!submitted,
  })

  return (
    <div className="min-h-screen bg-gray-950">
      <header className="border-b border-gray-800 bg-gray-950/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center gap-4">
          <button
            onClick={() => navigate('/')}
            className="text-gray-500 hover:text-gray-300 transition-colors text-sm"
          >
            ← 返回
          </button>
          <div>
            <h1 className="text-lg font-bold text-gray-100">历史完全相同月份</h1>
            <p className="text-xs text-gray-500">
              逐月原样列出 · 零聚合 · 人工翻阅
            </p>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8">
        <div className="bg-gray-900 rounded-xl border border-gray-800 p-6 mb-8">
          <p className="text-sm text-gray-400 mb-4">
            查找历史上六维状态与所选日期<strong className="text-gray-200">完全相同</strong>的月份。
            系统只列出原始月份，不计算平均回撤或命中率——由您自行判断参考价值。
          </p>
          <div className="flex gap-3 items-end">
            <div>
              <label className="block text-xs text-gray-500 mb-1">查询日期</label>
              <input
                type="date"
                value={queryDate}
                onChange={e => setQueryDate(e.target.value)}
                className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-100 focus:outline-none focus:border-gray-500"
              />
            </div>
            <button
              onClick={() => setSubmitted(queryDate)}
              className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-lg text-sm transition-colors"
            >
              查询
            </button>
          </div>
        </div>

        {isLoading && (
          <div className="text-gray-600 text-sm text-center py-12">计算中，历史月份较多时需片刻…</div>
        )}

        {data && (
          <>
            <div className="text-sm text-gray-400 mb-4">
              找到 <strong className="text-gray-100">{data.length}</strong> 个完全相同的历史月份
              {data.length === 0 && '（历史上从未出现过完全相同的六维组合）'}
            </div>

            {data.length > 0 && (
              <div className="space-y-3">
                {data.map(match => (
                  <div
                    key={match.month}
                    className="bg-gray-900 rounded-xl border border-gray-800 p-4"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className="font-mono text-gray-200 font-medium">{match.month}</span>
                      <span className="text-xs text-gray-600">点击维度可跳转详情</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {DIM_ORDER.map(dimId => {
                        const level = match.state[dimId]
                        return (
                          <div key={dimId} className="text-xs flex flex-col items-center gap-1">
                            <span className="text-gray-600">{DIM_LABELS[dimId]}</span>
                            <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                              level && LEVEL_STYLE[level]
                                ? LEVEL_STYLE[level]
                                : 'bg-gray-800 text-gray-500'
                            }`}>
                              {level ?? '?'}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  )
}
