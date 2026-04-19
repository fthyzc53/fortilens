import { useEffect, useState } from 'react'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'
import { Network, Clock, User, ArrowDownUp } from 'lucide-react'
import { fmtDate } from '../utils/fmt'
import DateFilter, { DateParams } from '../components/DateFilter'

function fmt(bytes: number) {
  if (!bytes) return '-'
  if (bytes > 1e9) return (bytes / 1e9).toFixed(2) + ' GB'
  if (bytes > 1e6) return (bytes / 1e6).toFixed(1) + ' MB'
  return (bytes / 1e3).toFixed(0) + ' KB'
}

function StatCard({ label, value, icon: Icon, color }: { label: string; value: string | number; icon: any; color: string }) {
  return (
    <div className="bg-surface-1 rounded-xl border border-slate-200 p-5 shadow-sm flex items-center gap-4">
      <div className="p-3 rounded-xl" style={{ backgroundColor: color + '15' }}>
        <Icon size={22} style={{ color }} />
      </div>
      <div>
        <p className="text-xs text-ink-300 uppercase tracking-wider font-medium">{label}</p>
        <p className="text-2xl font-bold text-ink-100 mt-0.5">{value}</p>
      </div>
    </div>
  )
}

const SSL_ACTIONS = new Set(['tunnel-stats', 'ssl-login-accept', 'tunnel-up', 'tunnel-down', 'ssl-tunnel-up', 'ssl-tunnel-down'])
const IPSEC_SKIP = new Set(['negotiate', 'delete_phase1_sa', 'delete_phase2_sa', 'add_phase1_sa', 'add_phase2_sa'])

