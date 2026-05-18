import { useEffect, useState, useMemo } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { Download, Copy, FileText, Crosshair, X } from 'lucide-react'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'
import { fmtDate } from '../utils/fmt'
import { exportSecurityReport } from '../utils/exportPdf'
import DateFilter, { DateParams } from '../components/DateFilter'
import SeverityBadge from '../components/SeverityBadge'
import { TableSkeleton } from '../components/Skeleton'

interface MitreTech {
  id: string
  name: string
  tactic: string
}

interface Threat {
  timestamp: string
  device_id: string
  severity: string
  action: string
  src_ip: string
  dst_ip?: string
  user?: string
  threat?: string
  threat_level?: string
  app?: string
  hostname?: string
  utm_action?: string
  log_type?: string
  mitre?: MitreTech[]
}

const ATTACK_BASE = 'https://attack.mitre.org/techniques/'

export default function Security() {
  const navigate = useNavigate()
  const { selectedDevice } = useDeviceStore()
  const [searchParams, setSearchParams] = useSearchParams()

  const [threats, setThreats]   = useState<Threat[]>([])
  const [total, setTotal]       = useState(0)
  const [loading, setLoading]   = useState(true)
  const [techniques, setTechniques] = useState<MitreTech[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [copyToast, setCopyToast] = useState<string | null>(null)

  // URL ↔ state senkronu
  const severity   = searchParams.get('severity')   || ''
  const mitreParam = searchParams.get('mitre')      || ''

  const setUrlParam = (key: string, v: string) => {
    const next = new URLSearchParams(searchParams)
    if (v) next.set(key, v); else next.delete(key)
    setSearchParams(next, { replace: true })
  }
  const setSeverity = (v: string) => setUrlParam('severity', v)
  const setMitre    = (v: string) => setUrlParam('mitre', v)

  const [dateP, setDateP] = useState<DateParams>({
    date: searchParams.get('date') || new Date().toISOString().slice(0, 10),
    hours: Number(searchParams.get('hours')) || 24,
  })
  const [page, setPage] = useState(0)
  const limit = 50

  // dateP → URL
  useEffect(() => {
    const next = new URLSearchParams(searchParams)
    if (dateP.date)  next.set('date',  dateP.date);  else next.delete('date')
    if (dateP.hours) next.set('hours', String(dateP.hours))
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateP])

  useEffect(() => { setPage(0); setSelected(new Set()) }, [selectedDevice, severity, mitreParam, dateP])

  useEffect(() => {
    setLoading(true)
    api.get('/security/threats', {
      params: {
        ...(selectedDevice ? { device_id: selectedDevice } : {}),
        hours: dateP.hours,
        ...(dateP.date ? { date: dateP.date } : {}),
        severity: severity || undefined,
        mitre:    mitreParam || undefined,
        limit, offset: page * limit,
      }
    })
      .then(r => { setThreats(r.data.data); setTotal(r.data.total) })
      .finally(() => setLoading(false))
  }, [selectedDevice, dateP, severity, mitreParam, page])

  // MITRE technique listesi — bir kez yükle
  useEffect(() => {
    api.get('/security/mitre-techniques').then(r => setTechniques(r.data)).catch(() => {})
  }, [])

  // Row key — timestamp+src_ip+threat genelde unique
  const rowKey = (t: Threat) => `${t.timestamp}-${t.src_ip}-${t.threat || ''}`

  const allOnPageSelected = threats.length > 0 && threats.every(t => selected.has(rowKey(t)))
  const someSelected = selected.size > 0

  const toggleRow = (t: Threat) => {
    const k = rowKey(t)
    setSelected(prev => {
      const s = new Set(prev)
      if (s.has(k)) s.delete(k); else s.add(k)
      return s
    })
  }

  const toggleAll = () => {
    setSelected(prev => {
      if (allOnPageSelected) {
        // Sayfadakileri çıkar
        const s = new Set(prev)
        threats.forEach(t => s.delete(rowKey(t)))
        return s
      } else {
        const s = new Set(prev)
        threats.forEach(t => s.add(rowKey(t)))
        return s
      }
    })
  }

  // Seçili satırların referansını koru (sayfa değişse bile rowKey aynı kalır)
  const selectedThreats = useMemo(() => threats.filter(t => selected.has(rowKey(t))), [threats, selected])

  const showToast = (msg: string) => {
    setCopyToast(msg)
    setTimeout(() => setCopyToast(null), 2500)
  }

  const copyIps = async () => {
    const ips = Array.from(new Set(selectedThreats.map(t => t.src_ip).filter(Boolean)))
    if (ips.length === 0) return
    try {
      await navigator.clipboard.writeText(ips.join('\n'))
      showToast(`${ips.length} kaynak IP panoya kopyalandı`)
    } catch {
      showToast('Pano erişimi reddedildi')
    }
  }

  const goToLogs = () => {
    const ips = Array.from(new Set(selectedThreats.map(t => t.src_ip).filter(Boolean)))
    if (ips.length === 0) return
    if (ips.length === 1) {
      navigate(`/logs?src_ip=${encodeURIComponent(ips[0])}&hours=${dateP.hours}`)
    } else {
      // Çoklu: ilk IP ile aç + diğerlerini panoya
      navigator.clipboard.writeText(ips.join('\n')).catch(() => {})
      navigate(`/logs?src_ip=${encodeURIComponent(ips[0])}&hours=${dateP.hours}`)
      showToast(`${ips.length} IP panoda — ilki için Log Explorer açıldı`)
    }
  }

  const exportCsv = () => {
    const target = selectedThreats.length > 0 ? selectedThreats : threats
    if (target.length === 0) return
    const header = ['timestamp', 'device_id', 'severity', 'action', 'src_ip', 'dst_ip', 'user', 'threat', 'app', 'mitre']
    const rows = target.map(t => [
      t.timestamp, t.device_id, t.severity, t.action, t.src_ip, t.dst_ip || '',
      t.user || '', t.threat || '', t.app || '',
      (t.mitre || []).map(m => m.id).join(';'),
    ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
    const csv = [header.join(','), ...rows].join('\n')
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `fortilens-threats-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    showToast(`${target.length} satır CSV olarak indirildi`)
  }

  const techniqueById = (id: string) => techniques.find(t => t.id === id)

  return (
    <div className="space-y-4">
      {/* Toast */}
      {copyToast && (
        <div role="status" aria-live="polite"
          className="fixed top-4 right-4 z-50 bg-ink-100 text-white text-sm px-4 py-2 rounded-lg shadow-lg animate-fadeIn">
          {copyToast}
        </div>
      )}

      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink-100">Güvenlik Tehditleri</h2>
          <p className="text-xs text-ink-400 mt-0.5">
            UTM tehdit logları · MITRE ATT&CK etiketleri ile zenginleştirilmiş
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={() => {
              const summary = {
                total,
                critical: threats.filter(t => t.severity === 'critical').length,
                high:     threats.filter(t => t.severity === 'high').length,
                medium:   threats.filter(t => t.severity === 'medium').length,
              }
              exportSecurityReport(threats, summary, dateP.hours, selectedDevice)
            }}
            className="btn-primary flex items-center gap-1.5">
            <Download size={14} aria-hidden="true" /> PDF
          </button>
          <DateFilter value={dateP} onChange={setDateP} />
          <select aria-label="Severity filtresi"
            value={severity} onChange={e => setSeverity(e.target.value)}
            className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-accent">
            <option value=''>Tüm Seviyeler</option>
            {['critical', 'high', 'medium', 'low', 'info'].map(s => (
              <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
            ))}
          </select>
          <select aria-label="MITRE ATT&CK filtresi"
            value={mitreParam} onChange={e => setMitre(e.target.value)}
            className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-accent max-w-[200px]">
            <option value=''>Tüm MITRE Teknikleri</option>
            {techniques.map(t => (
              <option key={t.id} value={t.id}>{t.id} — {t.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Bulk action toolbar — sticky/inline */}
      {someSelected && (
        <div role="region" aria-label="Toplu işlem araç çubuğu"
          className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-center gap-3 flex-wrap shadow-sm">
          <span className="text-sm font-semibold text-red-700">
            {selected.size} kayıt seçildi
          </span>
          <div className="h-4 w-px bg-red-200" aria-hidden="true" />
          <button onClick={copyIps} className="btn-ghost text-xs">
            <Copy size={12} aria-hidden="true" /> IP'leri Kopyala
          </button>
          <button onClick={goToLogs} className="btn-ghost text-xs">
            <FileText size={12} aria-hidden="true" /> Log Explorer'a Git
          </button>
          <button onClick={exportCsv} className="btn-ghost text-xs">
            <Download size={12} aria-hidden="true" /> CSV İndir
          </button>
          <div className="flex-1" />
          <button onClick={() => setSelected(new Set())} className="btn-ghost text-xs text-ink-400">
            <X size={12} aria-hidden="true" /> Seçimi Temizle
          </button>
        </div>
      )}

      {/* MITRE filtre uyarısı */}
      {mitreParam && (
        <div className="text-xs bg-purple-50 border border-purple-200 text-purple-700 rounded-lg px-3 py-2 flex items-center gap-2">
          <Crosshair size={12} aria-hidden="true" />
          <span>MITRE filtresi aktif: <strong>{mitreParam}</strong>{(() => {
            const t = techniqueById(mitreParam); return t ? ` — ${t.name}` : ''
          })()} — sonuçlar sayfa içinde post-filter edilir, toplam sayı tutarsız olabilir.</span>
          <button onClick={() => setMitre('')} className="ml-auto text-purple-600 hover:text-purple-800">
            <X size={12} aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-1 border-b border-slate-200">
              <tr>
                <th scope="col" className="px-3 py-3 w-8">
                  <input type="checkbox"
                    checked={allOnPageSelected}
                    onChange={toggleAll}
                    aria-label="Sayfadaki tüm satırları seç"
                    className="rounded border-slate-300 text-accent focus:ring-accent" />
                </th>
                {['Zaman', 'Cihaz', 'Seviye', 'Aksiyon', 'Kaynak IP', 'Kullanıcı', 'Tehdit', 'MITRE', 'Uygulama'].map(h => (
                  <th key={h} scope="col" className="px-4 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && threats.length === 0 && (
                <tr><td colSpan={10} className="p-0"><TableSkeleton rows={8} cols={9} /></td></tr>
              )}
              {threats.map((t, i) => {
                const k = rowKey(t)
                const isSelected = selected.has(k)
                return (
                  <tr key={i}
                    className={`hover:bg-slate-50 transition-colors ${isSelected ? 'bg-red-50/50' : ''}`}>
                    <td className="px-3 py-2.5">
                      <input type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleRow(t)}
                        aria-label={`${t.threat || 'tehdit'} satırını seç`}
                        className="rounded border-slate-300 text-accent focus:ring-accent" />
                    </td>
                    <td className="px-4 py-2.5 text-ink-400 text-xs whitespace-nowrap">{fmtDate(t.timestamp)}</td>
                    <td className="px-4 py-2.5 text-ink-300">{t.device_id}</td>
                    <td className="px-4 py-2.5"><SeverityBadge level={t.severity} /></td>
                    <td className="px-4 py-2.5 text-ink-300">{t.action}</td>
                    <td className="px-4 py-2.5 text-ink-200 font-mono text-xs">
                      <button onClick={() => navigate(`/host/${encodeURIComponent(t.src_ip)}`)}
                        className="hover:text-accent hover:underline transition-colors">
                        {t.src_ip}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-ink-300">{t.user || '-'}</td>
                    <td className="px-4 py-2.5 text-ink-300 max-w-xs truncate" title={t.threat}>{t.threat || '-'}</td>
                    <td className="px-4 py-2.5">
                      {t.mitre && t.mitre.length > 0 ? (
                        <div className="flex items-center gap-1 flex-wrap">
                          {t.mitre.map(m => (
                            <a key={m.id}
                              href={`${ATTACK_BASE}${m.id}/`}
                              target="_blank" rel="noopener noreferrer"
                              title={`${m.name} · ${m.tactic} (MITRE'ye git)`}
                              className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200 transition-colors">
                              {m.id}
                            </a>
                          ))}
                        </div>
                      ) : <span className="text-ink-500 text-xs">—</span>}
                    </td>
                    <td className="px-4 py-2.5 text-ink-300">{t.app || '-'}</td>
                  </tr>
                )
              })}
              {!loading && threats.length === 0 && (
                <tr><td colSpan={10} className="px-4 py-8 text-center text-ink-400 text-sm">Tehdit bulunamadı</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between bg-surface-1">
          <span className="text-xs text-ink-300">
            Toplam: {total.toLocaleString()} tehdit
            {selected.size > 0 && <span className="ml-2 text-red-600 font-semibold">· {selected.size} seçili</span>}
          </span>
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
