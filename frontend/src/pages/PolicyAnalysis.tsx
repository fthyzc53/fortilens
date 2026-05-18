import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import {
  AlertTriangle, Moon, MinusCircle, Maximize2, Unlock, ShieldOff, Sparkles, FileText,
} from 'lucide-react'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'

function fmt(bytes: number) {
  if (!bytes) return '-'
  if (bytes > 1e12) return (bytes / 1e12).toFixed(2) + ' TB'
  if (bytes > 1e9)  return (bytes / 1e9).toFixed(2) + ' GB'
  if (bytes > 1e6)  return (bytes / 1e6).toFixed(1) + ' MB'
  return (bytes / 1e3).toFixed(0) + ' KB'
}

function pct(a: number, total: number) {
  if (!total) return '0'
  return ((a / total) * 100).toFixed(1)
}

// ─── Flag tanımları ──────────────────────────────────────────────────────────
const FLAG_META: Record<string, { label: string; icon: any; color: string; bg: string; border: string; text: string; desc: string }> = {
  dormant: {
    label: 'Gölgede',
    icon: Moon,
    color: '#8b5cf6',
    bg: 'bg-purple-50', border: 'border-purple-200', text: 'text-purple-700',
    desc: 'Uzun pencerede hit alıyordu, son kısa pencerede 0 hit — yukarıdaki bir kural tarafından gölgelenmiş olabilir.',
  },
  low_usage: {
    label: 'Az Kullanım',
    icon: MinusCircle,
    color: '#64748b',
    bg: 'bg-slate-50', border: 'border-slate-200', text: 'text-slate-700',
    desc: 'Son pencerede çok az hit aldı — devre dışı bırakma veya birleştirme adayı.',
  },
  too_broad: {
    label: 'Çok Geniş',
    icon: Maximize2,
    color: '#f59e0b',
    bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700',
    desc: 'Çok fazla farklı src/dst IP ve uygulama — any-any benzeri, daraltılmalı.',
  },
  no_blocks: {
    label: 'Engel Yok',
    icon: Unlock,
    color: '#3b82f6',
    bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700',
    desc: 'Yoğun trafik var ama hiç engelleme yok — denetim veya UTM profili eksik olabilir.',
  },
  high_block_rate: {
    label: 'Yüksek Engel',
    icon: ShieldOff,
    color: '#dc2626',
    bg: 'bg-red-50', border: 'border-red-200', text: 'text-red-700',
    desc: 'Hit\'lerin %90+\'ı engellendi — kural yanlış konfigure ya da koruma kuralı.',
  },
}

