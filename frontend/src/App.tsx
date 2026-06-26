import { Routes, Route, Link } from 'react-router-dom'
import { Dashboard } from './pages/Dashboard'
import { DimensionDetail } from './pages/DimensionDetail'
import { HistoricalMatcher } from './pages/HistoricalMatcher'

export default function App() {
  return (
    <>
      {/* Bottom nav for secondary pages */}
      <nav className="fixed bottom-0 left-0 right-0 bg-gray-900 border-t border-gray-800 z-20 flex justify-center gap-8 py-2 text-xs text-gray-500">
        <Link to="/" className="hover:text-gray-300 transition-colors">仪表盘</Link>
        <Link to="/matches" className="hover:text-gray-300 transition-colors">历史匹配</Link>
      </nav>

      <div className="pb-10">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/dimension/:id" element={<DimensionDetail />} />
          <Route path="/matches" element={<HistoricalMatcher />} />
        </Routes>
      </div>
    </>
  )
}
