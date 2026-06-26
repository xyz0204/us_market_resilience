import clsx from 'clsx'

interface Props {
  level: '上' | '平' | '下' | null
  isDrag: boolean | null
  sentinel?: string | null
  large?: boolean
}

export function StatusBadge({ level, isDrag, sentinel, large }: Props) {
  const base = clsx(
    'inline-flex items-center justify-center font-bold rounded-lg',
    large ? 'w-16 h-16 text-3xl' : 'w-10 h-10 text-lg'
  )

  if (sentinel) {
    return (
      <span className={clsx(base, 'bg-gray-800 text-gray-500')}>
        —
      </span>
    )
  }

  if (level === null) {
    return <span className={clsx(base, 'bg-gray-800 text-gray-500')}>?</span>
  }

  if (level === '平') {
    return <span className={clsx(base, 'bg-neutral-light text-neutral-text')}>{level}</span>
  }

  const isRed = isDrag === true
  const isGreen = isDrag === false

  return (
    <span
      className={clsx(
        base,
        isRed && 'bg-drag-light text-drag-text',
        isGreen && 'bg-favorable-light text-favorable-text',
        !isRed && !isGreen && 'bg-gray-800 text-gray-300'
      )}
    >
      {level}
    </span>
  )
}
