import { useState } from 'react'
import dayjs from 'dayjs'
import clsx from 'clsx'

const RANGES = [
  { label: '1季度', months: 3  },
  { label: '1年',   months: 12 },
  { label: '5年',   months: 60 },
]

interface Props {
  months: number | null   // null = all history
  customStart: string
  onMonths: (m: number | null) => void
  onCustom: (d: string) => void
}

export function TimeRangeFilter({ months, customStart, onMonths, onCustom }: Props) {
  const isAll = months === null && !customStart
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="text-xs text-gray-500">图表范围：</span>
      {RANGES.map(r => (
        <button
          key={r.label}
          onClick={() => onMonths(r.months)}
          className={clsx(
            'text-xs px-3 py-1 rounded-full border transition-colors',
            months === r.months && !customStart
              ? 'bg-blue-600 border-blue-500 text-white'
              : 'border-gray-700 text-gray-400 hover:border-gray-500 hover:text-gray-200'
          )}
        >
          {r.label}
        </button>
      ))}
      <button
        onClick={() => onMonths(null)}
        className={clsx(
          'text-xs px-3 py-1 rounded-full border transition-colors',
          isAll
            ? 'bg-blue-600 border-blue-500 text-white'
            : 'border-gray-700 text-gray-400 hover:border-gray-500 hover:text-gray-200'
        )}
      >
        全量
      </button>
      <input
        type="date"
        value={customStart}
        max={dayjs().subtract(1, 'month').format('YYYY-MM-DD')}
        min="2003-01-01"
        onChange={e => onCustom(e.target.value)}
        className="text-xs bg-gray-900 border border-gray-700 text-gray-300 rounded px-2 py-1 focus:outline-none focus:border-blue-500"
      />
    </div>
  )
}

export function useTimeRange(defaultMonths: number | null = 12) {
  const [rangeMonths, setRangeMonths] = useState<number | null>(defaultMonths)
  const [customStart, setCustomStart] = useState('')

  // null months = no start filter (full history)
  const chartStart = customStart
    ? customStart
    : rangeMonths !== null
    ? dayjs().subtract(rangeMonths, 'month').format('YYYY-MM-DD')
    : undefined

  const handleMonths = (m: number | null) => {
    setCustomStart('')
    setRangeMonths(m)
  }

  return {
    rangeMonths: customStart ? -1 : rangeMonths,  // -1 = custom date active
    customStart,
    chartStart,
    handleMonths,
    setCustomStart,
  }
}
