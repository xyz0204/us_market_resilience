import { Routes, Route, Link, useLocation } from 'react-router-dom'
import { Dashboard } from './pages/Dashboard'
import { DimensionDetail } from './pages/DimensionDetail'
import { HistoricalMatcher } from './pages/HistoricalMatcher'
import { BacktestPage } from './pages/BacktestPage'

export default function App() {
  const loc = useLocation()

  return (
    <>
      <nav className="fixed bottom-0 left-0 right-0 bg-gray-900 border-t border-gray-800 z-20 flex justify-center gap-8 py-2 text-xs">
        <Link
          to="/"
          className={loc.pathname === '/' ? 'text-gray-100' : 'text-gray-500 hover:text-gray-300 transition-colors'}
        >
          仪表盘
        </Link>
        <Link
          to="/backtest"
          className={loc.pathname === '/backtest' ? 'text-gray-100' : 'text-gray-500 hover:text-gray-300 transition-colors'}
        >
          历史复盘
        </Link>
        <Link
          to="/matches"
          className={loc.pathname === '/matches' ? 'text-gray-100' : 'text-gray-500 hover:text-gray-300 transition-colors'}
        >
          历史匹配
        </Link>
      </nav>

      <div className="pb-10">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/dimension/:id" element={<DimensionDetail />} />
          <Route path="/backtest" element={<BacktestPage />} />
          <Route path="/matches" element={<HistoricalMatcher />} />
        </Routes>
      </div>
    </>
  )
}
