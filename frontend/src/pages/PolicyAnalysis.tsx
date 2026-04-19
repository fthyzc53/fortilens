import { useEffect, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'

function fmt(bytes: number) {
  if (!bytes) return '-'
  if (bytes > 1e12) return (bytes / 1e12).toFixed(2) + ' TB'
  if (bytes > 1e9) return (bytes / 1e9).toFixed(2) + ' GB'
  if (bytes > 1e6) return (bytes / 1e6).toFixed(1) + ' MB'
  return (bytes / 1e3).toFixed(0) + ' KB'
}

function pct(a: number, total: number) {
  if (!total) return '0'
  return ((a / total) * 100).toFixed(1)
}

export default function PolicyAnalysis() {
  const { selectedDevice } = useDeviceStore()
  const [policies, setPolicies] = useState<any[]>([])
  const [stats, setStats] = useState<any>(null)
  const [hours, setHours] = useState(24)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'hits' | 'blocked' | 'bytes'>('hits')

  useEffect(() => {
    const params: Record<string, any> = { hours, limit: 100 }
    if (selectedDevice) params.device_id = selectedDevice
    Promise.all([
      api.get('/dashboard/policy-stats', { params }),
      api.get('/dashboard/stats', { params })
    ]).then(([p, s]) => { setPolicies(p.data); setStats(s.data) })
  }, [selectedDevice, hours])

  const filtered = policies
    .filter(p => !search || p.policy_name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => b[sort] - a[sort])

  const topChart = filtered.slice(0, 10).map(p => ({
    name: !p.policy_name ? '—' : (p.policy_name.length > 20 ? p.policy_name.slice(0, 20) + '…' : p.policy_name),
    hits: p.hits,
    blocked: p.blocked,
    allowed: p.allowed,
  }))

  const totalHits = policies.reduce((s, p) => s + p.hits, 0)
  const totalBlocked = policies.reduce((s, p) => s + p.blocked, 0)
  const totalBytes = policies.reduce((s, p) => s + p.bytes, 0)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-ink-100">Politika Analizi</h2>
        <div className="flex items-center gap-3">
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Politika ara…"
            className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 w-48 focus:outline-none focus:ring-2 focus:ring-accent" />
          <select value={hours} onChange={e => setHours(+e.target.value)}
            className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-accent">
            <option value={6}>Son 6 saat</option>
            <option value={24}>Son 24 saat</option>
            <option value={48}>Son 48 saat</option>
            <option value={168}>Son 7 gün</option>
          </select>
        </div>
      </div>

      {/* Özet kartlar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Toplam Politika', value: policies.length, color: '#60A5FA' },
          { label: 'Toplam Eşleşme', value: totalHits.toLocaleString(), color: '#1e293b' },
          { label: 'Engellenen', value: totalBlocked.toLocaleString(), color: '#EF4444',
            sub: `%${pct(totalBlocked, totalHits)} engel oranı` },
          { label: 'Toplam Trafik', value: fmt(totalBytes), color: '#80BC00' },
        ].map(c => (
          <div key={c.label} className="bg-surface-1 rounded-xl border border-slate-200 p-5 shadow-sm">
            <p className="text-xs text-ink-300 uppercase tracking-wider font-medium">{c.label}</p>
            <p className="text-2xl font-bold mt-1" style={{ color: c.color }}>{c.value}</p>
            {c.sub && <p className="text-xs text-ink-400 mt-0.5">{c.sub}</p>}
          </div>
        ))}
      </div>

      {/* Top 10 chart */}
      {topChart.length > 0 && (
        <div className="bg-surface-1 rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-ink-200">En Çok Eşleşen İlk 10 Politika</h3>
            <div className="flex gap-2">
              {(['hits', 'blocked', 'bytes'] as const).map(s => (
                <button key={s} onClick={() => setSort(s)}
                  className={`text-xs px-2.5 py-1 rounded-full font-medium transition-colors ${sort === s ? 'bg-orange-50 text-[#C93E1C]' : 'text-ink-300 hover:bg-slate-100'}`}>
                  {s === 'hits' ? 'Eşleşme' : s === 'blocked' ? 'Engel' : 'Trafik'}
                </button>
              ))}
            </div>
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={topChart} layout="vertical" margin={{ left: 0, right: 20 }}>
              <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={v => v.toLocaleString()} />
              <YAxis type="category" dataKey="name" width={160} tick={{ fill: '#475569', fontSize: 11 }} />
              <Tooltip formatter={(v: number) => v.toLocaleString()}
                contentStyle={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8 }} />
              <Bar dataKey="allowed" stackId="a" fill="#80BC00" radius={[0, 0, 0, 0]} name="İzin" />
              <Bar dataKey="blocked" stackId="a" fill="#EF4444" radius={[0, 4, 4, 0]} name="Engel" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Politika tablosu */}
      <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink-200">Politika Detayı</h3>
          <span className="text-xs text-ink-400">{filtered.length} politika</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-1 border-b border-slate-200">
              <tr>
                {['#', 'Politika Adı', 'Eşleşme', 'İzin', 'Engel', 'Engel %', 'Kaynak Arabirim', 'Hedef Arabirim', 'Unique Src IP', 'Trafik'].map(h => (
                  <th key={h} className="px-3 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p, i) => {
                const blockPct = parseFloat(pct(p.blocked, p.hits))
                return (
                  <tr key={i} className="hover:bg-slate-50 transition-colors">
                    <td className="px-3 py-2.5 text-ink-400 text-xs">{i + 1}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-ink-100 text-xs">{p.policy_name}</div>
                      {p.policy_id > 0 && <div className="text-ink-400 text-xs">ID: {p.policy_id}</div>}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-ink-200">{p.hits?.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-green-700 font-medium">{p.allowed?.toLocaleString()}</td>
                    <td className="px-3 py-2.5 font-medium" style={{ color: p.blocked > 0 ? '#EF4444' : '#94a3b8' }}>
                      {p.blocked?.toLocaleString()}
                    </td>
                    <td className="px-3 py-2.5">
                      {p.hits > 0 && (
                        <div className="flex items-center gap-1.5">
                          <div className="w-16 bg-slate-100 rounded-full h-1.5">
                            <div className="h-1.5 rounded-full" style={{
                              width: `${Math.min(blockPct, 100)}%`,
                              backgroundColor: blockPct > 50 ? '#EF4444' : blockPct > 20 ? '#f59e0b' : '#80BC00'
                            }} />
                          </div>
                          <span className="text-xs text-ink-300">{blockPct.toFixed(0)}%</span>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-ink-300">{p.src_intfs?.join(', ') || '-'}</td>
                    <td className="px-3 py-2.5 text-xs text-ink-300">{p.dst_intfs?.join(', ') || '-'}</td>
                    <td className="px-3 py-2.5 text-xs text-ink-300">{p.unique_src?.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-xs text-ink-300">{fmt(p.bytes)}</td>
                  </tr>
                )
              })}
              {filtered.length === 0 && (
                <tr><td colSpan={10} className="px-4 py-8 text-center text-ink-400">
                  {search ? 'Arama sonucu bulunamadı.' : 'Veri yükleniyor…'}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
