import { useEffect, useState } from 'react'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'
import { fmtBytes, fmtNum, fmtDate } from '../utils/fmt'
import DateFilter, { DateParams } from '../components/DateFilter'

const PIE_COLORS = ['#60A5FA','#EF4444','#80BC00','#f59e0b','#8b5cf6','#06b6d4','#ec4899','#14b8a6','#f97316','#84cc16']

type ActionFilter = '' | 'blocked' | 'allowed'

export default function WebFilter() {
  const { selectedDevice } = useDeviceStore()
  const navigate = useNavigate()
  const [rows, setRows]           = useState<any[]>([])
  const [dateP, setDateP]         = useState<DateParams>({ date: new Date().toISOString().slice(0, 10), hours: 24 })
  const [action, setAction]       = useState<ActionFilter>('')
  const [search, setSearch]       = useState('')
  const [expanded, setExpanded]   = useState<string | null>(null)
  const [detail, setDetail]       = useState<any[]>([])
  const [loadingDetail, setLoadingDetail] = useState(false)

  useEffect(() => {
    const p: Record<string, any> = { hours: dateP.hours, ...(dateP.date ? { date: dateP.date } : {}), limit: 50 }
    if (selectedDevice) p.device_id = selectedDevice
    if (action) p.action = action
    api.get('/inspect/web-hits', { params: p }).then(r => setRows(r.data))
    setExpanded(null)
    setDetail([])
  }, [selectedDevice, dateP, action])

  const filtered = rows.filter(r =>
    !search || r.category?.toLowerCase().includes(search.toLowerCase())
  )

  const loadDetail = async (category: string) => {
    if (expanded === category) { setExpanded(null); setDetail([]); return }
    setExpanded(category)
    setLoadingDetail(true)
    const p: Record<string, any> = { hours: dateP.hours, ...(dateP.date ? { date: dateP.date } : {}), limit: 50 }
    if (selectedDevice) p.device_id = selectedDevice
    const res = await api.get(`/inspect/web-hits/${encodeURIComponent(category)}`, { params: p })
    setDetail(res.data)
    setLoadingDetail(false)
  }

  const totalHits = filtered.reduce((s, r) => s + r.hits, 0)

  return (
    <div className="space-y-5">
      {/* Başlık + filtreler */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="text-xl font-bold text-ink-100">Web Filtre Analizi</h2>
        <div className="flex flex-wrap gap-2">
          <input
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Kategori ara..."
            className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 w-44 shadow-sm focus:outline-none focus:ring-2 focus:ring-accent"
          />
          <select value={action} onChange={e => setAction(e.target.value as ActionFilter)}
            className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-accent">
            <option value="">Tüm Aksiyonlar</option>
            <option value="blocked">Engellenenler</option>
            <option value="allowed">İzin Verilenler</option>
          </select>
          <DateFilter value={dateP} onChange={setDateP} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Pasta grafiği */}
        <div className="bg-surface-1 rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-ink-200 mb-3">Kategori Dağılımı</h3>
          {filtered.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie data={filtered.slice(0, 8)} dataKey="hits" nameKey="category"
                  cx="50%" cy="50%" outerRadius={90} innerRadius={45}>
                  {filtered.slice(0, 8).map((_: any, i: number) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: number) => fmtNum(v)}
                  contentStyle={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8 }} />
                <Legend formatter={(v: string) => !v ? '—' : (v.length > 16 ? v.slice(0, 16) + '…' : v)} wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-[260px] text-ink-400 text-sm">Veri yok</div>
          )}
        </div>

        {/* Özet kartlar */}
        <div className="lg:col-span-2 grid grid-cols-2 gap-4 content-start">
          {[
            { label: 'Toplam Hit', value: fmtNum(totalHits), color: '#1e293b' },
            { label: 'Kategori Sayısı', value: fmtNum(filtered.length), color: '#60A5FA' },
            { label: 'Toplam Engellenen', value: fmtNum(filtered.reduce((s, r) => s + r.blocked, 0)), color: '#EF4444' },
            { label: 'Toplam İzin', value: fmtNum(filtered.reduce((s, r) => s + r.allowed, 0)), color: '#80BC00' },
          ].map((c, i) => (
            <div key={i} className="bg-surface-1 rounded-xl border border-slate-200 p-4 shadow-sm">
              <p className="text-xs text-ink-300 uppercase tracking-wider font-medium">{c.label}</p>
              <p className="text-2xl font-bold mt-1" style={{ color: c.color }}>{c.value}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Kategori tablosu — tıklanabilir, açılır */}
      <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="px-5 py-3 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-ink-200">
            Web Kategorileri <span className="text-ink-400 font-normal ml-1">— kategoriye tıklayarak detay açın</span>
          </h3>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-surface-1 border-b border-slate-200">
            <tr>
              {['', 'Kategori', 'Toplam Hit', 'Engellenen', 'İzin Verilen', 'Kaynak IP', 'Kullanıcı'].map(h => (
                <th key={h} className="px-4 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((r, i) => {
              const blockPct = r.hits > 0 ? Math.round(r.blocked / r.hits * 100) : 0
              const isOpen = expanded === r.category
              return (
                <>
                  <tr key={i}
                    className="border-b border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer"
                    onClick={() => loadDetail(r.category)}>
                    <td className="px-4 py-2.5 w-8">
                      {isOpen
                        ? <ChevronDown size={14} className="text-ink-400" />
                        : <ChevronRight size={14} className="text-ink-500" />}
                    </td>
                    <td className="px-4 py-2.5 font-semibold" style={{ color: '#60A5FA' }}>
                      {r.category || '(Kategorisiz)'}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-ink-100">{fmtNum(r.hits)}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold" style={{ color: r.blocked > 0 ? '#EF4444' : '#94a3b8' }}>
                          {fmtNum(r.blocked)}
                        </span>
                        {blockPct > 0 && <span className="text-xs text-ink-400">%{blockPct}</span>}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-ink-300">{fmtNum(r.allowed)}</td>
                    <td className="px-4 py-2.5 text-ink-300">{fmtNum(r.unique_ips)}</td>
                    <td className="px-4 py-2.5 text-ink-300">{fmtNum(r.unique_users)}</td>
                  </tr>

                  {isOpen && (
                    <tr key={`d-${i}`} className="border-b border-slate-200 bg-surface-1">
                      <td colSpan={7} className="px-6 py-3">
                        {loadingDetail ? (
                          <p className="text-xs text-ink-400 py-2">Yükleniyor…</p>
                        ) : detail.length === 0 ? (
                          <p className="text-xs text-ink-400 py-2">Detay bulunamadı</p>
                        ) : (
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b border-slate-200">
                                {['Kaynak IP', 'Kullanıcı', 'Hostname', 'Hedef IP', 'Uygulama', 'Aksiyon', 'Hit', 'Son Görülme'].map(h => (
                                  <th key={h} className="pb-1.5 text-left text-ink-400 font-semibold">{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {detail.map((d, j) => (
                                <tr key={j} className="hover:bg-slate-50 cursor-pointer"
                                  onClick={e => { e.stopPropagation(); navigate(`/host/${d.src_ip}`) }}>
                                  <td className="py-1.5 font-mono font-semibold text-[#C93E1C]">{d.src_ip}</td>
                                  <td className="py-1.5 text-ink-300">{d.user || '—'}</td>
                                  <td className="py-1.5 text-ink-300 max-w-[120px] truncate">{d.hostname || '—'}</td>
                                  <td className="py-1.5 font-mono text-ink-300">{d.dst_ip}</td>
                                  <td className="py-1.5 text-ink-300">{d.app || '—'}</td>
                                  <td className="py-1.5">
                                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                      d.action === 'deny' || d.action === 'block' || d.action === 'blocked'
                                        ? 'bg-orange-50 text-[#C93E1C]' : 'bg-emerald-500/10 text-emerald-600'
                                    }`}>{d.action}</span>
                                  </td>
                                  <td className="py-1.5 font-semibold text-ink-200">{fmtNum(d.hits)}</td>
                                  <td className="py-1.5 text-ink-400">{fmtDate(d.last_seen)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </td>
                    </tr>
                  )}
                </>
              )
            })}
            {filtered.length === 0 && (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-ink-400">Veri bulunamadı</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
