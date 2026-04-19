import { useState } from 'react'
import { Calendar } from 'lucide-react'

export interface DateParams {
  date?: string   // YYYY-MM-DD — belirli bir gün
  hours: number   // date yoksa son N saat
}

interface Props {
  value: DateParams
  onChange: (p: DateParams) => void
  className?: string
}

const today = () => new Date().toISOString().slice(0, 10)
const yesterday = () => {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return d.toISOString().slice(0, 10)
}

type Preset = 'today' | 'yesterday' | '6h' | '24h' | '7d' | '30d' | 'custom'

function dateParamsToPreset(p: DateParams): Preset {
  if (p.date === today()) return 'today'
  if (p.date === yesterday()) return 'yesterday'
  if (!p.date && p.hours === 6) return '6h'
  if (!p.date && p.hours === 24) return '24h'
  if (!p.date && p.hours === 168) return '7d'
  if (!p.date && p.hours === 720) return '30d'
  return 'custom'
}

export default function DateFilter({ value, onChange, className = '' }: Props) {
  const [customDate, setCustomDate] = useState(value.date || today())
  const preset = dateParamsToPreset(value)

  function apply(p: Preset, cd?: string) {
    switch (p) {
      case 'today':     return onChange({ date: today(),     hours: 24 })
      case 'yesterday': return onChange({ date: yesterday(), hours: 24 })
      case '6h':        return onChange({ hours: 6 })
      case '24h':       return onChange({ hours: 24 })
      case '7d':        return onChange({ hours: 168 })
      case '30d':       return onChange({ hours: 720 })
      case 'custom':    return onChange({ date: cd || customDate, hours: 24 })
    }
  }

  return (
    <div className={`flex items-center gap-1.5 ${className}`}>
      <Calendar size={14} className="text-ink-400 shrink-0" />
      <select
        value={preset}
        onChange={e => {
          const v = e.target.value as Preset
          if (v !== 'custom') apply(v)
          else {
            // custom seçilince date input göster, mevcut customDate'i uygula
            apply('custom', customDate)
          }
        }}
        className="bg-slate-50 border border-slate-200 text-sm text-ink-200 rounded-lg px-2.5 py-1.5 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#DC2626]/40 cursor-pointer transition-colors"
      >
        <option value="today">Bugün</option>
        <option value="yesterday">Dün</option>
        <option value="6h">Son 6 saat</option>
        <option value="24h">Son 24 saat</option>
        <option value="7d">Son 7 gün</option>
        <option value="30d">Son 30 gün</option>
        <option value="custom">Özel tarih</option>
      </select>

      {preset === 'custom' && (
        <input
          type="date"
          value={customDate}
          max={today()}
          onChange={e => {
            setCustomDate(e.target.value)
            if (e.target.value) apply('custom', e.target.value)
          }}
          className="bg-slate-50 border border-slate-200 text-sm text-ink-200 rounded-lg px-2.5 py-1.5 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#DC2626]/40 cursor-pointer transition-colors"
        />
      )}
    </div>
  )
}
