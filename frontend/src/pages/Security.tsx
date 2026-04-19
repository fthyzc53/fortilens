import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'
import { fmtDate } from '../utils/fmt'
import { exportSecurityReport } from '../utils/exportPdf'
import DateFilter, { DateParams } from '../components/DateFilter'

const SEVERITY_STYLE: Record<string, { text: string; bg: string }> = {
  critical: { text: 'text-[#C93E1C]', bg: 'bg-orange-100' },
  high:     { text: 'text-orange-700', bg: 'bg-orange-100' },
  medium:   { text: 'text-yellow-700', bg: 'bg-yellow-100' },
  low:      { text: 'text-ink-300', bg: 'bg-slate-100' },
  info:     { text: 'text-ink-300', bg: 'bg-slate-100' },
}

export default function Security() {
  const { selectedDevice } = useDeviceStore()
  const [threats, setThreats] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [severity, setSeverity] = useState('')
  const [dateP, setDateP] = useState<DateParams>({ date: new Date().toISOString().slice(0, 10), hours: 24 })
  const [page, setPage] = useState(0)
  const limit = 50

  useEffect(() => { setPage(0) }, [selectedDevice, severity, dateP])

  useEffect(() => {
    api.get('/security/threats', {
      params: { ...(selectedDevice ? { device_id: selectedDevice } : {}), hours: dateP.hours, ...(dateP.date ? { date: dateP.date } : {}), severity: severity || undefined, limit, offset: page * limit }
    }).then(r => { setThreats(r.data.data); setTotal(r.data.total) })
  }, [selectedDevice, dateP, severity, page])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="text-xl font-bold text-ink-100">Güvenlik Tehditleri</h2>
        <div className="flex gap-2">
          <button
            onClick={() => {
              const summary = {
                total,
                critical: threats.filter(t => t.severity === 'critical').length,
                high: threats.filter(t => t.severity === 'high').length,
                medium: threats.filter(t => t.severity === 'medium').length,
              }
              exportSecurityReport(threats, summary, dateP.hours, selectedDevice)
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white rounded-lg transition-colors"
            style={{ backgroundColor: '#EF4444' }}>
            <Download size={14} /> PDF İndir
          </button>
          <DateFilter value={dateP} onChange={setDateP} />
          <select value={severity} onChange={e => setSeverity(e.target.value)}
            className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-accent">
            <option value=''>Tüm Seviyeler</option>
            {['critical', 'high', 'medium', 'low', 'info'].map(s => (
              <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-surface-1 border-b border-slate-200">
            <tr>
              {['Zaman', 'Cihaz', 'Seviye', 'Aksiyon', 'Kaynak IP', 'Kullanıcı', 'Tehdit', 'Uygulama'].map(h => (
                <th key={h} className="px-4 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {threats.map((t, i) => {
              const sty = SEVERITY_STYLE[t.severity] || SEVERITY_STYLE.info
              return (
                <tr key={i} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-2.5 text-ink-400 text-xs whitespace-nowrap">{fmtDate(t.timestamp)}</td>
                  <td className="px-4 py-2.5 text-ink-300">{t.device_id}</td>
                  <td className="px-4 py-2.5">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${sty.text} ${sty.bg}`}>
                      {t.severity}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-ink-300">{t.action}</td>
                  <td className="px-4 py-2.5 text-ink-200 font-mono text-xs">{t.src_ip}</td>
                  <td className="px-4 py-2.5 text-ink-300">{t.user || '-'}</td>
                  <td className="px-4 py-2.5 text-ink-300 max-w-xs truncate">{t.threat || '-'}</td>
                  <td className="px-4 py-2.5 text-ink-300">{t.app || '-'}</td>
                </tr>
              )
            })}
            {threats.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-ink-400 text-sm">Tehdit bulunamadı</td></tr>
            )}
          </tbody>
        </table>
        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between bg-surface-1">
          <span className="text-xs text-ink-300">Toplam: {total.toLocaleString()} tehdit</span>
          <div className="flex gap-2">
            <button disabled={page === 0} onClick={() => setPage(p => p - 1)}
              className="px-3 py-1 text-xs bg-surface-1 border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-50 transition-colors">← Önceki</button>
            <button disabled={(page + 1) * limit >= total} onClick={() => setPage(p => p + 1)}
              className="px-3 py-1 text-xs bg-surface-1 border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-50 transition-colors">Sonraki →</button>
          </div>
        </div>
      </div>
    </div>
  )
}