export default function PolicyAnalysis() {
  const navigate = useNavigate()
  const { selectedDevice } = useDeviceStore()
  const [policies, setPolicies]   = useState<any[]>([])
  const [insights, setInsights]   = useState<any[]>([])
  const [summary, setSummary]     = useState<any>(null)
  const [hours, setHours]         = useState(24)
  const [compareHours, setCompareHours] = useState(168)
  const [search, setSearch]       = useState('')
  const [sort, setSort]           = useState<'hits' | 'blocked' | 'bytes'>('hits')
  const [flagFilter, setFlagFilter] = useState<string | null>(null)
  const [showAllPolicies, setShowAllPolicies] = useState(true)

  useEffect(() => {
    const params: Record<string, any> = { hours, limit: 100 }
    if (selectedDevice) params.device_id = selectedDevice
    api.get('/dashboard/policy-stats', { params }).then(r => setPolicies(r.data)).catch(() => {})
  }, [selectedDevice, hours])

  useEffect(() => {
    const params: Record<string, any> = { hours, compare_hours: compareHours }
    if (selectedDevice) params.device_id = selectedDevice
    api.get('/dashboard/policy-insights', { params }).then(r => {
      setInsights(r.data.insights || [])
      setSummary(r.data.summary || null)
    }).catch(() => { setInsights([]); setSummary(null) })
  }, [selectedDevice, hours, compareHours])

  // Insight'ları policy_name ile lookup için
  const insightByName = useMemo(() => {
    const m = new Map<string, any>()
    insights.forEach(i => m.set(`${i.policy_name}|${i.policy_id}`, i))
    return m
  }, [insights])

  const filtered = useMemo(() => {
    const base = showAllPolicies ? policies : insights.map(i => {
      // Insight'larda kısa pencerede 0 hit olabilir; policy_stats listesinde olmayanlar için fallback
      const matching = policies.find(p => p.policy_name === i.policy_name && p.policy_id === i.policy_id)
      return matching || {
        policy_name: i.policy_name, policy_id: i.policy_id,
        hits: i.hits_short, blocked: i.blocked_short, allowed: (i.hits_short - i.blocked_short),
        bytes: i.bytes_short, unique_src: i.unique_src, src_intfs: [], dst_intfs: [], unique_dst: i.unique_dst,
      }
    })
    return base
      .filter(p => !search || (p.policy_name || '').toLowerCase().includes(search.toLowerCase()))
      .filter(p => {
        if (!flagFilter) return true
        const ins = insightByName.get(`${p.policy_name}|${p.policy_id}`)
        return ins && ins.flags.includes(flagFilter)
      })
      .sort((a, b) => (b[sort] || 0) - (a[sort] || 0))
  }, [policies, insights, search, sort, flagFilter, showAllPolicies, insightByName])

  const topChart = filtered.slice(0, 10).map(p => ({
    name: !p.policy_name ? '—' : (p.policy_name.length > 20 ? p.policy_name.slice(0, 20) + '…' : p.policy_name),
    hits: p.hits, blocked: p.blocked, allowed: p.allowed,
  }))

  const totalHits    = policies.reduce((s, p) => s + (p.hits || 0), 0)
  const totalBlocked = policies.reduce((s, p) => s + (p.blocked || 0), 0)
  const totalBytes   = policies.reduce((s, p) => s + (p.bytes || 0), 0)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-xl font-bold text-ink-100">Politika Analizi</h2>
          <p className="text-xs text-ink-400 mt-0.5">
            Kullanım istatistikleri + shadow rule / dormant / too-broad / no-blocks tespiti
          </p>
        </div>
        <div className="flex items-center gap-3">
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Politika ara…"
            aria-label="Politika arama"
            className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 w-48 focus:outline-none focus:ring-2 focus:ring-accent" />
          <select value={hours} onChange={e => setHours(+e.target.value)}
            aria-label="Kısa pencere"
            className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-accent">
            <option value={6}>Son 6 saat</option>
            <option value={24}>Son 24 saat</option>
            <option value={48}>Son 48 saat</option>
            <option value={168}>Son 7 gün</option>
          </select>
          <select value={compareHours} onChange={e => setCompareHours(+e.target.value)}
            aria-label="Karşılaştırma penceresi"
            title="Dormant tespiti için uzun pencere"
            className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-accent">
            <option value={168}>vs son 7 gün</option>
            <option value={336}>vs son 14 gün</option>
            <option value={720}>vs son 30 gün</option>
          </select>
        </div>
      </div>

      {/* Özet kartlar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Toplam Politika',  value: policies.length, color: '#60A5FA' },
          { label: 'Toplam Eşleşme',   value: totalHits.toLocaleString(),    color: '#1e293b' },
          { label: 'Engellenen',       value: totalBlocked.toLocaleString(), color: '#EF4444',
            sub: `%${pct(totalBlocked, totalHits)} engel oranı` },
          { label: 'Toplam Trafik',    value: fmt(totalBytes), color: '#80BC00' },
        ].map(c => (
          <div key={c.label} className="bg-surface-1 rounded-xl border border-slate-200 p-5 shadow-sm">
            <p className="text-xs text-ink-300 uppercase tracking-wider font-medium">{c.label}</p>
            <p className="text-2xl font-bold mt-1" style={{ color: c.color }}>{c.value}</p>
            {c.sub && <p className="text-xs text-ink-400 mt-0.5">{c.sub}</p>}
          </div>
        ))}
      </div>

      {/* Optimizasyon önerileri */}
      {summary && (
        <div className="bg-surface-1 border border-slate-200 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Sparkles size={16} className="text-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-ink-200">Optimizasyon Önerileri</h3>
              {summary.total_with_issues > 0 && (
                <span className="text-[10px] bg-red-100 text-red-700 px-1.5 py-0.5 rounded-full font-semibold">
                  {summary.total_with_issues} öneri
                </span>
              )}
            </div>
            {flagFilter && (
              <button onClick={() => setFlagFilter(null)}
                className="text-xs text-ink-400 hover:text-ink-200">Filtreyi temizle ✕</button>
            )}
          </div>

          {summary.total_with_issues === 0 ? (
            <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              ✓ Optimizasyon gerektiren politika bulunamadı. Kural seti seçilen pencerede sağlıklı görünüyor.
            </p>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
              {Object.entries(FLAG_META).map(([flag, meta]) => {
                const count = summary.by_flag?.[flag] ?? 0
                const Icon = meta.icon
                const active = flagFilter === flag
                return (
                  <button key={flag}
                    onClick={() => setFlagFilter(active ? null : flag)}
                    disabled={count === 0}
                    aria-pressed={active}
                    title={meta.desc}
                    className={`text-left p-3 rounded-lg border transition-all ${
                      count === 0
                        ? 'opacity-40 cursor-not-allowed border-slate-200'
                        : active
                          ? `${meta.bg} ${meta.border} ring-2 ring-offset-1`
                          : `${meta.bg} ${meta.border} hover:shadow-md`
                    }`}
                    style={active ? { ['--tw-ring-color' as any]: meta.color } : {}}>
                    <div className="flex items-center gap-2 mb-1">
                      <Icon size={14} className={meta.text} aria-hidden="true" />
                      <span className={`text-xs font-semibold ${meta.text}`}>{meta.label}</span>
                    </div>
                    <p className="text-2xl font-bold" style={{ color: meta.color }}>{count}</p>
                    <p className="text-[10px] text-ink-400 mt-1 line-clamp-2">{meta.desc}</p>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Top 10 chart */}
      {topChart.length > 0 && (
        <div className="bg-surface-1 rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <h3 className="text-sm font-semibold text-ink-200">
              {flagFilter ? `${FLAG_META[flagFilter].label} — Top 10` : 'En Çok Eşleşen İlk 10 Politika'}
            </h3>
            <div className="flex gap-2">
              {(['hits', 'blocked', 'bytes'] as const).map(s => (
                <button key={s} onClick={() => setSort(s)}
                  aria-pressed={sort === s}
                  className={`text-xs px-2.5 py-1 rounded-full font-medium transition-colors ${
                    sort === s ? 'bg-red-50 text-red-700' : 'text-ink-300 hover:bg-slate-100'
                  }`}>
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
              <Bar dataKey="allowed" stackId="a" fill="#10B981" name="İzin" />
              <Bar dataKey="blocked" stackId="a" fill="#EF4444" radius={[0, 4, 4, 0]} name="Engel" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Politika tablosu */}
      <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-3">
            <h3 className="text-sm font-semibold text-ink-200">Politika Detayı</h3>
            <label className="text-xs text-ink-400 flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={showAllPolicies}
                onChange={e => setShowAllPolicies(e.target.checked)}
                className="rounded border-slate-300 text-accent focus:ring-accent" />
              Tümünü göster
            </label>
          </div>
          <span className="text-xs text-ink-400">{filtered.length} politika</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-1 border-b border-slate-200">
              <tr>
                {['#', 'Politika', 'Bayraklar', 'Eşleşme', 'İzin', 'Engel', 'Engel %', 'Kaynak IP', 'Trafik', ''].map((h, i) => (
                  <th key={i} scope="col" className="px-3 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p, i) => {
                const blockPct = parseFloat(pct(p.blocked, p.hits))
                const ins = insightByName.get(`${p.policy_name}|${p.policy_id}`)
                return (
                  <tr key={i} className={`hover:bg-slate-50 transition-colors ${ins ? 'bg-amber-50/30' : ''}`}>
                    <td className="px-3 py-2.5 text-ink-400 text-xs">{i + 1}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-ink-100 text-xs">{p.policy_name || '—'}</div>
                      {p.policy_id > 0 && <div className="text-ink-400 text-xs">ID: {p.policy_id}</div>}
                    </td>
                    <td className="px-3 py-2.5">
                      {ins && ins.flags.length > 0 ? (
                        <div className="flex items-center gap-1 flex-wrap">
                          {ins.flags.map((f: string) => {
                            const meta = FLAG_META[f]
                            if (!meta) return null
                            const Icon = meta.icon
                            return (
                              <span key={f} title={meta.desc}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold border ${meta.bg} ${meta.border} ${meta.text}`}>
                                <Icon size={9} aria-hidden="true" /> {meta.label}
                              </span>
                            )
                          })}
                        </div>
                      ) : <span className="text-ink-500 text-xs">—</span>}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-ink-200">{(p.hits || 0).toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-emerald-700 font-medium">{(p.allowed || 0).toLocaleString()}</td>
                    <td className="px-3 py-2.5 font-medium" style={{ color: p.blocked > 0 ? '#EF4444' : '#94a3b8' }}>
                      {(p.blocked || 0).toLocaleString()}
                    </td>
                    <td className="px-3 py-2.5">
                      {p.hits > 0 && (
                        <div className="flex items-center gap-1.5">
                          <div className="w-16 bg-slate-100 rounded-full h-1.5">
                            <div className="h-1.5 rounded-full" style={{
                              width: `${Math.min(blockPct, 100)}%`,
                              backgroundColor: blockPct > 50 ? '#EF4444' : blockPct > 20 ? '#f59e0b' : '#10B981'
                            }} />
                          </div>
                          <span className="text-xs text-ink-300">{blockPct.toFixed(0)}%</span>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-ink-300">{(p.unique_src || 0).toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-xs text-ink-300">{fmt(p.bytes)}</td>
                    <td className="px-3 py-2.5">
                      <button onClick={() => navigate(`/logs?q=${encodeURIComponent(p.policy_name || '')}&hours=${hours}`)}
                        title="Bu politikaya ait logları aç"
                        aria-label={`${p.policy_name} loglarını görüntüle`}
                        className="text-ink-400 hover:text-accent transition-colors">
                        <FileText size={13} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                )
              })}
              {filtered.length === 0 && (
                <tr><td colSpan={10} className="px-4 py-8 text-center text-ink-400">
                  {search || flagFilter ? 'Filtreyle eşleşen politika yok.' : 'Veri yükleniyor…'}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
