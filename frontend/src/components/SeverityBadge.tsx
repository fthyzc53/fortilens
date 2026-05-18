import { getSeverityStyle } from '../utils/severity'

interface Props {
  level?: string | null
  /** sm: tablo içi pill, md: kart başlığı / vurgu */
  size?: 'sm' | 'md'
  /** Önüne renkli nokta (canlı feed için animate-pulse) */
  dot?: boolean
  /** Türkçe label yerine ham seviye stringi göstermek için */
  raw?: boolean
  className?: string
}

export default function SeverityBadge({
  level,
  size = 'sm',
  dot = false,
  raw = false,
  className = '',
}: Props) {
  const s = getSeverityStyle(level)
  const sizing = size === 'md'
    ? 'text-xs px-2.5 py-1'
    : 'text-[10px] px-2 py-0.5'

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full font-semibold whitespace-nowrap ${s.badge} ${sizing} ${className}`}>
      {dot && (
        <span
          className={`inline-block w-1.5 h-1.5 rounded-full ${s.dot} ${s.animate ? 'animate-pulse' : ''}`}
          aria-hidden="true"
        />
      )}
      {raw && level ? level : s.label}
    </span>
  )
}
