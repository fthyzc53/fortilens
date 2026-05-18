import { useEffect, useState, useCallback } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  AreaChart, Area, PieChart, Pie, Cell, Legend, ComposedChart,
} from 'recharts'
import { useNavigate } from 'react-router-dom'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'
import { fmtBytes, fmtDate, fmtHour } from '../utils/fmt'
import { RefreshCw, Wifi, WifiOff, ChevronDown, TrendingUp, TrendingDown, Activity, Shield, Users as UsersIcon, Database } from 'lucide-react'
import DateFilter, { DateParams } from '../components/DateFilter'
import { KpiSkeleton } from '../components/Skeleton'

const fmt = fmtBytes

// ─── KPI Card ────────────────────────────────────────────────────────────────
function KpiCard({ label, value, sub, tone, icon: Icon, trend }: {
  label: string
  value: string | number
  sub?: string
  tone?: 'accent' | 'blue' | 'green' | 'amber' | 'ink'
  icon?: any
  trend?: 'up' | 'down' | null
}) {
  const toneMap: Record<string, string> = {
    accent: 'text-[#DC2626]',
    blue:   'text-blue-600',
    green:  'text-emerald-600',
    amber:  'text-amber-600',
    ink:    'text-slate-900',
  }
  const color = toneMap[tone || 'ink']
  return (
    <div className="card card-hover p-4 group">
      <div className="flex items-center justify-between mb-3">
        <span className="kpi-label">{label}</span>
        {Icon && <Icon size={14} className="text-slate-400 group-hover:text-slate-600 transition-colors" />}
      </div>
      <div className="flex items-end gap-2 min-w-0">
        <p className={`kpi-value ${color} truncate`} title={String(value)}>{value}</p>
        {trend === 'up'   && <TrendingUp   size={14} className="text-emerald-600 mb-2 shrink-0" />}
        {trend === 'down' && <TrendingDown size={14} className="text-[#DC2626] mb-2 shrink-0" />}
      </div>
      {sub && <p className="text-[11px] text-slate-500 mt-1 truncate" title={sub}>{sub}</p>}
    </div>
  )
}

const SEV_COLORS: Record<string, string> = {
  critical: '#DC2626', high: '#F97316', medium: '#F59E0B', low: '#64748B', info: '#3B82F6',
}
const PIE_COLORS = ['#DC2626', '#F97316', '#F59E0B', '#10B981', '#3B82F6', '#8B5CF6', '#EC4899', '#14B8A6']
const CHART_AXIS = { fill: '#64748B', fontSize: 11 }
const TOOLTIP_STYLE = { background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 8, color: '#1E293B', boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)' }

