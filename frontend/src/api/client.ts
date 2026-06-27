import axios from 'axios'

const http = axios.create({ baseURL: '/api' })

export interface RankResult {
  level: '上' | '平' | '下' | null
  percentile: number | null
  current_value: number | null
  history_count: number
  sentinel: string | null
}

export interface TrendResult {
  delta_pct: number | null
  prior_percentile: number | null
  prior_value: number | null
}

export interface DimensionSnapshot {
  dimension_id: string
  label_zh: string
  label_en: string
  unit: string
  rank_result: RankResult
  is_drag: boolean | null
  stale_warning: boolean
  trend: TrendResult | null
  trend_deteriorating: boolean | null
}

export interface SystemSnapshot {
  decision_date: string
  dimensions: DimensionSnapshot[]
  drag_count: number
  favorable_count: number
  neutral_count: number
  unknown_count: number
  absent_count: number
  deteriorating_count: number
}

export interface VulnerabilitySignal {
  series_id: string
  label_zh: string
  label_en: string
  current_value: number | null
  prior_value: number | null
  delta: number | null
  signal: 'stressed' | 'neutral' | 'loose' | 'unknown'
  interpretation: string
}

export interface VulnerabilitySnapshot {
  decision_date: string
  nfci: VulnerabilitySignal
  nfci_leverage: VulnerabilitySignal
  baa_momentum: VulnerabilitySignal
  stress_count: number
}

export interface HistoryPoint {
  month: string
  value: number | null
  percentile: number | null
  level: string | null
}

export interface HistoricalMatch {
  month: string
  state: Record<string, string | null>
}

export interface BacktestDimData {
  percentile: number | null
  value: number | null
  is_drag: boolean | null
}

export interface BacktestRow {
  month: string
  dims: Record<string, BacktestDimData>
}

export interface BacktestResult {
  event_month: string
  rows: BacktestRow[]
  dim_order: string[]
  dim_labels: Record<string, string>
}

export const api = {
  getSnapshot: (date?: string) =>
    http.get<SystemSnapshot>(date ? `/snapshot/${date}` : '/snapshot').then(r => r.data),

  getDimensionHistory: (id: string, start?: string, end?: string) =>
    http.get<HistoryPoint[]>(`/dimension/${id}/history`, {
      params: { start, end },
    }).then(r => r.data),

  getHistoricalMatches: (date: string) =>
    http.get<HistoricalMatch[]>(`/historical-matches/${date}`).then(r => r.data),

  getVulnerability: (date?: string) =>
    http.get<VulnerabilitySnapshot>(date ? `/vulnerability/${date}` : '/vulnerability').then(r => r.data),

  refresh: (force = false) =>
    http.post('/refresh', null, { params: { force } }).then(r => r.data),

  getStatus: () =>
    http.get('/status').then(r => r.data),

  getBacktest: (yearMonth: string) =>
    http.get<BacktestResult>(`/backtest/${yearMonth}`).then(r => r.data),
}
