import { useEffect, useState, useMemo } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { useNavigate } from 'react-router-dom'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'
import { fmtBytes, fmtNum } from '../utils/fmt'
import { LayoutList, LayoutGrid, ChevronDown, ChevronRight } from 'lucide-react'
import DateFilter, { DateParams } from '../components/DateFilter'

type ActionFilter = '' | 'blocked' | 'allowed'
type ViewMode = 'list' | 'category'

const CAT_LABELS: Record<string, string> = {
  'Collaboration':    'İşbirliği & İletişim',
  'Cloud.IT':         'Bulut Hizmetleri',
  'Update':           'Yazılım Güncellemeleri',
  'Network.Service':  'Ağ Hizmetleri',
  'General.Interest': 'Genel İlgi',
  'Email':            'E-posta',
  'Social.Media':     'Sosyal Medya',
  'Video/Audio':      'Video & Müzik',
  'Game':             'Oyun',
  'News':             'Haberler',
  'Shopping':         'Alışveriş',
  'Finance':          'Finans',
  'Education':        'Eğitim',
  'Health':           'Sağlık',
  'Travel':           'Seyahat',
  'unscanned':        'Taranmamış',
  'Other':            'Diğer',
}

const CAT_COLORS: Record<string, string> = {
  'Collaboration':    '#3b82f6',
  'Cloud.IT':         '#8b5cf6',
  'Update':           '#10b981',
  'Network.Service':  '#64748b',
  'General.Interest': '#f59e0b',
  'Email':            '#0ea5e9',
  'Social.Media':     '#ec4899',
  'Video/Audio':      '#f97316',
  'Game':             '#22c55e',
  'News':             '#6366f1',
}

function catLabel(cat: string) {
  return CAT_LABELS[cat] || cat.replace(/\./g, ' ')
}
function catColor(cat: string) {
  return CAT_COLORS[cat] || '#60A5FA'
}