export default function Dashboard() {
  const { selectedDevice } = useDeviceStore()
  const [dateP, setDateP] = useState<DateParams>({ date: new Date().toISOString().slice(0, 10), hours: 24 })

  const [devicesOpen, setDevicesOpen]  = useState(false)
  const [stats, setStats]             = useState<any>(null)
  const [trend, setTrend]             = useState<any[]>([])
  const [apps, setApps]               = useState<any[]>([])
  const [sources, setSources]         = useState<any[]>([])
  const [countries, setCountries]     = useState<any[]>([])
  const [categories, setCategories]   = useState<any[]>([])
  const [devTraffic, setDevTraffic]   = useState<any[]>([])
  const [actionTrend, setActionTrend] = useState<any[]>([])
  const [threats, setThreats]         = useState<any[]>([])
  const [severity, setSeverity]       = useState<any[]>([])
  const [devices, setDevices]         = useState<any[]>([])
  const [lastRefresh, setLastRefresh] = useState(new Date())

  const load = useCallback(() => {
    const p: Record<string, any> = { hours: dateP.hours }
    if (dateP.date) p.date = dateP.date
    if (selectedDevice) p.device_id = selectedDevice
    api.get('/dashboard/stats',         { params: p }).then(r => setStats(r.data))
    api.get('/dashboard/trend',         { params: p }).then(r => setTrend(r.data))
    api.get('/dashboard/top-apps',      { params: p }).then(r => setApps(r.data))
    api.get('/dashboard/top-sources',   { params: p }).then(r => setSources(r.data))
    api.get('/dashboard/top-countries', { params: p }).then(r => setCountries(r.data))
    api.get('/dashboard/categories',    { params: p }).then(r => setCategories(r.data))
    api.get('/dashboard/device-traffic',{ params: p }).then(r => setDevTraffic(r.data))
    api.get('/dashboard/action-trend',  { params: p }).then(r => setActionTrend(r.data))
    api.get('/dashboard/recent-threats',{ params: { device_id: selectedDevice, limit: 8 } }).then(r => setThreats(r.data))
    api.get('/security/severity',  { params: p }).then(r => setSeverity(r.data)).catch(() => {})
    api.get('/devices').then(r => setDevices(r.data))
    setLastRefresh(new Date())
  }, [selectedDevice, dateP])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const t = setInterval(load, 60000)
    return () => clearInterval(t)
  }, [load])

  const navigate = useNavigate()
  const onlineCount  = devices.filter(d => d.online).length
  const offlineCount = devices.filter(d => !d.online).length
  const blockRate    = stats ? ((stats.blocked / (stats.total_sessions || 1)) * 100).toFixed(1) : '0.0'

  const devicesByLocation: Record<string, typeof devices> = {}
  const ungroupedDevices: typeof devices = []
  for (const d of devices) {
    if (d.location) {
      devicesByLocation[d.location] = devicesByLocation[d.location] ?? []
      devicesByLocation[d.location].push(d)
    } else {
      ungroupedDevices.push(d)
    }
  }
  const locationKeys = Object.keys(devicesByLocation).sort()

  return (
    <div className="space-y-5">

      {/* ── Toolbar ── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-semibold text-ink-100 tracking-tight">Operasyon Merkezi</h2>
          <p className="text-xs text-ink-400 mt-0.5">Canlı trafik ve güvenlik olayları — tüm cihazlar</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={load} className="btn-ghost">
            <RefreshCw size={13} /> Yenile
          </button>
          <span className="text-[11px] text-ink-500 font-mono">
            {lastRefresh.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}
          </span>
          <DateFilter value={dateP} onChange={setDateP} />
        </div>
      </div>

      {/* ── KPI Kartları ── */}
      <div className="grid grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-4">
        {stats ? (
          <>
            <KpiCard label="Toplam Oturum"  value={stats.total_sessions?.toLocaleString()} icon={Activity} />
            <KpiCard label="Engellenen"     value={stats.blocked?.toLocaleString()} tone="accent"
              sub={`%${blockRate} engel oranı`} icon={Shield} trend="down" />
            <KpiCard label="Toplam Trafik"  value={fmt(stats.total_bytes || 0)} tone="blue" icon={Database}
              sub="LAN+WAN+IPsec" />
            <KpiCard label="WAN Egress"     value={fmt(stats.wan_egress_bytes || 0)} tone="amber" icon={Database}
              sub="Sadece internet" />
            <KpiCard label="Benzersiz IP"   value={stats.unique_ips?.toLocaleString()} icon={UsersIcon} />
            <KpiCard label="Kullanıcılar"   value={stats.unique_users?.toLocaleString()} tone="green" icon={UsersIcon} />
          </>
        ) : (
          // İlk yükleme — KPI iskelet kartları
          Array.from({ length: 6 }).map((_, i) => <KpiSkeleton key={i} />)
        )}
      </div>

      {/* ── Cihaz durumu ── */}
      <div className="card">
        <button
          onClick={() => setDevicesOpen(o => !o)}
          className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50 transition-colors rounded-xl">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-ink-100">Cihaz Durumu</h3>
            <span className="badge badge-info">{devices.length}</span>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="flex items-center gap-1.5 text-emerald-600 font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]" /> {onlineCount} Active
            </span>
            <span className="flex items-center gap-1.5 text-ink-400 font-medium">
              <span className="w-2 h-2 rounded-full bg-ink-500" /> {offlineCount} Standby
            </span>
            <ChevronDown size={14} className={`text-ink-400 transition-transform ${devicesOpen ? 'rotate-180' : ''}`} />
          </div>
        </button>
        {devicesOpen && <div className="px-5 pb-5 pt-1">
          {devices.length === 0 ? (
            <p className="text-sm text-ink-400 text-center py-4">
              Henüz cihaz yok — FortiGate'inizi <span className="font-mono text-ink-200">&lt;FortiLens-IP&gt;:514</span> UDP adresine syslog yönlendirin.
            </p>
          ) : (
            <div className={`grid gap-3 ${locationKeys.length > 0 ? `grid-cols-1 sm:grid-cols-${Math.min(locationKeys.length + (ungroupedDevices.length > 0 ? 1 : 0), 4)}` : 'grid-cols-1'}`}>
              {locationKeys.map(loc => (
                <div key={loc} className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50">
                  <div className="px-3 py-2 bg-slate-50 border-b border-slate-200">
                    <p className="text-[10px] font-bold text-ink-400 uppercase tracking-widest">{loc}</p>
                  </div>
                  <div className="divide-y divide-white/5">
                    {devicesByLocation[loc].map(d => (
                      <div key={d.id} className="px-3 py-2.5 flex items-center gap-2.5">
                        {d.online
                          ? <Wifi size={13} className="text-emerald-600 flex-shrink-0" />
                          : <WifiOff size={13} className="text-ink-500 flex-shrink-0" />}
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-ink-100 truncate">{d.display_name}</p>
                          <p className="text-[10px] text-ink-500 truncate font-mono">{d.device_id}</p>
                        </div>
                        {d.ha_role && (
                          <span className={`badge ${d.ha_role === 'primary' ? 'badge-success' : 'badge-low'}`}>
                            {d.ha_role === 'primary' ? 'Active' : 'Standby'}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              {ungroupedDevices.length > 0 && (
                <div className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50">
                  <div className="px-3 py-2 bg-slate-50 border-b border-slate-200">
                    <p className="text-[10px] font-bold text-ink-400 uppercase tracking-widest">Diğer</p>
                  </div>
                  <div className="divide-y divide-white/5">
                    {ungroupedDevices.map(d => (
                      <div key={d.id} className="px-3 py-2.5 flex items-center gap-2.5">
                        {d.online
                          ? <Wifi size={13} className="text-emerald-600 flex-shrink-0" />
                          : <WifiOff size={13} className="text-ink-500 flex-shrink-0" />}
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-ink-100 truncate">{d.display_name}</p>
                          <p className="text-[10px] text-ink-500 truncate font-mono">{d.device_id}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>}
      </div>

      {/* ── Traffic + Allow/Block Trend ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="card p-5">
          <h3 className="text-sm font-semibold text-ink-100 mb-4">Trafik Trendi</h3>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={trend}>
              <defs>
                <linearGradient id="traffic" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.4}/>
                  <stop offset="95%" stopColor="#3B82F6" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <XAxis dataKey="hour" tick={CHART_AXIS} tickFormatter={v => fmtHour(v)} />
              <YAxis tick={CHART_AXIS} tickFormatter={v => fmt(v)} width={65} />
              <Tooltip formatter={(v: number) => [fmt(v), 'Trafik']} contentStyle={TOOLTIP_STYLE} />
              <Area type="monotone" dataKey="bytes" stroke="#3B82F6" fill="url(#traffic)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-semibold text-ink-100 mb-4">İzin / Engel Trendi</h3>
          <ResponsiveContainer width="100%" height={220}>
            <ComposedChart data={actionTrend}>
              <defs>
                <linearGradient id="allow" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10B981" stopOpacity={0.3}/>
                  <stop offset="95%" stopColor="#10B981" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <XAxis dataKey="hour" tick={CHART_AXIS} tickFormatter={v => fmtHour(v)} />
              <YAxis tick={CHART_AXIS} tickFormatter={v => v.toLocaleString()} width={55} />
              <Tooltip contentStyle={TOOLTIP_STYLE}
                formatter={(v: number, name: string) => [v.toLocaleString(), name === 'allowed' ? 'İzin' : 'Engel']} />
              <Area type="monotone" dataKey="allowed" stroke="#10B981" fill="url(#allow)" strokeWidth={2} name="İzin" />
              <Bar dataKey="blocked" fill="#EF4444" fillOpacity={0.8} radius={[2, 2, 0, 0]} name="Engel" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ── Apps + Severity ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="card p-5">
          <h3 className="text-sm font-semibold text-ink-100 mb-4">En Çok Kullanılan Uygulamalar</h3>
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={apps.slice(0, 8)} layout="vertical">
              <XAxis type="number" tick={CHART_AXIS} tickFormatter={v => fmt(v)} />
              <YAxis type="category" dataKey="app" tick={CHART_AXIS} width={100} />
              <Tooltip formatter={(v: number) => [fmt(v), 'Trafik']} contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="bytes" fill="#3B82F6" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-semibold text-ink-100 mb-4">Tehdit Şiddet Dağılımı</h3>
          {severity.length > 0 ? (
            <ResponsiveContainer width="100%" height={230}>
              <PieChart>
                <Pie data={severity} dataKey="count" nameKey="severity" cx="50%" cy="50%"
                  outerRadius={85} innerRadius={50} paddingAngle={2}
                  label={({ severity: s, percent }) => `${s} ${(percent * 100).toFixed(0)}%`}
                  labelLine={false}>
                  {severity.map((s: any, i: number) => (
                    <Cell key={i} fill={SEV_COLORS[s.severity] || '#64748B'} stroke="#FFFFFF" strokeWidth={2} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: number) => v.toLocaleString()} contentStyle={TOOLTIP_STYLE} />
                <Legend formatter={(value) => value.charAt(0).toUpperCase() + value.slice(1)}
                  wrapperStyle={{ fontSize: 11, color: '#9CA3AF' }} />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-[230px] text-ink-500 text-sm">
              Bu dönemde tehdit verisi yok
            </div>
          )}
        </div>
      </div>

      {/* ── Top IPs + Countries ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="card p-5">
          <h3 className="text-sm font-semibold text-ink-100 mb-3">En Aktif Kaynak IP'ler</h3>
          <table className="table-dark">
            <thead>
              <tr>
                {['IP', 'Trafik', 'Oturum', 'Engel'].map(h => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sources.map((s, i) => (
                <tr key={i}>
                  <td>
                    <button onClick={() => navigate(`/host/${s.src_ip}`)}
                      className="font-mono text-[#DC2626] hover:text-accent transition-colors text-xs">
                      {s.src_ip}
                    </button>
                  </td>
                  <td className="text-ink-200">{fmt(s.bytes)}</td>
                  <td className="text-ink-300">{s.sessions?.toLocaleString()}</td>
                  <td>
                    {s.blocked > 0
                      ? <span className="badge badge-critical">{s.blocked}</span>
                      : <span className="text-ink-500">—</span>}
                  </td>
                </tr>
              ))}
              {sources.length === 0 && (
                <tr><td colSpan={4} className="py-6 text-center text-ink-500">Veri yok</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-semibold text-ink-100 mb-4">Hedef Ülkeler</h3>
          {countries.length > 0 ? (
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={countries.slice(0, 8)} layout="vertical">
                <XAxis type="number" tick={CHART_AXIS} tickFormatter={v => v.toLocaleString()} />
                <YAxis type="category" dataKey="country" tick={CHART_AXIS} width={90} />
                <Tooltip formatter={(v: number) => v.toLocaleString()} contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="sessions" fill="#10B981" radius={[0, 4, 4, 0]} name="Oturum" />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-[230px] text-ink-500 text-sm">
              Ülke verisi yok (dst_country alanı boş)
            </div>
          )}
        </div>
      </div>

      {/* ── Categories + Device Traffic ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="card p-5">
          <h3 className="text-sm font-semibold text-ink-100 mb-4">Web Filtre Kategorileri</h3>
          {categories.length > 0 ? (
            <ResponsiveContainer width="100%" height={230}>
              <PieChart>
                <Pie data={categories.slice(0, 8)} dataKey="sessions" nameKey="category"
                  cx="50%" cy="50%" outerRadius={85} innerRadius={40} paddingAngle={2}>
                  {categories.slice(0, 8).map((_: any, i: number) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} stroke="#FFFFFF" strokeWidth={2} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: number) => v.toLocaleString()} contentStyle={TOOLTIP_STYLE} />
                <Legend formatter={(v: string) => !v ? '—' : (v.length > 18 ? v.slice(0, 18) + '…' : v)}
                  wrapperStyle={{ fontSize: 11, color: '#9CA3AF' }} />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-[230px] text-ink-500 text-sm">
              Web filtre verisi yok
            </div>
          )}
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-semibold text-ink-100 mb-4">Cihaz Bazlı Trafik</h3>
          {devTraffic.length > 0 ? (
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={devTraffic}>
                <XAxis dataKey="device_id" tick={CHART_AXIS} />
                <YAxis tick={CHART_AXIS} tickFormatter={v => fmt(v)} width={65} />
                <Tooltip formatter={(v: number, name: string) => [
                  name === 'bytes' ? fmt(v) : v.toLocaleString(),
                  name === 'bytes' ? 'Trafik' : 'Engellenen'
                ]} contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="bytes" fill="#3B82F6" radius={[4, 4, 0, 0]} name="bytes" />
                <Bar dataKey="blocked" fill="#EF4444" radius={[4, 4, 0, 0]} name="blocked" />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-[230px] text-ink-500 text-sm">
              Henüz cihaz verisi yok
            </div>
          )}
        </div>
      </div>

      {/* ── Son güvenlik olayları ── */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-ink-100">Son Güvenlik Olayları</h3>
          <span className="text-[11px] text-ink-500 font-mono flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse-slow" />
            Canlı · 60s
          </span>
        </div>
        {threats.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="table-dark">
              <thead>
                <tr>
                  {['Zaman', 'Cihaz', 'Şiddet', 'Kaynak IP', 'Kullanıcı', 'Tehdit', 'Aksiyon'].map(h => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {threats.map((t, i) => (
                  <tr key={i}>
                    <td className="text-ink-400 whitespace-nowrap font-mono text-[11px]">{fmtDate(t.timestamp)}</td>
                    <td className="text-ink-300 text-[11px] font-mono">{t.device_id}</td>
                    <td>
                      <span className={`badge badge-${t.severity || 'low'}`}>{t.severity}</span>
                    </td>
                    <td>
                      <button onClick={() => navigate(`/host/${t.src_ip}`)}
                        className="font-mono text-[#DC2626] hover:text-accent text-xs transition-colors">
                        {t.src_ip}
                      </button>
                    </td>
                    <td>
                      {t.user
                        ? <button onClick={() => navigate(`/logs?user=${encodeURIComponent(t.user)}`)}
                            className="text-[#DC2626] hover:text-accent transition-colors">{t.user}</button>
                        : <span className="text-ink-500">—</span>}
                    </td>
                    <td className="text-ink-200 max-w-[180px] truncate">{t.threat || '—'}</td>
                    <td>
                      <span className={`badge ${
                        t.action === 'blocked' || t.action === 'dropped' ? 'badge-critical' : 'badge-low'
                      }`}>{t.action}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-ink-500 text-center py-6">Bu dönemde güvenlik olayı yok</p>
        )}
      </div>

    </div>
  )
}
