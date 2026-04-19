import { useEffect, useState } from 'react'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'
import { Globe, Shield, ArrowUpDown, Wifi } from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, Legend
} from 'recharts'

// ISO-2 kodundan bayrak emoji üret
function flag(name: string): string {
  const map: Record<string, string> = {
    'Turkey': '🇹🇷', 'United States': '🇺🇸', 'Germany': '🇩🇪', 'China': '🇨🇳',
    'Russia': '🇷🇺', 'United Kingdom': '🇬🇧', 'France': '🇫🇷', 'Netherlands': '🇳🇱',
    'Japan': '🇯🇵', 'South Korea': '🇰🇷', 'India': '🇮🇳', 'Brazil': '🇧🇷',
    'Canada': '🇨🇦', 'Australia': '🇦🇺', 'Singapore': '🇸🇬', 'Hong Kong': '🇭🇰',
    'Italy': '🇮🇹', 'Spain': '🇪🇸', 'Poland': '🇵🇱', 'Ukraine': '🇺🇦',
    'Romania': '🇷🇴', 'Bulgaria': '🇧🇬', 'Czech Republic': '🇨🇿', 'Sweden': '🇸🇪',
    'Norway': '🇳🇴', 'Denmark': '🇩🇰', 'Finland': '🇫🇮', 'Switzerland': '🇨🇭',
    'Austria': '🇦🇹', 'Belgium': '🇧🇪', 'Portugal': '🇵🇹', 'Greece': '🇬🇷',
    'Iran': '🇮🇷', 'Pakistan': '🇵🇰', 'Vietnam': '🇻🇳', 'Thailand': '🇹🇭',
    'Indonesia': '🇮🇩', 'Malaysia': '🇲🇾', 'Bangladesh': '🇧🇩',
    'Egypt': '🇪🇬', 'Nigeria': '🇳🇬', 'South Africa': '🇿🇦', 'Kenya': '🇰🇪',
    'Saudi Arabia': '🇸🇦', 'UAE': '🇦🇪', 'United Arab Emirates': '🇦🇪',
    'Israel': '🇮🇱', 'Mexico': '🇲🇽', 'Argentina': '🇦🇷', 'Colombia': '🇨🇴',
    'Chile': '🇨🇱', 'Kazakhstan': '🇰🇿', 'Belarus': '🇧🇾', 'Serbia': '🇷🇸',
    'Croatia': '🇭🇷', 'Hungary': '🇭🇺', 'Slovakia': '🇸🇰', 'Lithuania': '🇱🇹',
    'Latvia': '🇱🇻', 'Estonia': '🇪🇪', 'Moldova': '🇲🇩', 'Georgia': '🇬🇪',
    'Armenia': '🇦🇲', 'Azerbaijan': '🇦🇿',
  }
  return map[name] || '🌐'
}

function fmt(bytes: number) {
  if (!bytes) return '-'
  if (bytes >= 1e9) return (bytes / 1e9).toFixed(1) + ' GB'
  if (bytes >= 1e6) return (bytes / 1e6).toFixed(1) + ' MB'
  return (bytes / 1e3).toFixed(0) + ' KB'
}

function blockRate(blocked: number, sessions: number) {
  if (!sessions) return 0
  return Math.round((blocked / sessions) * 100)
}

interface CountryRow {
  country: string
  sessions: number
  blocked: number
  bytes: number
  unique_ips: number
}

