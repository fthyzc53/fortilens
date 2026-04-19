import { useEffect, useRef, useState } from 'react'
import { Activity, AlertTriangle, Shield, Wifi, WifiOff, Eye, X } from 'lucide-react'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'
import { useAuthStore } from '../store/authStore'

type Severity = 'critical' | 'high' | 'medium' | 'low'
type ActiveFilter = null | 'all' | 'high'

interface Anomaly {
  timestamp: string
  device_id: string
  anomaly_type: string
  severity: Severity
  src_ip: string
  dst_ip?: string
  dst_port?: number
  user?: string
  src_name?: string
  detail: string
  score: number
}

interface Stats {
  logs_per_min: number
  logs_last_hour: number
  blocked_last_hour: number
  anomalies_last_hour: number
  high_anomalies: number
}

const TYPE_LABEL: Record<string, string> = {
  port_scan:      'Port Taraması',
  brute_force:    'Kaba Kuvvet',
  flood:          'Bağlantı Taşması',
  data_exfil:     'Veri Sızıntısı',
  new_device:     'Yeni Cihaz',
  wan_saturation: 'WAN Saturasyonu',
}

const SEV_STYLE: Record<Severity, { bg: string; text: string; dot: string; badge: string }> = {
  critical: { bg: 'bg-orange-50 border-orange-200',       text: 'text-[#C93E1C]',    dot: 'bg-[#E94B26]',    badge: 'bg-orange-50 text-[#C93E1C]' },
  high:     { bg: 'bg-orange-50 border-orange-200',  text: 'text-orange-700', dot: 'bg-orange-500', badge: 'bg-orange-100 text-orange-700' },
  medium:   { bg: 'bg-yellow-50 border-yellow-200',  text: 'text-yellow-700', dot: 'bg-yellow-400', badge: 'bg-yellow-100 text-yellow-700' },
  low:      { bg: 'bg-slate-50 border-slate-200',   text: 'text-slate-600', dot: 'bg-slate-300',  badge: 'bg-slate-100 text-slate-600' },
}

const SEV_LABEL: Record<Severity, string> = {
  critical: 'Kritik', high: 'Yüksek', medium: 'Orta', low: 'Düşük',
}

