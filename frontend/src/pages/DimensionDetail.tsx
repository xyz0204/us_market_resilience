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

interface DimMeta {
  source: string
  formula: string
  highMeans: string
  lowMeans: string
  note?: string
}

const DIM_META: Record<string, DimMeta> = {
  interest_rate_policy: {
    source: 'FRED · DGS2（美国2年期国债收益率）',
    formula: '直接使用市场收益率，月末值，单位 %',
    highMeans: '货币政策紧缩，短端融资成本高。股票估值承压，企业再融资难度上升，风险资产整体拖累。',
    lowMeans: '政策宽松，低利率环境对风险资产估值构成支撑，资金成本低。',
  },
  duration_supply: {
    source: 'FRED · THREEFYTP10（纽约联储 ACM 久期溢价模型）',
    formula: '持有10年期国债相比滚动持有短债的额外回报要求，单位 %',
    highMeans: '市场要求更高的久期补偿——政府发长债成本上升，债市吸走更多资金，与风险资产形成竞争。',
    lowMeans: '投资者愿意以较低溢价持有长久期债，长端供给压力小，资金争夺强度低。',
    note: '注意方向：数值越低，债市吸引力越小，对股市越中性/利好；数值上升则债市竞争压力加大。',
  },
  liquidity: {
    source: 'FRED · WALCL（美联储总资产）- WTREGEN（财政部TGA账户）- RRPTTLD（隔夜逆回购）',
    formula: 'NET_LIQUIDITY = WALCL − WTREGEN − RRPTTLD\nNET_LIQ_YOY = (当月净流动性 / 12个月前 − 1) × 100',
    highMeans: '流动性同比扩张——美联储在净注水（QE 或缩表放缓），金融系统可用资金增加，风险资产受益。',
    lowMeans: '流动性同比收缩——美联储在净抽水（QT），货币乘数下降，市场缓冲垫变薄。',
    note: '使用 YoY 变化率而非绝对值，消除经济体量增长带来的长期上升趋势，真实衡量Fed在注水还是抽水。',
  },
  volatility_structure: {
    source: 'FRED · BAMLH0A0HYM2（ICE BofA 美国高收益债 OAS）',
    formula: '高收益债相对同期限国债的期权调整利差，单位 bps（1% = 100 bps）',
    highMeans: '信用市场承压，投资者要求更高风险补偿。通常伴随流动性收紧、违约预期上升，风险资产整体拖累。',
    lowMeans: '信用环境宽松，市场风险偏好高，资金向高风险资产流入，对股市结构支撑。',
  },
  inflation: {
    source: 'FRED · CPILFESL（核心CPI，剔除食品和能源）',
    formula: 'INFLATION_INDEX = 核心CPI 同比% − 2.0\n历史排名仅使用 2000年1月后的数据（互联网时代起）',
    highMeans: '通胀显著超出 Fed 2% 目标——货币政策被迫维持紧缩，压制估值，拖累韧性。',
    lowMeans: '通胀接近或低于目标——Fed 有降息空间，货币政策弹性大，市场环境宽松。',
    note: '历史窗口限定为 2000 年后：互联网+全球化时代通胀中枢已系统性下移，与工业时代（1960-1990）高通胀数据不可类比。',
  },
}

function DimExplainer({ dimId }: { dimId: string }) {
  const m = DIM_META[dimId]
  if (!m) return null
  return (
    <div className="mt-6 bg-gray-900 rounded-xl border border-gray-800 p-6 space-y-5">
      <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">
        指标说明
      </h2>

      <div className="space-y-1">
        <div className="text-xs text-gray-500 uppercase tracking-wide">数据来源</div>
        <div className="text-sm text-gray-300">{m.source}</div>
      </div>

      <div className="space-y-1">
        <div className="text-xs text-gray-500 uppercase tracking-wide">计算方式</div>
        <pre className="text-sm text-gray-300 font-mono bg-gray-950 rounded-lg px-4 py-3 whitespace-pre-wrap leading-relaxed">
          {m.formula}
        </pre>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-lg bg-red-950/20 border border-red-900/40 p-4">
          <div className="text-xs text-red-400 font-semibold mb-1">数值偏高时</div>
          <div className="text-sm text-gray-300 leading-relaxed">{m.highMeans}</div>
        </div>
        <div className="rounded-lg bg-green-950/20 border border-green-900/40 p-4">
          <div className="text-xs text-green-400 font-semibold mb-1">数值偏低时</div>
          <div className="text-sm text-gray-300 leading-relaxed">{m.lowMeans}</div>
        </div>
      </div>

      {m.note && (
        <div className="rounded-lg bg-yellow-950/20 border border-yellow-900/30 px-4 py-3 text-xs text-yellow-400 leading-relaxed">
          {m.note}
        </div>
      )}
    </div>
  )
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

        {id && DIM_META[id] && (
          <DimExplainer dimId={id} />
        )}
      </main>
    </div>
  )
}
