import { ReactNode } from 'react'

interface SkeletonProps {
  className?: string
  /** Birden fazla satır için kullan */
  lines?: number
  /** Yuvarlak avatar/circle için */
  circle?: boolean
}

export function Skeleton({ className = '', lines = 1, circle = false }: SkeletonProps) {
  const base = `animate-pulse bg-slate-200 ${circle ? 'rounded-full' : 'rounded'} ${className}`
  if (lines === 1) return <div className={base} aria-hidden="true" />
  return (
    <div className="space-y-2" aria-hidden="true">
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className={base} style={{ width: i === lines - 1 ? '70%' : '100%' }} />
      ))}
    </div>
  )
}

/** KPI kartı yükleniyor placeholder'ı — Dashboard.tsx KpiCard ile aynı kutu boyutunda */
export function KpiSkeleton() {
  return (
    <div className="card p-4" aria-hidden="true">
      <div className="flex items-center justify-between mb-3">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-3 w-3" circle />
      </div>
      <Skeleton className="h-8 w-24" />
      <Skeleton className="h-2.5 w-32 mt-2" />
    </div>
  )
}

/** Tablo satırları yükleniyor placeholder'ı */
export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="divide-y divide-slate-100" aria-hidden="true">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="px-4 py-3 flex items-center gap-4">
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton
              key={c}
              className="h-3"
              // İlk kolon dar, son kolon orta, ortadakiler geniş — gerçek tablo hissi
              {...{ style: { width: c === 0 ? '80px' : c === cols - 1 ? '120px' : `${20 + (c * 10)}%` } } as any}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

/** Kart sarmalayıcı: çocuk yükleniyorsa skeleton göster */
export function LoadingCard({ loading, children, fallback }: {
  loading: boolean
  children: ReactNode
  fallback?: ReactNode
}) {
  if (loading) return <>{fallback ?? <Skeleton lines={3} className="h-3" />}</>
  return <>{children}</>
}
