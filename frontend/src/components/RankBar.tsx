interface Props {
  percentile: number | null
}

export function RankBar({ percentile }: Props) {
  if (percentile === null) {
    return (
      <div className="w-full h-2 bg-gray-800 rounded-full">
        <div className="text-xs text-gray-600 mt-1">N/A</div>
      </div>
    )
  }

  const pct = Math.round(percentile)

  return (
    <div>
      <div className="relative w-full h-2 bg-gray-800 rounded-full overflow-hidden">
        <div
          className="absolute left-0 top-0 h-full rounded-full transition-all duration-500 bg-blue-500/60"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex justify-between text-xs text-gray-600 mt-0.5">
        <span>0</span>
        <span className="text-gray-400 font-medium">{pct}th pct</span>
        <span>100</span>
      </div>
    </div>
  )
}
