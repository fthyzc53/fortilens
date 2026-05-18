// Tek doğruluk kaynağı: severity → görsel stil + Türkçe label
// Daha önce Security.tsx, Logs.tsx, LiveDashboard.tsx içinde 3 ayrı map vardı,
// kritik için farklı kırmızı tonları kullanıyorlardı (#C93E1C, text-red-700, text-[#C93E1C]).

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info' | 'information'

export interface SeverityStyle {
  /** Tablo satırı / kart yumuşak arka planı */
  bg: string
  /** Metin rengi (badge/label içinde) */
  text: string
  /** Kenar rengi */
  border: string
  /** Gösterge noktası rengi (dot) */
  dot: string
  /** Hazır badge sınıfı (bg + text + border birleşik) */
  badge: string
  /** Türkçe görünür label */
  label: string
  /** Critical için pulse animasyonu */
  animate: boolean
}

const STYLES: Record<Severity, SeverityStyle> = {
  critical: {
    bg:     'bg-red-50',
    text:   'text-red-700',
    border: 'border-red-200',
    dot:    'bg-red-500',
    badge:  'bg-red-100 text-red-700 border border-red-200',
    label:  'Kritik',
    animate: true,
  },
  high: {
    bg:     'bg-orange-50',
    text:   'text-orange-700',
    border: 'border-orange-200',
    dot:    'bg-orange-500',
    badge:  'bg-orange-100 text-orange-700 border border-orange-200',
    label:  'Yüksek',
    animate: false,
  },
  medium: {
    bg:     'bg-amber-50',
    text:   'text-amber-700',
    border: 'border-amber-200',
    dot:    'bg-amber-500',
    badge:  'bg-amber-100 text-amber-700 border border-amber-200',
    label:  'Orta',
    animate: false,
  },
  low: {
    bg:     'bg-slate-50',
    text:   'text-slate-600',
    border: 'border-slate-200',
    dot:    'bg-slate-400',
    badge:  'bg-slate-100 text-slate-600 border border-slate-200',
    label:  'Düşük',
    animate: false,
  },
  info: {
    bg:     'bg-blue-50',
    text:   'text-blue-700',
    border: 'border-blue-200',
    dot:    'bg-blue-500',
    badge:  'bg-blue-100 text-blue-700 border border-blue-200',
    label:  'Bilgi',
    animate: false,
  },
  information: {
    bg:     'bg-blue-50',
    text:   'text-blue-700',
    border: 'border-blue-200',
    dot:    'bg-blue-500',
    badge:  'bg-blue-100 text-blue-700 border border-blue-200',
    label:  'Bilgi',
    animate: false,
  },
}

/**
 * Verilen severity stringinden tek noktadan görsel stil döner.
 * Bilinmeyen/boş değerler için 'info' fallback'i.
 */
export function getSeverityStyle(sev?: string | null): SeverityStyle {
  if (!sev) return STYLES.info
  const key = sev.toLowerCase() as Severity
  return STYLES[key] ?? STYLES.info
}

/** Sadece Türkçe label'a ihtiyacı olan kod için kısa yol. */
export function getSeverityLabel(sev?: string | null): string {
  return getSeverityStyle(sev).label
}
