import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'
import { ArrowLeft, User, Shield, Database, Globe, AppWindow, Clock, Download, ChevronDown, ChevronRight, AlertTriangle } from 'lucide-react'
import DateFilter, { DateParams } from '../components/DateFilter'
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer
} from 'recharts'
import { fmtDate, fmtHour } from '../utils/fmt'
import { exportUserDetailReport } from '../utils/exportPdf'

function fmt(bytes: number) {
  if (!bytes) return '-'
  if (bytes >= 1e9) return (bytes / 1e9).toFixed(2) + ' GB'
  if (bytes >= 1e6) return (bytes / 1e6).toFixed(1) + ' MB'
  return (bytes / 1e3).toFixed(0) + ' KB'
}

function ActionBadge({ action }: { action: string }) {
  const blocked = ['deny', 'drop', 'block', 'blocked', 'reset'].includes(action)
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
      blocked ? 'bg-orange-50 text-[#C93E1C]' : 'bg-emerald-500/10 text-emerald-600'
    }`}>{action || '-'}</span>
  )
}

export default function UserDetail() {
  const { username } = useParams<{ username: string }>()
  const navigate = useNavigate()
  const { selectedDevice } = useDeviceStore()
  const [dateP, setDateP] = useState<DateParams>({ date: new Date().toISOString().slice(0, 10), hours: 24 })
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [blockedCats, setBlockedCats] = useState<any[]>([])
  const [expandedCat, setExpandedCat] = useState<string | null>(null)
  const [interests, setInterests] = useState<any>(null)

  const decodedUser = decodeURIComponent(username || '')

  useEffect(() => {
    if (!username) return
    setLoading(true)
    const p: Record<string, any> = { hours: dateP.hours, ...(selectedDevice ? { device_id: selectedDevice } : {}) }
    if (dateP.date) p.date = dateP.date
    api.get(`/reports/user/${encodeURIComponent(decodedUser)}`, { params: p })
      .then(r => setData(r.data))
      .finally(() => setLoading(false))
    api.get(`/reports/user/${encodeURIComponent(decodedUser)}/blocked-categories`, { params: p })
      .then(r => setBlockedCats(r.data))
      .catch(() => {})
    api.get(`/reports/user/${encodeURIComponent(decodedUser)}/interests`, { params: p })
      .then(r => setInterests(r.data))
      .catch(() => {})
  }, [username, selectedDevice, dateP])

  if (loading || !data) {
    return (
      <div className="flex items-center justify-center h-64 text-ink-400">
        {loading ? 'Yükleniyor…' : 'Kullanıcı bulunamadı.'}
      </div>
    )
  }

  const s = data.summary || {}
  const trend = data.trend || []
  const topApps = data.top_apps || []
  const topDsts = data.top_dsts || []
  const logs = data.recent_logs || []

  const blockRate = s.sessions ? Math.round((s.blocked / s.sessions) * 100) : 0

  return (
    <div className="space-y-6">
      {/* Başlık */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/reports')}
            className="p-2 rounded-lg text-ink-400 hover:text-ink-300 hover:bg-slate-100 transition-colors">
            <ArrowLeft size={18} />
          </button>
          <div className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold text-lg"
            style={{ backgroundColor: '#EF4444' }}>
            {decodedUser.charAt(0).toUpperCase()}
          </div>
          <div>
            <h2 className="text-xl font-bold text-ink-100">{decodedUser}</h2>
            {s.first_seen && s.last_seen && (
              <p className="text-xs text-ink-300">
                İlk görülme: {fmtDate(s.first_seen)} · Son görülme: {fmtDate(s.last_seen)}
              </p>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => data && exportUserDetailReport(decodedUser, data, dateP.hours, selectedDevice)}
            disabled={!data}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white rounded-lg disabled:opacity-50 transition-colors"
            style={{ backgroundColor: '#EF4444' }}>
            <Download size={14} /> PDF İndir
          </button>
          <DateFilter value={dateP} onChange={setDateP} />
        </div>
      </div>

      {/* Özet kartlar */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: 'Toplam Oturum', value: s.sessions?.toLocaleString() || '0', icon: Clock, color: '#60A5FA' },
          { label: 'Engellenen', value: s.blocked?.toLocaleString() || '0', icon: Shield, color: '#EF4444' },
          { label: 'Veri Transferi', value: fmt(s.bytes), icon: Database, color: '#80BC00' },
          { label: 'Benzersiz Hedef', value: s.unique_dst?.toLocaleString() || '0', icon: Globe, color: '#8b5cf6' },
          { label: 'Engelleme Oranı', value: `${blockRate}%`, icon: User, color: blockRate > 30 ? '#EF4444' : '#64748b' },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-surface-1 rounded-xl border border-slate-200 p-4 shadow-sm flex items-center gap-3">
            <div className="p-2.5 rounded-xl flex-shrink-0" style={{ backgroundColor: color + '15' }}>
              <Icon size={20} style={{ color }} />
            </div>
            <div>
              <p className="text-[10px] text-ink-300 uppercase tracking-wider font-medium leading-tight">{label}</p>
              <p className="text-lg font-bold text-ink-100 mt-0.5">{value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Saatlik trafik trendi */}
      {trend.length > 0 && (
        <div className="bg-surface-1 rounded-xl border border-slate-200 shadow-sm p-5">
          <h3 className="text-sm font-semibold text-ink-200 mb-4">Trafik Trendi</h3>
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={trend} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="gBytes" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0060A8" stopOpacity={0.15} />
                  <stop offset="95%" stopColor="#0060A8" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="hour" tickFormatter={fmtHour}
                tick={{ fontSize: 11, fill: '#94a3b8' }} />
              <YAxis tickFormatter={v => fmt(v)} tick={{ fontSize: 11, fill: '#94a3b8' }} width={60} />
              <Tooltip
                labelFormatter={v => fmtDate(v as string)}
                formatter={(v: number, name: string) => [
                  name === 'bytes' ? fmt(v) : v.toLocaleString(),
                  name === 'bytes' ? 'Veri' : name === 'sessions' ? 'Oturum' : 'Engellenen'
                ]}
                contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }}
              />
              <Area type="monotone" dataKey="bytes" stroke="#0060A8" strokeWidth={2}
                fill="url(#gBytes)" name="bytes" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Top Apps + Top Destinations yan yana */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Uygulamalar */}
        <div className="bg-surface-1 rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center gap-2">
            <AppWindow size={15} className="text-ink-300" />
            <h3 className="text-sm font-semibold text-ink-200">En Çok Kullanılan Uygulamalar</h3>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-surface-1 border-b border-slate-200">
              <tr>
                {['Uygulama', 'Oturum', 'Engellenen', 'Veri'].map(h => (
                  <th key={h} className="px-4 py-2.5 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {topApps.map((a: any, i: number) => (
                <tr key={i} className="hover:bg-slate-50">
                  <td className="px-4 py-2 text-ink-100 text-sm font-medium">{a.app || '-'}</td>
                  <td className="px-4 py-2 text-ink-300 text-xs font-mono">{a.sessions?.toLocaleString()}</td>
                  <td className="px-4 py-2">
                    {a.blocked > 0
                      ? <span className="text-xs text-accent font-mono">{a.blocked?.toLocaleString()}</span>
                      : <span className="text-ink-500 text-xs">-</span>}
                  </td>
                  <td className="px-4 py-2 text-ink-300 text-xs">{fmt(a.bytes)}</td>
                </tr>
              ))}
              {topApps.length === 0 && (
                <tr><td colSpan={4} className="px-4 py-6 text-center text-ink-400 text-sm">Veri yok</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Top Hedef Sunucular */}
        <div className="bg-surface-1 rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center gap-2">
            <Globe size={15} className="text-ink-300" />
            <h3 className="text-sm font-semibold text-ink-200">En Çok Erişilen Hedefler</h3>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-surface-1 border-b border-slate-200">
              <tr>
                {['Hedef', 'Ülke', 'Oturum', 'Veri'].map(h => (
                  <th key={h} className="px-4 py-2.5 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {topDsts.map((d: any, i: number) => (
                <tr key={i} className="hover:bg-slate-50">
                  <td className="px-4 py-2">
                    <p className="text-ink-100 text-xs font-medium font-mono">{d.dst_ip}</p>
                    {d.hostname && d.hostname !== d.dst_ip && (
                      <p className="text-ink-400 text-[10px] truncate max-w-[140px]">{d.hostname}</p>
                    )}
                  </td>
                  <td className="px-4 py-2 text-ink-300 text-xs">{d.country || '-'}</td>
                  <td className="px-4 py-2 text-ink-300 text-xs font-mono">{d.sessions?.toLocaleString()}</td>
                  <td className="px-4 py-2 text-ink-300 text-xs">{fmt(d.bytes)}</td>
                </tr>
              ))}
              {topDsts.length === 0 && (
                <tr><td colSpan={4} className="px-4 py-6 text-center text-ink-400 text-sm">Veri yok</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* İlgi Alanları & En Çok Ziyaret Edilen Siteler */}
      {interests && (interests.categories.length > 0 || interests.top_sites.length > 0) && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-ink-200 flex items-center gap-2">
            <Globe size={15} className="text-ink-300" />
            Dijital Profil &amp; İlgi Alanları
          </h3>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Kategori kartları */}
            {interests.categories.length > 0 && (
              <div className="bg-surface-1 rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200">
                  <p className="text-xs font-semibold text-ink-300 uppercase tracking-wider">Kullanım Kategorileri</p>
                </div>
                <div className="p-4 space-y-3">
                  {(() => {
                    const LABELS: Record<string, string> = {
                      'Collaboration': 'İşbirliği & İletişim',
                      'Cloud.IT': 'Bulut Hizmetleri',
                      'Update': 'Yazılım Güncellemeleri',
                      'Network.Service': 'Ağ Hizmetleri',
                      'General.Interest': 'Genel İlgi',
                      'Email': 'E-posta',
                      'Social.Media': 'Sosyal Medya',
                      'Video/Audio': 'Video & Müzik',
                      'Game': 'Oyun',
                      'News': 'Haberler',
                      'Shopping': 'Alışveriş',
                      'Finance': 'Finans',
                      'Education': 'Eğitim',
                      'Health': 'Sağlık',
                      'Travel': 'Seyahat',
                    }
                    const COLORS: Record<string, string> = {
                      'Collaboration': '#3b82f6',
                      'Cloud.IT': '#8b5cf6',
                      'Update': '#10b981',
                      'Network.Service': '#64748b',
                      'General.Interest': '#f59e0b',
                      'Email': '#0ea5e9',
                      'Social.Media': '#ec4899',
                      'Video/Audio': '#f97316',
                      'Game': '#22c55e',
                    }
                    const total = interests.categories.reduce((s: number, c: any) => s + c.sessions, 0)
                    return interests.categories.map((cat: any) => {
                      const label = LABELS[cat.category] || cat.category.replace(/\./g, ' ')
                      const color = COLORS[cat.category] || '#60A5FA'
                      const pct = total > 0 ? Math.round((cat.sessions / total) * 100) : 0
                      return (
                        <div key={cat.category}>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-medium text-ink-200">{label}</span>
                            <span className="text-xs text-ink-400">{pct}% · {cat.sessions?.toLocaleString('tr-TR')} oturum</span>
                          </div>
                          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} />
                          </div>
                          {cat.top_apps.length > 0 && (
                            <p className="text-[10px] text-ink-400 mt-0.5 truncate">
                              {cat.top_apps.map((a: any) => a.app).join(' · ')}
                            </p>
                          )}
                        </div>
                      )
                    })
                  })()}
                </div>
              </div>
            )}

            {/* En çok ziyaret edilen siteler */}
            {interests.top_sites.length > 0 && (
              <div className="bg-surface-1 rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200">
                  <p className="text-xs font-semibold text-ink-300 uppercase tracking-wider">En Çok Ziyaret Edilen Siteler</p>
                </div>
                <div className="divide-y divide-slate-50">
                  {interests.top_sites.map((site: any, i: number) => (
                    <div key={i} className="flex items-center justify-between px-5 py-2.5 hover:bg-slate-50 transition-colors">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-ink-400 w-5 text-right flex-shrink-0">{i + 1}</span>
                        <span className="text-xs font-medium text-ink-200 font-mono">{site.hostname}</span>
                      </div>
                      <span className="text-xs text-ink-400 flex-shrink-0">{site.count?.toLocaleString('tr-TR')} istek</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Engellenen Kategoriler */}
      {blockedCats.length > 0 && (
        <div className="bg-surface-1 rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center gap-2">
            <AlertTriangle size={15} className="text-accent" />
            <h3 className="text-sm font-semibold text-ink-200">Engellenen Kategoriler</h3>
            <span className="ml-1 text-xs bg-orange-50 text-accent px-2 py-0.5 rounded-full font-medium">
              {blockedCats.reduce((s, c) => s + c.blocked_count, 0).toLocaleString('tr-TR')} engelleme
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {blockedCats.map((cat) => {
              const isOpen = expandedCat === cat.category
              return (
                <div key={cat.category}>
                  {/* Kategori satırı */}
                  <button
                    onClick={() => setExpandedCat(isOpen ? null : cat.category)}
                    className="w-full flex items-center justify-between px-5 py-3 hover:bg-slate-50 transition-colors text-left"
                  >
                    <div className="flex items-center gap-3">
                      {isOpen
                        ? <ChevronDown size={14} className="text-accent flex-shrink-0" />
                        : <ChevronRight size={14} className="text-ink-400 flex-shrink-0" />}
                      <span className="text-sm font-medium text-ink-100">{cat.category}</span>
                    </div>
                    <div className="flex items-center gap-5 text-xs text-ink-300">
                      <span>{cat.unique_apps > 0 && `${cat.unique_apps} uygulama · `}{cat.unique_dsts} hedef</span>
                      <span className="bg-orange-50 text-[#C93E1C] font-semibold px-2 py-0.5 rounded-full">
                        {cat.blocked_count?.toLocaleString('tr-TR')} engelleme
                      </span>
                    </div>
                  </button>

                  {/* Detay paneli */}
                  {isOpen && (
                    <div className="bg-orange-50/40 border-t border-orange-100 px-5 py-4 grid grid-cols-1 lg:grid-cols-2 gap-6">
                      {/* Engellenen Uygulamalar */}
                      <div>
                        <p className="text-xs font-semibold text-ink-300 uppercase tracking-wider mb-2">
                          Engellenen Uygulamalar
                        </p>
                        {cat.top_apps.length === 0 ? (
                          <p className="text-xs text-ink-400 italic">Uygulama bilgisi yok</p>
                        ) : (
                          <div className="space-y-1.5">
                            {cat.top_apps.map((a: any) => (
                              <div key={a.app} className="flex items-center justify-between">
                                <span className="text-xs text-ink-200 font-medium truncate max-w-[200px]">{a.app}</span>
                                <span className="text-xs text-accent font-mono ml-2 flex-shrink-0">{a.count?.toLocaleString('tr-TR')}×</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Engellenen Hedefler */}
                      <div>
                        <p className="text-xs font-semibold text-ink-300 uppercase tracking-wider mb-2">
                          Engellenen Hedefler
                        </p>
                        {cat.top_dsts.length === 0 ? (
                          <p className="text-xs text-ink-400 italic">Hedef bilgisi yok</p>
                        ) : (
                          <div className="space-y-1.5">
                            {cat.top_dsts.map((d: any, i: number) => (
                              <div key={i} className="flex items-center justify-between">
                                <span className="text-xs text-ink-200 font-mono truncate max-w-[200px]">{d.target}</span>
                                <span className="text-xs text-accent font-mono ml-2 flex-shrink-0">{d.count?.toLocaleString('tr-TR')}×</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Son Loglar */}
      <div className="bg-surface-1 rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-ink-200">Son Loglar
            <span className="ml-2 text-xs bg-slate-100 text-ink-300 px-2 py-0.5 rounded-full font-normal">
              {logs.length} kayıt
            </span>
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-1 border-b border-slate-200">
              <tr>
                {['Zaman', 'Aksiyon', 'Hedef IP', 'Port', 'Uygulama', 'Kategori', 'Gönderilen', 'Alınan'].map(h => (
                  <th key={h} className="px-4 py-2.5 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l: any, i: number) => (
                <tr key={i} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-2 text-ink-400 text-xs whitespace-nowrap">{fmtDate(l.timestamp)}</td>
                  <td className="px-4 py-2"><ActionBadge action={l.action} /></td>
                  <td className="px-4 py-2 font-mono text-ink-200 text-xs">{l.dst_ip || '-'}</td>
                  <td className="px-4 py-2 text-ink-300 text-xs">{l.dst_port || '-'}</td>
                  <td className="px-4 py-2 text-ink-300 text-xs">{l.app || '-'}</td>
                  <td className="px-4 py-2 text-ink-300 text-xs truncate max-w-[120px]">
                    {l.category || l.app_cat || '-'}
                  </td>
                  <td className="px-4 py-2 text-ink-300 text-xs">{fmt(l.sent_byte)}</td>
                  <td className="px-4 py-2 text-ink-300 text-xs">{fmt(l.rcvd_byte)}</td>
                </tr>
              ))}
              {logs.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-ink-400">Log bulunamadı.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