export default function AppControl() {
  const { selectedDevice } = useDeviceStore()
  const navigate = useNavigate()
  const [rows, setRows]       = useState<any[]>([])
  const [dateP, setDateP]     = useState<DateParams>({ date: new Date().toISOString().slice(0, 10), hours: 24 })
  const [action, setAction]   = useState<ActionFilter>('')
  const [search, setSearch]   = useState('')
  const [view, setView]       = useState<ViewMode>('category')
  const [catFilter, setCatFilter] = useState('')
  const [expanded, setExpanded]   = useState<Set<string>>(new Set())

  useEffect(() => {
    const p: Record<string, any> = { hours: dateP.hours, ...(dateP.date ? { date: dateP.date } : {}), limit: 200 }
    if (selectedDevice) p.device_id = selectedDevice
    if (action) p.action = action
    api.get('/inspect/app-hits', { params: p }).then(r => {
      setRows(r.data)
      // Varsayılan olarak ilk kategoriyi aç
      if (r.data.length > 0) {
        const firstCat = r.data[0].category || 'Diğer'
        setExpanded(new Set([firstCat]))
      }
    })
  }, [selectedDevice, dateP, action])

  const filtered = useMemo(() =>
    rows.filter(r =>
      (!search || r.app.toLowerCase().includes(search.toLowerCase()) ||
        r.category?.toLowerCase().includes(search.toLowerCase()) ||
        catLabel(r.category || '').toLowerCase().includes(search.toLowerCase())) &&
      (!catFilter || r.category === catFilter)
    ), [rows, search, catFilter])

  // Kategori listesi (filtre dropdown için)
  const categories = useMemo(() => {
    const seen = new Set<string>()
    rows.forEach(r => seen.add(r.category || ''))
    return Array.from(seen).filter(Boolean).sort()
  }, [rows])

  // Kategori grupları
  const grouped = useMemo(() => {
    const map = new Map<string, any[]>()
    filtered.forEach(r => {
      const key = r.category || 'Diğer'
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(r)
    })
    // Toplam hit'e göre sırala
    return Array.from(map.entries())
      .map(([cat, apps]) => ({
        cat,
        apps,
        total_hits:    apps.reduce((s, a) => s + a.hits, 0),
        total_blocked: apps.reduce((s, a) => s + a.blocked, 0),
        total_bytes:   apps.reduce((s, a) => s + a.bytes, 0),
      }))
      .sort((a, b) => b.total_hits - a.total_hits)
  }, [filtered])

  const chartData = view === 'category'
    ? grouped.slice(0, 10).map(g => ({
        name: catLabel(g.cat),
        blocked: g.total_blocked,
        allowed: g.total_hits - g.total_blocked,
      }))
    : filtered.slice(0, 12).map(r => ({
        name: r.app,
        blocked: r.blocked,
        allowed: r.allowed,
      }))

  const toggleCat = (cat: string) =>
    setExpanded(prev => {
      const next = new Set(prev)
      next.has(cat) ? next.delete(cat) : next.add(cat)
      return next
    })

  return (
    <div className="space-y-5">
      {/* Başlık + filtreler */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="text-xl font-bold text-ink-100">Uygulama Kontrol</h2>
        <div className="flex flex-wrap gap-2">
          {/* Görünüm toggle */}
          <div className="flex bg-slate-100 rounded-lg p-1 gap-1">
            <button
              onClick={() => setView('category')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                view === 'category' ? 'bg-surface-1 shadow text-ink-100' : 'text-ink-300 hover:text-ink-200'
              }`}>
              <LayoutGrid size={13} /> Kategori
            </button>
            <button
              onClick={() => setView('list')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                view === 'list' ? 'bg-surface-1 shadow text-ink-100' : 'text-ink-300 hover:text-ink-200'
              }`}>
              <LayoutList size={13} /> Liste
            </button>
          </div>

          <input
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Uygulama / kategori ara..."
            className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 w-48 shadow-sm focus:outline-none focus:ring-2 focus:ring-accent"
          />

          {view === 'list' && (
            <select value={catFilter} onChange={e => setCatFilter(e.target.value)}
              className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-accent">
              <option value="">Tüm Kategoriler</option>
              {categories.map(c => (
                <option key={c} value={c}>{catLabel(c)}</option>
              ))}
            </select>
          )}

          <select value={action} onChange={e => setAction(e.target.value as ActionFilter)}
            className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-accent">
            <option value="">Tüm Aksiyonlar</option>
            <option value="blocked">Engellenenler</option>
            <option value="allowed">İzin Verilenler</option>
          </select>

          <DateFilter value={dateP} onChange={setDateP} />
        </div>
      </div>

      {/* Bar chart */}
      <div className="bg-surface-1 rounded-xl border border-slate-200 p-5 shadow-sm">
        <h3 className="text-sm font-semibold text-ink-200 mb-4">
          {view === 'category' ? 'Kategori Bazlı Hit Dağılımı' : 'En Çok Hit Alan Uygulamalar'}
        </h3>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={chartData} layout="vertical">
            <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={fmtNum} />
            <YAxis type="category" dataKey="name" tick={{ fill: '#64748b', fontSize: 11 }} width={140} />
            <Tooltip
              contentStyle={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8 }}
              formatter={(v: number, name: string) => [
                fmtNum(v),
                name === 'blocked' ? 'Engellenen' : 'İzin Verilen'
              ]}
            />
            <Bar dataKey="blocked" stackId="a" fill="#EF4444" name="blocked" />
            <Bar dataKey="allowed" stackId="a" fill="#60A5FA" name="allowed" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* ── KATEGORİ GÖRÜNÜMÜ ── */}
      {view === 'category' && (
        <div className="space-y-3">
          {grouped.map(({ cat, apps, total_hits, total_blocked, total_bytes }) => {
            const isOpen   = expanded.has(cat)
            const blockPct = total_hits > 0 ? Math.round((total_blocked / total_hits) * 100) : 0
            const color    = catColor(cat)
            return (
              <div key={cat} className="bg-surface-1 border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                {/* Kategori başlığı */}
                <button
                  onClick={() => toggleCat(cat)}
                  className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50 transition-colors text-left"
                >
                  <div className="flex items-center gap-3">
                    {isOpen
                      ? <ChevronDown size={15} style={{ color }} className="flex-shrink-0" />
                      : <ChevronRight size={15} className="text-ink-400 flex-shrink-0" />}
                    <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
                    <span className="text-sm font-semibold text-ink-100">{catLabel(cat)}</span>
                    <span className="text-xs text-ink-400">{apps.length} uygulama</span>
                  </div>
                  <div className="flex items-center gap-5 text-xs">
                    <span className="text-ink-300">{fmtBytes(total_bytes)}</span>
                    {total_blocked > 0 && (
                      <span className="bg-orange-50 text-[#C93E1C] font-semibold px-2 py-0.5 rounded-full">
                        {fmtNum(total_blocked)} engel · %{blockPct}
                      </span>
                    )}
                    <span className="font-semibold text-ink-200">{fmtNum(total_hits)} hit</span>
                  </div>
                </button>

                {/* Uygulama listesi */}
                {isOpen && (
                  <div className="border-t border-slate-200">
                    <table className="w-full text-sm">
                      <thead className="bg-surface-1">
                        <tr>
                          {['Uygulama', 'Toplam Hit', 'Engellenen', 'İzin Verilen', 'Trafik', 'Kaynak IP'].map(h => (
                            <th key={h} className="px-4 py-2 text-left text-xs text-ink-400 font-semibold uppercase tracking-wider">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {apps.map((r, i) => {
                          const bp = r.hits > 0 ? Math.round(r.blocked / r.hits * 100) : 0
                          return (
                            <tr key={i}
                              className="hover:bg-slate-50 transition-colors cursor-pointer"
                              onClick={() => navigate(`/logs?app=${encodeURIComponent(r.app)}`)}>
                              <td className="px-4 py-2 font-medium text-ink-200">{r.app}</td>
                              <td className="px-4 py-2 font-semibold text-ink-100">{fmtNum(r.hits)}</td>
                              <td className="px-4 py-2">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold" style={{ color: r.blocked > 0 ? '#EF4444' : '#94a3b8' }}>
                                    {fmtNum(r.blocked)}
                                  </span>
                                  {bp > 0 && <span className="text-xs text-ink-400">%{bp}</span>}
                                </div>
                              </td>
                              <td className="px-4 py-2 text-ink-300">{fmtNum(r.allowed)}</td>
                              <td className="px-4 py-2 text-ink-300">{fmtBytes(r.bytes)}</td>
                              <td className="px-4 py-2 text-ink-300">{fmtNum(r.unique_ips)}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )
          })}
          {grouped.length === 0 && (
            <div className="bg-surface-1 border border-slate-200 rounded-xl p-8 text-center text-ink-400 text-sm">
              Veri bulunamadı
            </div>
          )}
        </div>
      )}

      {/* ── LİSTE GÖRÜNÜMÜ ── */}
      {view === 'list' && (
        <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ink-200">Uygulama Detayları</h3>
            <span className="text-xs text-ink-400">{filtered.length} uygulama</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-1 border-b border-slate-200">
                <tr>
                  {['Uygulama', 'Kategori', 'Toplam Hit', 'Engellenen', 'İzin Verilen', 'Trafik', 'Kaynak IP'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r, i) => {
                  const blockPct = r.hits > 0 ? Math.round(r.blocked / r.hits * 100) : 0
                  const color = catColor(r.category || '')
                  return (
                    <tr key={i} className="hover:bg-slate-50 transition-colors cursor-pointer"
                      onClick={() => navigate(`/logs?app=${encodeURIComponent(r.app)}`)}>
                      <td className="px-4 py-2.5 font-medium" style={{ color: '#60A5FA' }}>{r.app}</td>
                      <td className="px-4 py-2.5">
                        <span className="text-xs px-2 py-0.5 rounded-full font-medium"
                          style={{ backgroundColor: color + '18', color }}>
                          {catLabel(r.category || '') || '—'}
                        </span>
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
                      <td className="px-4 py-2.5 text-ink-300">{fmtBytes(r.bytes)}</td>
                      <td className="px-4 py-2.5 text-ink-300">{fmtNum(r.unique_ips)}</td>
                    </tr>
                  )
                })}
                {filtered.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-ink-400">Veri bulunamadı</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
