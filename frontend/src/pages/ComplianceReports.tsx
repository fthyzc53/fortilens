import { useEffect, useState } from 'react'
import { Download, Shield, FileText, BarChart2, RefreshCw } from 'lucide-react'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'
import { exportISO27001Report, exportKVKKReport, exportExecutiveSummary } from '../utils/exportPdf'

type Tab = 'iso' | 'kvkk' | 'exec'

function fmt(n: number) { return (n || 0).toLocaleString('tr-TR') }
function fmtBytes(b: number) {
  if (!b) return '-'
  if (b >= 1e9) return (b / 1e9).toFixed(2) + ' GB'
  if (b >= 1e6) return (b / 1e6).toFixed(1) + ' MB'
  return (b / 1e3).toFixed(0) + ' KB'
}
function periodLabel(h: number) {
  if (h <= 24) return 'Son 24 Saat'
  if (h <= 168) return `Son ${h / 24} Gün`
  return `Son ${Math.round(h / 720)} Ay`
}

const SEVERITY_COLOR: Record<string, string> = {
  critical: 'text-[#C93E1C] bg-orange-50',
  high:     'text-orange-700 bg-orange-100',
  medium:   'text-yellow-700 bg-yellow-100',
  low:      'text-ink-300 bg-slate-100',
  info:     'text-ink-300 bg-slate-100',
}

