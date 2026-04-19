import { useEffect, useState } from 'react'
import { Search, Globe, Filter } from 'lucide-react'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'
import DateFilter, { DateParams } from '../components/DateFilter'

function fmtBytes(b: number) {
  if (!b) return '-'
  if (b >= 1e9) return (b / 1e9).toFixed(2) + ' GB'
  if (b >= 1e6) return (b / 1e6).toFixed(1) + ' MB'
  return (b / 1e3).toFixed(0) + ' KB'
}
function fmt(n: number) { return (n || 0).toLocaleString('tr-TR') }

const CAT_COLORS: Record<string, string> = {
  'Information Technology': 'bg-orange-50 text-[#C93E1C]',
  'Search Engines and Portals': 'bg-purple-100 text-purple-700',
  'Social Networking': 'bg-pink-100 text-pink-700',
  'Streaming Media and Download': 'bg-orange-100 text-orange-700',
  'Business': 'bg-emerald-500/10 text-emerald-600',
  'Web-based Email': 'bg-cyan-100 text-cyan-700',
  'Malware': 'bg-orange-50 text-[#C93E1C]',
  'Phishing': 'bg-orange-50 text-[#C93E1C]',
  'Spam URLs': 'bg-orange-50 text-[#C93E1C]',
  'Proxy Avoidance': 'bg-yellow-100 text-yellow-700',
}
function catBadge(cat: string) {
  const cls = CAT_COLORS[cat] || 'bg-slate-100 text-ink-300'
  return <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${cls}`}>{cat || 'Diğer'}</span>
}

export default function TopDomains() {
  const { selectedDevice } = useDeviceStore()
  const [dateP, setDateP]           = useState<DateParams>({ date: new Date().toISOString().slice(0, 10), hours: 24 })
  const [search, setSearch]         = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [category, setCategory]     = useState('')
  const [blockedOnly, setBlockedOnly] = useState(false)
  const [data, setData]             = useState<any>(null)
  const [loading, setLoading]       = useState(false)

  // Arama debounce
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 400)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    setLoading(true)
    api.get('/reports/top-domains', {
      params: {
        hours: dateP.hours,
        ...(dateP.date ? { date: dateP.date } : {}),
        limit: 100,
        ...(selectedDevice ? { device_id: selectedDevice } : {}),
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
        ...(category ? { category } : {}),
        ...(blockedOnly ? { blocked_only: true } : {}),
      }
    }).then(r => { setData(r.data); setLoading(false) })
      .catch(() => setLoading(false))
  }, [selectedDevice, dateP, debouncedSearch, category, blockedOnly])

  const domains: any[]    = data?.domains    || []
  const categories: any[] = data?.categories || []
  const totalSessions = domains.reduce((s: number, d: any) => s + d.sessions, 0)

  return (
    <div className="space-y-4">
      {/* Başlık + filtreler */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="text-xl font-bold text-ink-100">Top Domains</h2>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Arama */}
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-400" />
            <input
              value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Domain ara..."
              className="pl-8 pr-3 py-1.5 text-sm bg-surface-1 border border-slate-200 rounded-lg w-44 shadow-sm focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
          {/* Kategori */}
          <select value={category} onChange={e => setCategory(e.target.value)}
            className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-accent">
            <option value="">Tüm Kategoriler</option>
            {categories.map((c: any) => (
              <option key={c.category} value={c.category}>{c.category}</option>
            ))}
          </select>
          {/* Sadece engellenenler */}
          <label className="flex items-center gap-1.5 text-sm text-ink-300 cursor-pointer select-none bg-surface-1 border border-slate-200 rounded-lg px-3 py-1.5 shadow-sm hover:bg-slate-50">
            <input type="checkbox" checked={blockedOnly} onChange={e => setBlockedOnly(e.target.checked)}
              className="accent-red-500" />
            Sadece Engellenenler
          </label>
          {/* Zaman */}
          <DateFilter value={dateP} onChange={setDateP} />
        </div>
      </div>

      {/* Kategori özet kartları */}
      {categories.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-6 gap-2">
          {categories.slice(0, 6).map((c: any) => {
            const pct = totalSessions > 0 ? Math.round(c.sessions / totalSessions * 100) : 0
            return (
              <button key={c.category}
                onClick={() => setCategory(category === c.category ? '' : c.category)}
                className={`text-left p-3 rounded-xl border transition-all ${
                  category === c.category
                    ? 'border-[#E94B26] bg-orange-50 shadow-sm'
                    : 'border-slate-200 bg-surface-1 hover:border-slate-300 hover:shadow-sm'
                }`}>
                <p className="text-[10px] text-ink-300 truncate font-medium">{c.category || 'Diğer'}</p>
                <p className="text-lg font-bold text-ink-100 mt-0.5">{fmt(c.sessions)}</p>
                <div className="mt-1.5 h-1 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-[#E94B26] rounded-full" style={{ width: `${pct}%` }} />
                </div>
                <p className="text-[10px] text-ink-400 mt-1">{pct}% · {fmtBytes(c.bytes)}</p>
              </button>
            )
          })}
        </div>
      )}

      {/* Ana tablo */}
      <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Globe size={15} className="text-ink-400" />
            <span className="text-sm font-semibold text-ink-200">
              {loading ? 'Yükleniyor...' : `${fmt(domains.length)} domain`}
            </span>
            {(category || blockedOnly || debouncedSearch) && (
              <span className="flex items-center gap-1 text-xs text-accent bg-orange-50 px-2 py-0.5 rounded-full">
                <Filter size={10} /> Filtreli
              </span>
            )}
          </div>
          {(category || blockedOnly || debouncedSearch) && (
            <button
              onClick={() => { setCategory(''); setBlockedOnly(false); setSearch('') }}
              className="text-xs text-ink-300 hover:text-ink-200 underline">
              Filtreleri Temizle
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-1 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider w-8">#</th>
                <th className="px-4 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider">Domain</th>
                <th className="px-4 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider">Kategori</th>
                <th className="px-4 py-3 text-right text-xs text-ink-300 font-semibold uppercase tracking-wider">İstek</th>
                <th className="px-4 py-3 text-right text-xs text-ink-300 font-semibold uppercase tracking-wider">Engellenen</th>
                <th className="px-4 py-3 text-right text-xs text-ink-300 font-semibold uppercase tracking-wider">Veri</th>
                <th className="px-4 py-3 text-right text-xs text-ink-300 font-semibold uppercase tracking-wider">Kullanıcı</th>
                <th className="px-4 py-3 text-right text-xs text-ink-300 font-semibold uppercase tracking-wider">Cihaz</th>
                <th className="px-4 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider">Son Erişim</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={9} className="px-4 py-10 text-center text-ink-400 text-sm">Yükleniyor...</td></tr>
              ) : domains.length === 0 ? (
                <tr><td colSpan={9} className="px-4 py-10 text-center text-ink-400 text-sm">
                  {debouncedSearch || category || blockedOnly ? 'Filtreye uyan domain bulunamadı' : 'Hostname verisi yok — web filter veya SSL inspection etkin olmalı'}
                </td></tr>
              ) : domains.map((d: any, i: number) => {
                const blockPct = d.block_rate
                return (
                  <tr key={i} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-2.5 text-ink-400 text-xs">{i + 1}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <img
                          src={`https://www.google.com/s2/favicons?domain=${d.hostname}&sz=16`}
                          alt="" width={14} height={14}
                          className="opacity-70 flex-shrink-0"
                          onError={e => { (e.target as HTMLImageElement).style.display = 'none' }}
                        />
                        <span className="font-medium text-ink-100 text-xs">{d.hostname}</span>
                      </div>
                      {d.sample_ip && (
                        <p className="text-[10px] text-ink-400 font-mono pl-5 mt-0.5">{d.sample_ip}</p>
                      )}
                    </td>
                    <td className="px-4 py-2.5">{catBadge(d.category)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <span className="font-semibold text-ink-100">{fmt(d.sessions)}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {d.blocked > 0 ? (
                        <div>
                          <span className="font-semibold text-accent">{fmt(d.blocked)}</span>
                          <div className="mt-0.5 flex items-center justify-end gap-1">
                            <div className="h-1 w-12 bg-slate-100 rounded-full overflow-hidden">
                              <div className="h-full bg-[#E94B26] rounded-full" style={{ width: `${Math.min(blockPct, 100)}%` }} />
                            </div>
                            <span className="text-[10px] text-ink-400">%{blockPct}</span>
                          </div>
                        </div>
                      ) : (
                        <span className="text-ink-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right text-ink-300">{fmtBytes(d.bytes)}</td>
                    <td className="px-4 py-2.5 text-right text-ink-300">{d.unique_users}</td>
                    <td className="px-4 py-2.5 text-right text-ink-300">{d.unique_devices}</td>
                    <td className="px-4 py-2.5 text-ink-400 text-xs whitespace-nowrap">
                      {d.last_seen ? new Date(d.last_seen).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' }) : '-'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {domains.length > 0 && (
          <div className="px-4 py-3 border-t border-slate-200 bg-surface-1 text-xs text-ink-300">
            {fmt(domains.length)} domain · Toplam {fmt(domains.reduce((s: number, d: any) => s + d.sessions, 0))} istek ·
            Toplam {fmtBytes(domains.reduce((s: number, d: any) => s + d.bytes, 0))} veri
          </div>
        )}
      </div>
    </div>
  )
}