function ThreatBadge({ rate }: { rate: number }) {
  const cls = rate >= 80 ? 'bg-orange-50 text-[#C93E1C]' :
              rate >= 40 ? 'bg-orange-100 text-orange-700' :
              rate >= 10 ? 'bg-yellow-100 text-yellow-700' :
                           'bg-green-100 text-green-600'
  return (
    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${cls}`}>
      {rate}%
    </span>
  )
}

function CountryTable({ data, label }: { data: CountryRow[]; label: string }) {
  return (
    <div className="bg-surface-1 rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-5 py-3 border-b border-slate-200 bg-surface-1">
        <h3 className="text-sm font-semibold text-ink-200">{label}</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-surface-1 border-b border-slate-200">
            <tr>
              {['#', 'Ülke', 'Oturum', 'Engellenen', 'Engelleme Oranı', 'Veri', 'Benzersiz IP'].map(h => (
                <th key={h} className="px-4 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.map((row, i) => {
              const rate = blockRate(row.blocked, row.sessions)
              return (
                <tr key={row.country} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-2.5 text-ink-400 text-xs font-mono">{i + 1}</td>
                  <td className="px-4 py-2.5">
                    <span className="mr-2 text-base">{flag(row.country)}</span>
                    <span className="text-ink-100 font-medium text-sm">{row.country}</span>
                  </td>
                  <td className="px-4 py-2.5 text-ink-200 font-mono text-xs">{row.sessions?.toLocaleString()}</td>
                  <td className="px-4 py-2.5 text-accent font-mono text-xs">{row.blocked?.toLocaleString()}</td>
                  <td className="px-4 py-2.5"><ThreatBadge rate={rate} /></td>
                  <td className="px-4 py-2.5 text-ink-300 text-xs">{fmt(row.bytes)}</td>
                  <td className="px-4 py-2.5 text-ink-300 text-xs">{row.unique_ips?.toLocaleString()}</td>
                </tr>
              )
            })}
            {data.length === 0 && (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-ink-400">Veri bulunamadı.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const COLORS = ['#60A5FA', '#80BC00', '#EF4444', '#8b5cf6', '#f59e0b',
                '#06b6d4', '#ec4899', '#10b981', '#f97316', '#6366f1']

function CountryChart({ data, title }: { data: CountryRow[]; title: string }) {
  const top10 = data.slice(0, 10).map(d => ({
    name: d.country.length > 12 ? d.country.slice(0, 12) + '…' : d.country,
    fullName: d.country,
    allowed: d.sessions - d.blocked,
    blocked: d.blocked,
  }))

  return (
    <div className="bg-surface-1 rounded-xl border border-slate-200 shadow-sm p-5">
      <h3 className="text-sm font-semibold text-ink-200 mb-4">{title} (İlk 10)</h3>
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={top10} layout="vertical" margin={{ top: 0, right: 20, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
          <XAxis type="number" tick={{ fontSize: 11, fill: '#94a3b8' }} />
          <YAxis dataKey="name" type="category" width={90} tick={{ fontSize: 11, fill: '#64748b' }} />
          <Tooltip
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null
              const full = payload[0]?.payload?.fullName || label
              return (
                <div className="bg-surface-1 border border-slate-200 rounded-lg p-3 text-xs shadow-md">
                  <p className="font-semibold text-ink-200 mb-1">{full}</p>
                  {payload.map((p: any) => (
                    <p key={p.dataKey} style={{ color: p.fill }}>
                      {p.dataKey === 'allowed' ? 'İzin Verilen' : 'Engellenen'}: {(p.value as number).toLocaleString()}
                    </p>
                  ))}
                </div>
              )
            }}
          />
          <Legend formatter={v => v === 'allowed' ? 'İzin Verilen' : 'Engellenen'} wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="allowed" stackId="a" fill="#80BC00" radius={[0, 0, 0, 0]} />
          <Bar dataKey="blocked" stackId="a" fill="#EF4444" radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export default function GeoThreatMap() {
  const { selectedDevice } = useDeviceStore()
  const [tab, setTab] = useState<'src' | 'dst'>('src')
  const [hours, setHours] = useState(24)
  const [srcData, setSrcData] = useState<CountryRow[]>([])
  const [dstData, setDstData] = useState<CountryRow[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    setLoading(true)
    api.get('/dashboard/geo-stats', {
      params: {
        ...(selectedDevice ? { device_id: selectedDevice } : {}),
        hours,
        limit: 30,
      }
    }).then(r => {
      setSrcData(r.data.src_countries || [])
      setDstData(r.data.dst_countries || [])
    }).finally(() => setLoading(false))
  }, [selectedDevice, hours])

  const data = tab === 'src' ? srcData : dstData
  const totalSessions = data.reduce((s, d) => s + d.sessions, 0)
  const totalBlocked = data.reduce((s, d) => s + d.blocked, 0)
  const totalIPs = data.reduce((s, d) => s + d.unique_ips, 0)

  return (
    <div className="space-y-6">
      {/* Başlık */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-ink-100">Coğrafi Trafik Haritası</h2>
          <p className="text-sm text-ink-300 mt-0.5">Kaynak ve hedef ülke bazlı trafik analizi</p>
        </div>
        <select value={hours} onChange={e => setHours(+e.target.value)}
          className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-accent">
          <option value={1}>Son 1 saat</option>
          <option value={6}>Son 6 saat</option>
          <option value={24}>Son 24 saat</option>
          <option value={168}>Son 7 gün</option>
          <option value={720}>Son 30 gün</option>
        </select>
      </div>

      {/* Özet kartlar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface-1 rounded-xl border border-slate-200 p-5 shadow-sm flex items-center gap-4">
          <div className="p-3 rounded-xl" style={{ backgroundColor: '#0060A815' }}>
            <Globe size={22} style={{ color: '#60A5FA' }} />
          </div>
          <div>
            <p className="text-xs text-ink-300 uppercase tracking-wider font-medium">Benzersiz Ülke</p>
            <p className="text-2xl font-bold text-ink-100 mt-0.5">{data.length}</p>
          </div>
        </div>
        <div className="bg-surface-1 rounded-xl border border-slate-200 p-5 shadow-sm flex items-center gap-4">
          <div className="p-3 rounded-xl" style={{ backgroundColor: '#80BC0015' }}>
            <Wifi size={22} style={{ color: '#80BC00' }} />
          </div>
          <div>
            <p className="text-xs text-ink-300 uppercase tracking-wider font-medium">Toplam Oturum</p>
            <p className="text-2xl font-bold text-ink-100 mt-0.5">{totalSessions.toLocaleString()}</p>
          </div>
        </div>
        <div className="bg-surface-1 rounded-xl border border-slate-200 p-5 shadow-sm flex items-center gap-4">
          <div className="p-3 rounded-xl" style={{ backgroundColor: '#E94B2615' }}>
            <Shield size={22} style={{ color: '#EF4444' }} />
          </div>
          <div>
            <p className="text-xs text-ink-300 uppercase tracking-wider font-medium">Engellenen</p>
            <p className="text-2xl font-bold text-ink-100 mt-0.5">{totalBlocked.toLocaleString()}</p>
          </div>
        </div>
        <div className="bg-surface-1 rounded-xl border border-slate-200 p-5 shadow-sm flex items-center gap-4">
          <div className="p-3 rounded-xl" style={{ backgroundColor: '#8b5cf615' }}>
            <ArrowUpDown size={22} style={{ color: '#8b5cf6' }} />
          </div>
          <div>
            <p className="text-xs text-ink-300 uppercase tracking-wider font-medium">Benzersiz IP</p>
            <p className="text-2xl font-bold text-ink-100 mt-0.5">{totalIPs.toLocaleString()}</p>
          </div>
        </div>
      </div>

      {/* Sekme geçişi */}
      <div className="flex gap-1 bg-surface-1 border border-slate-200 rounded-lg p-1 w-fit shadow-sm">
        <button
          onClick={() => setTab('src')}
          className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
            tab === 'src' ? 'bg-[#0060A8] text-white shadow-sm' : 'text-ink-300 hover:bg-slate-100'
          }`}
        >
          Kaynak Ülkeler
        </button>
        <button
          onClick={() => setTab('dst')}
          className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
            tab === 'dst' ? 'bg-[#0060A8] text-white shadow-sm' : 'text-ink-300 hover:bg-slate-100'
          }`}
        >
          Hedef Ülkeler
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-32 text-ink-400 text-sm">Yükleniyor…</div>
      ) : (
        <div className="space-y-6">
          {/* Bar chart */}
          <CountryChart
            data={data}
            title={tab === 'src' ? 'Kaynak Ülke Trafiği' : 'Hedef Ülke Trafiği'}
          />

          {/* Detay tablosu */}
          <CountryTable
            data={data}
            label={tab === 'src'
              ? `Kaynak Ülkeler — Gelen trafik kaynakları (${data.length} ülke)`
              : `Hedef Ülkeler — Giden trafik hedefleri (${data.length} ülke)`
            }
          />
        </div>
      )}
    </div>
  )
}