function fmtTime(ts: string) {
  return new Date(ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export default function LiveDashboard() {
  const { selectedDevice } = useDeviceStore()
  const { accessToken }    = useAuthStore()

  const [stats, setStats]           = useState<Stats | null>(null)
  const [anomalies, setAnomalies]   = useState<Anomaly[]>([])
  const [connected, setConnected]   = useState(false)
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null)
  const [hours, setHours]           = useState(24)
  const [newIds, setNewIds]         = useState<Set<string>>(new Set())
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>(null)

  const esRef    = useRef<EventSource | null>(null)
  const seenTs   = useRef<Set<string>>(new Set())
  const feedRef  = useRef<HTMLDivElement>(null)

  // Geçmiş anomalileri yükle
  useEffect(() => {
    api.get('/live/anomalies', {
      params: { hours, ...(selectedDevice ? { device_id: selectedDevice } : {}) }
    }).then(r => setAnomalies(r.data))
  }, [selectedDevice, hours])

  // SSE bağlantısı
  useEffect(() => {
    if (!accessToken) return

    const connect = () => {
      const params = new URLSearchParams({ token: accessToken })
      if (selectedDevice) params.set('device_id', selectedDevice)
      const url = `/api/live/stream?${params}`

      const es = new EventSource(url)
      esRef.current = es

      es.addEventListener('stats', (e) => {
        try {
          setStats(JSON.parse(e.data))
          setLastUpdate(new Date())
          setConnected(true)
        } catch {}
      })

      es.addEventListener('anomaly', (e) => {
        try {
          const anom: Anomaly = JSON.parse(e.data)
          const key = `${anom.timestamp}:${anom.src_ip}:${anom.anomaly_type}`
          if (seenTs.current.has(key)) return
          seenTs.current.add(key)

          setAnomalies(prev => [anom, ...prev].slice(0, 100))
          setNewIds(prev => new Set(prev).add(key))
          setTimeout(() => setNewIds(prev => { const s = new Set(prev); s.delete(key); return s }), 3000)
        } catch {}
      })

      es.onerror = () => {
        setConnected(false)
        es.close()
        setTimeout(connect, 5000)
      }
    }

    connect()
    return () => { esRef.current?.close() }
  }, [accessToken, selectedDevice])

  const fmt = (n: number) => (n || 0).toLocaleString('tr-TR')
  const sev = stats?.high_anomalies ?? 0
  const anomCount = stats?.anomalies_last_hour ?? 0

  // Kart tıklama: filtreyi değiştir + feed'e kaydır
  const handleCardClick = (filter: ActiveFilter) => {
    const next = activeFilter === filter ? null : filter
    setActiveFilter(next)
    if (next !== null) {
      setTimeout(() => feedRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100)
    }
  }

  // Görüntülenecek anomaliler
  const visibleAnomalies = activeFilter === 'high'
    ? anomalies.filter(a => a.severity === 'critical' || a.severity === 'high')
    : anomalies

  const filterLabel = activeFilter === 'high' ? 'Kritik + Yüksek' : activeFilter === 'all' ? 'Tüm Anomaliler' : null

  return (
    <div className="space-y-4">
      {/* Başlık */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-bold text-ink-100">Canlı İzleme</h2>
          <span className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-medium ${
            connected ? 'bg-emerald-500/10 text-emerald-600' : 'bg-blue-50 text-accent'
          }`}>
            {connected
              ? <><Wifi size={11} /> Bağlı</>
              : <><WifiOff size={11} /> Bağlantı kesik</>}
          </span>
          {lastUpdate && (
            <span className="text-xs text-ink-400">
              Son güncelleme: {lastUpdate.toLocaleTimeString('tr-TR')}
            </span>
          )}
        </div>
        <select value={hours} onChange={e => setHours(+e.target.value)}
          className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 shadow-sm">
          <option value={1}>Son 1 saat</option>
          <option value={6}>Son 6 saat</option>
          <option value={24}>Son 24 saat</option>
          <option value={72}>Son 3 gün</option>
        </select>
      </div>

      {/* Canlı istatistik kartları */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {/* Log/Dakika */}
        <div className="bg-surface-1 border border-slate-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-1">
            <Activity size={14} className="text-accent" />
            <span className="text-xs text-ink-300">Log/Dakika</span>
          </div>
          <p className="text-2xl font-bold text-ink-100">{fmt(stats?.logs_per_min ?? 0)}</p>
          <p className="text-xs text-ink-400 mt-0.5">son 5 dk ortalaması</p>
        </div>

        {/* Son 1 Saat */}
        <div className="bg-surface-1 border border-slate-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-1">
            <Eye size={14} className="text-ink-300" />
            <span className="text-xs text-ink-300">Son 1 Saat</span>
          </div>
          <p className="text-2xl font-bold text-ink-100">{fmt(stats?.logs_last_hour ?? 0)}</p>
          <p className="text-xs text-ink-400 mt-0.5">toplam bağlantı</p>
        </div>

        {/* Engellenen */}
        <div className="bg-surface-1 border border-blue-100 rounded-xl p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-1">
            <Shield size={14} className="text-accent" />
            <span className="text-xs text-ink-300">Engellenen</span>
          </div>
          <p className="text-2xl font-bold text-accent">{fmt(stats?.blocked_last_hour ?? 0)}</p>
          <p className="text-xs text-ink-400 mt-0.5">son 1 saat</p>
        </div>

        {/* Anomali — tıklanabilir */}
        <button
          onClick={() => handleCardClick('all')}
          className={`text-left border rounded-xl p-4 shadow-sm transition-all duration-200 focus:outline-none ${
            anomCount > 0 ? 'bg-orange-50 border-orange-200' : 'bg-surface-1 border-slate-200'
          } ${
            activeFilter === 'all'
              ? 'ring-2 ring-orange-400 shadow-md'
              : 'hover:shadow-md hover:scale-[1.01]'
          }`}>
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle size={14} className={anomCount > 0 ? 'text-orange-500' : 'text-ink-400'} />
            <span className="text-xs text-ink-300">Anomali</span>
            {activeFilter === 'all' && (
              <span className="ml-auto text-[10px] bg-orange-200 text-orange-700 px-1.5 py-0.5 rounded-full font-semibold">Aktif</span>
            )}
          </div>
          <p className={`text-2xl font-bold ${anomCount > 0 ? 'text-orange-600' : 'text-ink-100'}`}>
            {fmt(anomCount)}
          </p>
          <p className="text-xs text-ink-400 mt-0.5">
            {activeFilter === 'all' ? 'listeye git ↓' : 'tümünü göster'}
          </p>
        </button>

        {/* Yüksek Öncelik — tıklanabilir */}
        <button
          onClick={() => handleCardClick('high')}
          className={`text-left border rounded-xl p-4 shadow-sm transition-all duration-200 focus:outline-none ${
            sev > 0 ? 'bg-orange-50 border-orange-200' : 'bg-surface-1 border-slate-200'
          } ${
            activeFilter === 'high'
              ? 'ring-2 ring-[#0060A8] shadow-md'
              : 'hover:shadow-md hover:scale-[1.01]'
          }`}>
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle size={14} className={sev > 0 ? (activeFilter === 'high' ? 'text-accent' : 'text-accent animate-pulse') : 'text-ink-400'} />
            <span className="text-xs text-ink-300">Yüksek Öncelik</span>
            {activeFilter === 'high' && (
              <span className="ml-auto text-[10px] bg-orange-100 text-[#C93E1C] px-1.5 py-0.5 rounded-full font-semibold">Aktif</span>
            )}
          </div>
          <p className={`text-2xl font-bold ${sev > 0 ? 'text-accent' : 'text-ink-100'}`}>{fmt(sev)}</p>
          <p className="text-xs text-ink-400 mt-0.5">
            {activeFilter === 'high' ? 'listeye git ↓' : 'kritik + high'}
          </p>
        </button>
      </div>

      {/* Anomali akışı */}
      <div ref={feedRef} className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <AlertTriangle size={15} className="text-orange-500" />
            <span className="font-semibold text-sm text-ink-200">Anomali Akışı</span>
            {anomalies.length > 0 && (
              <span className="text-xs bg-slate-100 text-ink-300 px-2 py-0.5 rounded-full">
                {visibleAnomalies.length} / {anomalies.length} kayıt
              </span>
            )}
            {/* Aktif filtre badge */}
            {filterLabel && (
              <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${
                activeFilter === 'high' ? 'bg-orange-50 text-[#C93E1C]' : 'bg-orange-100 text-orange-700'
              }`}>
                {filterLabel}
                <button
                  onClick={() => setActiveFilter(null)}
                  className="ml-0.5 hover:opacity-70 transition-opacity"
                  title="Filtreyi kaldır">
                  <X size={11} />
                </button>
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {activeFilter && (
              <button
                onClick={() => setActiveFilter(null)}
                className="text-xs text-ink-400 hover:text-ink-300 transition-colors">
                Filtreyi kaldır
              </button>
            )}
            {connected && (
              <span className="flex items-center gap-1 text-xs text-green-600">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse inline-block" />
                Canlı
              </span>
            )}
          </div>
        </div>

        <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
          {visibleAnomalies.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <Shield size={32} className="mx-auto text-ink-500 mb-3" />
              {activeFilter === 'high' ? (
                <>
                  <p className="text-ink-400 text-sm">Kritik veya yüksek öncelikli anomali yok</p>
                  <p className="text-ink-500 text-xs mt-1">
                    {anomalies.length > 0 ? `${anomalies.length} düşük/orta öncelikli kayıt mevcut` : `Sistem ${hours} saattir izleniyor`}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-ink-400 text-sm">Anomali tespit edilmedi</p>
                  <p className="text-ink-500 text-xs mt-1">Sistem {hours} saattir izleniyor</p>
                </>
              )}
            </div>
          ) : visibleAnomalies.map((a, i) => {
            const key = `${a.timestamp}:${a.src_ip}:${a.anomaly_type}`
            const s = SEV_STYLE[a.severity] || SEV_STYLE.low
            const isNew = newIds.has(key)
            return (
              <div key={i}
                className={`px-4 py-3 flex items-start gap-3 transition-all duration-500 ${
                  isNew ? 'bg-yellow-50' : 'hover:bg-slate-50'
                }`}>
                {/* Severity dot */}
                <div className="mt-1.5 flex-shrink-0">
                  <span className={`block w-2.5 h-2.5 rounded-full ${s.dot} ${a.severity === 'critical' ? 'animate-pulse' : ''}`} />
                </div>

                {/* İçerik */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-semibold border ${s.bg} ${s.text}`}>
                      {TYPE_LABEL[a.anomaly_type] || a.anomaly_type}
                    </span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${s.badge}`}>
                      {SEV_LABEL[a.severity] || a.severity}
                    </span>
                    {a.device_id && (
                      <span className="text-xs text-ink-400 bg-slate-100 px-2 py-0.5 rounded-full">{a.device_id}</span>
                    )}
                    {isNew && (
                      <span className="text-xs text-yellow-600 font-semibold">YENİ</span>
                    )}
                  </div>
                  <p className="text-sm text-ink-200 mt-1">{a.detail}</p>
                  <div className="flex items-center gap-3 mt-1 text-xs text-ink-400 flex-wrap">
                    <span className="font-mono">{a.src_ip}</span>
                    {a.user && <span>· {a.user}</span>}
                    {a.src_name && <span>· {a.src_name}</span>}
                    {a.dst_ip && <span>→ {a.dst_ip}{a.dst_port ? ':' + a.dst_port : ''}</span>}
                  </div>
                </div>

                {/* Skor + zaman */}
                <div className="flex-shrink-0 text-right">
                  <div className={`text-sm font-bold ${s.text}`}>{a.score}</div>
                  <div className="text-[10px] text-ink-400">skor</div>
                  <div className="text-[10px] text-ink-400 mt-1">{fmtTime(a.timestamp)}</div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