export default function ComplianceReports() {
  const { selectedDevice } = useDeviceStore()
  const [tab, setTab]     = useState<Tab>('exec')
  const [hours, setHours] = useState(720)
  const [data, setData]   = useState<any>(null)
  const [loading, setLoading] = useState(false)

  const load = () => {
    setLoading(true)
    api.get('/reports/compliance', {
      params: { hours, ...(selectedDevice ? { device_id: selectedDevice } : {}) }
    }).then(r => { setData(r.data); setLoading(false) })
      .catch(() => setLoading(false))
  }

  useEffect(() => { load() }, [selectedDevice, hours])

  const s = data?.summary || {}

  const TABS = [
    { id: 'exec' as Tab, label: 'Yönetim Özeti', icon: BarChart2, color: '#60A5FA' },
    { id: 'iso'  as Tab, label: 'ISO 27001',      icon: Shield,   color: '#16a34a' },
    { id: 'kvkk' as Tab, label: 'KVKK / GDPR',    icon: FileText, color: '#d97706' },
  ]

  const currentTab = TABS.find(t => t.id === tab)!

  return (
    <div className="space-y-4">
      {/* Başlık */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="text-xl font-bold text-ink-100">Compliance Raporları</h2>
        <div className="flex items-center gap-2">
          <select value={hours} onChange={e => setHours(+e.target.value)}
            className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-accent">
            <option value={24}>Son 24 Saat</option>
            <option value={168}>Son 7 Gün</option>
            <option value={720}>Son 30 Gün</option>
          </select>
          <button onClick={load} disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-surface-1 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Yenile
          </button>
          <button
            onClick={() => {
              if (!data) return
              if (tab === 'iso')  exportISO27001Report(data, hours, selectedDevice)
              if (tab === 'kvkk') exportKVKKReport(data, hours, selectedDevice)
              if (tab === 'exec') exportExecutiveSummary(data, hours, selectedDevice)
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white rounded-lg transition-colors"
            style={{ backgroundColor: currentTab.color }}>
            <Download size={14} /> PDF İndir
          </button>
        </div>
      </div>

      {/* Tab seçici */}
      <div className="flex gap-1 bg-slate-100 rounded-xl p-1 w-fit">
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              tab === t.id ? 'bg-surface-1 shadow text-ink-100' : 'text-ink-300 hover:text-ink-200'
            }`}>
            <t.icon size={14} style={{ color: tab === t.id ? t.color : undefined }} />
            {t.label}
          </button>
        ))}
      </div>

      {loading && (
        <div className="bg-surface-1 rounded-xl border border-slate-200 p-12 text-center text-ink-400 text-sm">
          Veriler yükleniyor...
        </div>
      )}

      {!loading && data && (
        <>
          {/* ── ÖZET KARTLAR (tüm sekmelerde ortak) ── */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Toplam Bağlantı', value: fmt(s.total), color: 'text-accent' },
              { label: 'Engellenen',       value: fmt(s.blocked) + ` (%${s.block_rate ?? 0})`, color: 'text-accent' },
              { label: 'Aktif Kullanıcı', value: fmt(s.unique_users), color: 'text-ink-100' },
              { label: 'Tehdit Olayı',    value: fmt(s.threat_events), color: s.threat_events > 0 ? 'text-orange-600' : 'text-ink-100' },
            ].map(c => (
              <div key={c.label} className="bg-surface-1 border border-slate-200 rounded-xl p-4 shadow-sm">
                <p className="text-xs text-ink-300 mb-1">{c.label}</p>
                <p className={`text-xl font-bold ${c.color}`}>{c.value}</p>
                <p className="text-xs text-ink-400 mt-0.5">{periodLabel(hours)}</p>
              </div>
            ))}
          </div>

          {/* ── YÖNETİM ÖZETİ ── */}
          {tab === 'exec' && (
            <div className="space-y-4">
              {/* Öne çıkan 3 kart */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-orange-50 border border-orange-200 rounded-xl p-4">
                  <p className="text-xs font-semibold text-accent uppercase tracking-wide mb-1">En Yüksek Tehdit</p>
                  <p className="font-bold text-ink-100">{data.top_threats?.[0]?.threat || 'Yok'}</p>
                  {data.top_threats?.[0] && <p className="text-xs text-ink-300 mt-0.5">{fmt(data.top_threats[0].hits)} olay</p>}
                </div>
                <div className="bg-green-50 border border-green-200 rounded-xl p-4">
                  <p className="text-xs font-semibold text-green-600 uppercase tracking-wide mb-1">En Aktif Kullanıcı</p>
                  <p className="font-bold text-ink-100">{data.top_users?.[0]?.user || 'Yok'}</p>
                  {data.top_users?.[0] && <p className="text-xs text-ink-300 mt-0.5">{fmtBytes(data.top_users[0].total_bytes)} veri</p>}
                </div>
                <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4">
                  <p className="text-xs font-semibold text-yellow-600 uppercase tracking-wide mb-1">En Fazla Veri Giden</p>
                  <p className="font-bold text-ink-100">{data.external_countries?.[0]?.country || 'Yok'}</p>
                  {data.external_countries?.[0] && <p className="text-xs text-ink-300 mt-0.5">{fmtBytes(data.external_countries[0].sent_bytes)}</p>}
                </div>
              </div>

              {/* Günlük trend */}
              <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-ink-200">Günlük Trafik Trendi</div>
                <table className="w-full text-sm">
                  <thead className="bg-surface-1"><tr>
                    {['Tarih', 'Bağlantı', 'Engellenen', 'Oran', 'Veri'].map(h => (
                      <th key={h} className="px-4 py-2.5 text-left text-xs text-ink-300 font-semibold">{h}</th>
                    ))}
                  </tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.daily_trend || []).map((d: any, i: number) => {
                      const rate = d.sessions > 0 ? Math.round(d.blocked / d.sessions * 100) : 0
                      return (
                        <tr key={i} className="hover:bg-slate-50">
                          <td className="px-4 py-2 text-ink-300">{d.day}</td>
                          <td className="px-4 py-2 text-ink-100">{fmt(d.sessions)}</td>
                          <td className="px-4 py-2 text-accent font-medium">{fmt(d.blocked)}</td>
                          <td className="px-4 py-2"><span className={`text-xs px-2 py-0.5 rounded-full ${rate > 30 ? 'bg-orange-50 text-[#C93E1C]' : rate > 10 ? 'bg-yellow-100 text-yellow-700' : 'bg-emerald-500/10 text-emerald-600'}`}>%{rate}</span></td>
                          <td className="px-4 py-2 text-ink-300">{fmtBytes(d.bytes)}</td>
                        </tr>
                      )
                    })}
                    {!data.daily_trend?.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-ink-400 text-sm">Veri yok</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── ISO 27001 ── */}
          {tab === 'iso' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                {/* Tehditler */}
                <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                  <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-ink-200">A.12.6 – Tespit Edilen Tehditler</div>
                  <table className="w-full text-sm">
                    <thead className="bg-surface-1"><tr>
                      {['Tehdit', 'Seviye', 'Olay', 'Etkilenen'].map(h => (
                        <th key={h} className="px-3 py-2.5 text-left text-xs text-ink-300 font-semibold">{h}</th>
                      ))}
                    </tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {(data.top_threats || []).map((t: any, i: number) => (
                        <tr key={i} className="hover:bg-slate-50">
                          <td className="px-3 py-2 text-ink-200 max-w-[140px] truncate text-xs">{t.threat}</td>
                          <td className="px-3 py-2"><span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${SEVERITY_COLOR[t.severity] || SEVERITY_COLOR.info}`}>{t.severity}</span></td>
                          <td className="px-3 py-2 font-semibold text-ink-100">{fmt(t.hits)}</td>
                          <td className="px-3 py-2 text-ink-300">{fmt(t.affected)}</td>
                        </tr>
                      ))}
                      {!data.top_threats?.length && <tr><td colSpan={4} className="px-4 py-6 text-center text-ink-400 text-sm">Tehdit yok</td></tr>}
                    </tbody>
                  </table>
                </div>

                {/* Politika ihlalleri */}
                <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                  <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-ink-200">A.9.4 – Politika İhlalleri</div>
                  <table className="w-full text-sm">
                    <thead className="bg-surface-1"><tr>
                      {['Politika', 'İhlal', 'Kaynak', 'Hedef'].map(h => (
                        <th key={h} className="px-3 py-2.5 text-left text-xs text-ink-300 font-semibold">{h}</th>
                      ))}
                    </tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {(data.policy_violations || []).map((p: any, i: number) => (
                        <tr key={i} className="hover:bg-slate-50">
                          <td className="px-3 py-2 text-ink-200 text-xs max-w-[140px] truncate">{p.policy}</td>
                          <td className="px-3 py-2 text-accent font-semibold">{fmt(p.violations)}</td>
                          <td className="px-3 py-2 text-ink-300">{fmt(p.sources)}</td>
                          <td className="px-3 py-2 text-ink-300">{fmt(p.destinations)}</td>
                        </tr>
                      ))}
                      {!data.policy_violations?.length && <tr><td colSpan={4} className="px-4 py-6 text-center text-ink-400 text-sm">İhlal yok</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Şüpheli kaynaklar */}
              <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-ink-200">A.12.4 – Şüpheli İç Kaynaklar (≥10 Engellenen Bağlantı)</div>
                <table className="w-full text-sm">
                  <thead className="bg-surface-1"><tr>
                    {['Kaynak IP', 'Kullanıcı', 'Toplam', 'Engellenen', 'Port Çeşidi'].map(h => (
                      <th key={h} className="px-4 py-2.5 text-left text-xs text-ink-300 font-semibold">{h}</th>
                    ))}
                  </tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.risky_sources || []).map((r: any, i: number) => (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className="px-4 py-2 font-mono text-xs text-ink-200">{r.ip}</td>
                        <td className="px-4 py-2 text-ink-300">{r.user || '-'}</td>
                        <td className="px-4 py-2 text-ink-300">{fmt(r.total)}</td>
                        <td className="px-4 py-2 text-accent font-semibold">{fmt(r.blocked)}</td>
                        <td className="px-4 py-2 text-ink-300">{r.unique_ports}</td>
                      </tr>
                    ))}
                    {!data.risky_sources?.length && <tr><td colSpan={5} className="px-4 py-6 text-center text-ink-400 text-sm">Şüpheli kaynak yok</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── KVKK ── */}
          {tab === 'kvkk' && (
            <div className="space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">
                <strong>Madde 9 – Yurt Dışı Veri Transferi:</strong> Bu rapor ağ trafik loglarına dayanmaktadır.
                Kişisel veri envanteri ile karşılaştırmalı analiz için veri sorumlusu değerlendirmesi gereklidir.
              </div>

              <div className="grid grid-cols-2 gap-4">
                {/* Kullanıcı erişim kayıtları */}
                <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                  <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-ink-200">Madde 12 – Kullanıcı Erişim Kayıtları</div>
                  <table className="w-full text-sm">
                    <thead className="bg-surface-1"><tr>
                      {['Kullanıcı', 'Oturum', 'Toplam Veri', 'Engellenen'].map(h => (
                        <th key={h} className="px-3 py-2.5 text-left text-xs text-ink-300 font-semibold">{h}</th>
                      ))}
                    </tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {(data.top_users || []).map((u: any, i: number) => (
                        <tr key={i} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-medium text-ink-200 text-xs">{u.user}</td>
                          <td className="px-3 py-2 text-ink-300">{fmt(u.sessions)}</td>
                          <td className="px-3 py-2 text-ink-300">{fmtBytes(u.total_bytes)}</td>
                          <td className="px-3 py-2">{u.blocked > 0 ? <span className="text-accent font-semibold">{fmt(u.blocked)}</span> : <span className="text-ink-400">0</span>}</td>
                        </tr>
                      ))}
                      {!data.top_users?.length && <tr><td colSpan={4} className="px-4 py-6 text-center text-ink-400 text-sm">Kullanıcı verisi yok</td></tr>}
                    </tbody>
                  </table>
                </div>

                {/* Yurt dışı transfer */}
                <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                  <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-ink-200">
                    Madde 9 – Yurt Dışı Veri Transferi
                    <span className="ml-2 text-xs font-normal text-ink-400">({(data.external_countries || []).length} ülke)</span>
                  </div>
                  <table className="w-full text-sm">
                    <thead className="bg-surface-1"><tr>
                      {['Hedef Ülke', 'Oturum', 'Gönderilen', 'Kaynak'].map(h => (
                        <th key={h} className="px-3 py-2.5 text-left text-xs text-ink-300 font-semibold">{h}</th>
                      ))}
                    </tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {(data.external_countries || []).map((c: any, i: number) => (
                        <tr key={i} className="hover:bg-slate-50">
                          <td className="px-3 py-2 text-ink-200">{c.country}</td>
                          <td className="px-3 py-2 text-ink-300">{fmt(c.sessions)}</td>
                          <td className="px-3 py-2 font-semibold text-ink-100">{fmtBytes(c.sent_bytes)}</td>
                          <td className="px-3 py-2 text-ink-300">{fmt(c.sources)}</td>
                        </tr>
                      ))}
                      {!data.external_countries?.length && <tr><td colSpan={4} className="px-4 py-6 text-center text-ink-400 text-sm">Yurt dışı transfer yok</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