function actionBadge(action: string) {
  const cls = SSL_ACTIONS.has(action)
    ? 'bg-emerald-500/10 text-emerald-600'
    : action?.includes('down') || action?.includes('close') || action?.includes('delete')
      ? 'bg-slate-100 text-ink-300'
      : 'bg-orange-50 text-[#C93E1C]'
  return <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cls}`}>{action || '-'}</span>
}

export default function VPNMonitor() {
  const { selectedDevice } = useDeviceStore()
  const [tab, setTab] = useState<'ssl' | 'all'>('ssl')
  const [sessions, setSessions] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [dateP, setDateP] = useState<DateParams>({ date: new Date().toISOString().slice(0, 10), hours: 24 })
  const [page, setPage] = useState(0)
  const limit = 200  // SSL olaylarını kaçırmamak için daha fazla çek

  // tab değişimi sayfa resetlememeli — client-side filtre
  useEffect(() => { setPage(0) }, [selectedDevice, dateP])

  useEffect(() => {
    const controller = new AbortController()
    api.get('/logs/', {
      params: {
        ...(selectedDevice ? { device_id: selectedDevice } : {}),
        log_type: 'event',
        log_subtype: 'vpn',
        hours: dateP.hours,
        ...(dateP.date ? { date: dateP.date } : {}),
        limit,
        offset: page * limit
      },
      signal: controller.signal
    }).then(r => { setSessions(r.data.data); setTotal(r.data.total) })
      .catch(() => {})  // AbortError'ı yoksay
    return () => controller.abort()
  }, [selectedDevice, dateP, page])

  // SSL VPN = kullanıcı adı olan veya bilinen SSL aksiyonları
  const sslSessions = sessions.filter(s =>
    SSL_ACTIONS.has(s.action) || (s.user && s.user !== '-' && s.user !== 'N/A')
  )
  const displaySessions = tab === 'ssl' ? sslSessions : sessions.filter(s => !IPSEC_SKIP.has(s.action))

  const uniqueUsers = new Set(sslSessions.map(s => s.user).filter(u => u && u !== 'N/A' && u !== '-')).size
  const totalBytes = sslSessions.reduce((s, l) => s + (l.sent_byte || 0) + (l.rcvd_byte || 0), 0)
  const activeSsl = sslSessions.filter(s => s.action === 'tunnel-stats' || s.action === 'tunnel-up').length

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-ink-100">VPN İzleme</h2>
        <DateFilter value={dateP} onChange={setDateP} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="SSL VPN Oturumu" value={sslSessions.length.toLocaleString()} icon={Network} color="#0060A8" />
        <StatCard label="Aktif Bağlantı" value={activeSsl} icon={Clock} color="#80BC00" />
        <StatCard label="Benzersiz Kullanıcı" value={uniqueUsers} icon={User} color="#8b5cf6" />
        <StatCard label="SSL VPN Verisi" value={fmt(totalBytes)} icon={ArrowDownUp} color="#E94B26" />
      </div>

      {/* Sekmeler */}
      <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center gap-4">
          <button onClick={() => setTab('ssl')}
            className={`text-sm font-medium pb-1 border-b-2 transition-colors ${tab === 'ssl' ? 'border-[#0060A8] text-accent' : 'border-transparent text-ink-300 hover:text-ink-200'}`}>
            SSL VPN Kullanıcıları
          </button>
          <button onClick={() => setTab('all')}
            className={`text-sm font-medium pb-1 border-b-2 transition-colors ${tab === 'all' ? 'border-[#0060A8] text-accent' : 'border-transparent text-ink-300 hover:text-ink-200'}`}>
            Tüm VPN Olayları
            <span className="ml-1.5 text-xs bg-slate-100 text-ink-300 px-1.5 py-0.5 rounded-full">{total.toLocaleString()}</span>
          </button>
        </div>

        <table className="w-full text-sm">
          <thead className="bg-surface-1 border-b border-slate-200">
            <tr>
              {['Zaman', 'Cihaz', 'Kullanıcı', 'Uzak IP', 'Tünel IP', 'Aksiyon', 'Gönderilen', 'Alınan'].map(h => (
                <th key={h} className="px-4 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {displaySessions.map((s, i) => {
              const remip = s.raw_log?.match(/remip=([0-9.]+)/)?.[1] || s.src_ip || '-'
              const tunnelip = s.raw_log?.match(/tunnelip=([0-9.]+)/)?.[1] || '-'
              const user = s.user && s.user !== 'N/A' ? s.user : null
              return (
                <tr key={i} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-2.5 text-ink-400 text-xs whitespace-nowrap">{fmtDate(s.timestamp)}</td>
                  <td className="px-4 py-2.5 text-ink-300 text-xs">{s.device_id}</td>
                  <td className="px-4 py-2.5 font-medium" style={{ color: user ? '#60A5FA' : '#94a3b8' }}>
                    {user || <span className="text-ink-500 text-xs">IPsec tüneli</span>}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-ink-200 text-xs">{remip}</td>
                  <td className="px-4 py-2.5 font-mono text-ink-300 text-xs">{tunnelip}</td>
                  <td className="px-4 py-2.5">{actionBadge(s.action)}</td>
                  <td className="px-4 py-2.5 text-ink-300">{fmt(s.sent_byte)}</td>
                  <td className="px-4 py-2.5 text-ink-300">{fmt(s.rcvd_byte)}</td>
                </tr>
              )
            })}
            {displaySessions.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-ink-400">
                {tab === 'ssl' ? 'SSL VPN oturumu bulunamadı.' : 'VPN logu bulunamadı.'}
              </td></tr>
            )}
          </tbody>
        </table>
        {sessions.length > 0 && (
          <div className="px-4 py-3 border-t border-slate-200 flex justify-end gap-2 bg-surface-1">
            <button disabled={page === 0} onClick={() => setPage(p => p - 1)}
              className="px-3 py-1 text-xs bg-surface-1 border border-slate-200 rounded-lg disabled:opacity-40">← Önceki</button>
            <button disabled={(page + 1) * limit >= total} onClick={() => setPage(p => p + 1)}
              className="px-3 py-1 text-xs bg-surface-1 border border-slate-200 rounded-lg disabled:opacity-40">Sonraki →</button>
          </div>
        )}
      </div>
    </div>
  )
}
