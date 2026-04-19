import { useEffect, useState } from 'react'
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'
import { fmtHour } from '../utils/fmt'
import DateFilter, { DateParams } from '../components/DateFilter'

function fmt(bytes: number) {
  if (bytes > 1e9) return (bytes / 1e9).toFixed(1) + ' GB'
  if (bytes > 1e6) return (bytes / 1e6).toFixed(1) + ' MB'
  return (bytes / 1e3).toFixed(0) + ' KB'
}

const PIE_COLORS = ['#60A5FA', '#EF4444', '#80BC00', '#f59e0b', '#8b5cf6', '#06b6d4']

const WAN_PATTERN = /^(wan|internet|outside|untrust|dmz)/i

function isWan(intf: string) { return WAN_PATTERN.test(intf) }

export default function TrafficAnalysis() {
  const { selectedDevice } = useDeviceStore()
  const [trend, setTrend] = useState<any[]>([])
  const [apps, setApps] = useState<any[]>([])
  const [intfs, setIntfs] = useState<any[]>([])
  const [dateP, setDateP] = useState<DateParams>({ date: new Date().toISOString().slice(0, 10), hours: 24 })

  useEffect(() => {
    const params: Record<string, any> = { hours: dateP.hours, ...(dateP.date ? { date: dateP.date } : {}), }
    if (selectedDevice) params.device_id = selectedDevice
    api.get('/dashboard/trend', { params }).then(r => setTrend(r.data))
    api.get('/dashboard/top-apps', { params }).then(r => setApps(r.data))
    api.get('/dashboard/interface-traffic', { params }).then(r => setIntfs(r.data))
  }, [selectedDevice, dateP])

  const totalBytes = apps.reduce((s, a) => s + (a.bytes || 0), 0)

  // WAN çıkış: src=iç, dst=wan*
  const wanOut = intfs
    .filter(r => isWan(r.dst_interface) && !isWan(r.src_interface))
    .sort((a, b) => b.bytes - a.bytes)
  const wanOutTotal = wanOut.reduce((s, r) => s + r.bytes, 0)

  // Tüm arabirim çiftleri (WAN hariç iç-iç dahil)
  const allPairs = intfs.slice(0, 20)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-ink-100">Trafik Analizi</h2>
        <DateFilter value={dateP} onChange={setDateP} />
      </div>

      {/* Trafik trendi */}
      <div className="bg-surface-1 rounded-xl border border-slate-200 p-5 shadow-sm">
        <h3 className="text-sm font-semibold text-ink-200 mb-4">Zaman Bazlı Trafik</h3>
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={trend}>
            <XAxis dataKey="hour" tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={v => fmtHour(v)} />
            <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={v => fmt(v)} width={70} />
            <Tooltip
              formatter={(v: number) => [fmt(v), 'Trafik']}
              contentStyle={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8 }}
            />
            <Area type="monotone" dataKey="bytes" stroke="#0060A8" fill="#60A5FA" fillOpacity={0.12} strokeWidth={2.5} />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Uygulama bant genişliği bar */}
        <div className="bg-surface-1 rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-ink-200 mb-4">Uygulama Trafiği</h3>
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={apps.slice(0, 10)} layout="vertical">
              <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={v => fmt(v)} />
              <YAxis type="category" dataKey="app" tick={{ fill: '#64748b', fontSize: 11 }} width={110} />
              <Tooltip formatter={(v: number) => [fmt(v), 'Trafik']}
                contentStyle={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8 }} />
              <Bar dataKey="bytes" fill="#60A5FA" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Uygulama pasta */}
        <div className="bg-surface-1 rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-ink-200 mb-4">Trafik Dağılımı</h3>
          <ResponsiveContainer width="100%" height={230}>
            <PieChart>
              <Pie data={apps.slice(0, 6)} dataKey="bytes" nameKey="app" cx="50%" cy="50%"
                innerRadius={50} outerRadius={80}>
                {apps.slice(0, 6).map((_: any, i: number) => (
                  <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip formatter={(v: number, name: string) => [fmt(v), name]}
                contentStyle={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8 }} />
              <Legend formatter={(v: string) => !v ? '—' : (v.length > 16 ? v.slice(0, 16) + '…' : v)}
                iconType="circle" iconSize={10} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Uygulama tablo */}
      <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="px-5 py-3 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-ink-200">Uygulama Detayları</h3>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-surface-1 border-b border-slate-200">
            <tr>
              {['#', 'Uygulama', 'Trafik', 'Trafik %', 'Oturum'].map(h => (
                <th key={h} className="px-4 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {apps.map((a, i) => (
              <tr key={i} className="hover:bg-slate-50 transition-colors">
                <td className="px-4 py-2.5 text-ink-400">{i + 1}</td>
                <td className="px-4 py-2.5 font-medium" style={{ color: '#60A5FA' }}>{a.app}</td>
                <td className="px-4 py-2.5 text-ink-200 font-semibold">{fmt(a.bytes)}</td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <div className="flex-1 bg-slate-100 rounded-full h-1.5 max-w-[80px]">
                      <div className="h-1.5 rounded-full" style={{ width: `${totalBytes ? (a.bytes / totalBytes * 100) : 0}%`, backgroundColor: '#EF4444' }} />
                    </div>
                    <span className="text-xs text-ink-300">{totalBytes ? (a.bytes / totalBytes * 100).toFixed(1) : 0}%</span>
                  </div>
                </td>
                <td className="px-4 py-2.5 text-ink-300">{a.sessions?.toLocaleString() || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* WAN Çıkış Trafiği */}
      {wanOut.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* WAN çıkış bar chart */}
          <div className="bg-surface-1 rounded-xl border border-slate-200 p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-ink-200 mb-4">WAN Çıkış Trafiği — Arabirim Bazlı</h3>
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={wanOut.slice(0, 10)} layout="vertical">
                <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={v => fmt(v)} />
                <YAxis type="category" dataKey="src_interface" tick={{ fill: '#64748b', fontSize: 11 }} width={120} />
                <Tooltip formatter={(v: number) => [fmt(v), 'Trafik']}
                  contentStyle={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8 }} />
                <Bar dataKey="bytes" fill="#60A5FA" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* WAN çıkış tablo */}
          <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            <div className="px-5 py-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-ink-200">WAN Arabirim Detayı</h3>
            </div>
            <table className="w-full text-sm">
              <thead className="bg-surface-1 border-b border-slate-200">
                <tr>
                  {['Kaynak Arabirim', 'WAN', 'Trafik', 'Trafik %', 'Oturum', 'Kaynak IP'].map(h => (
                    <th key={h} className="px-3 py-2.5 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {wanOut.map((r, i) => (
                  <tr key={i} className="hover:bg-slate-50 transition-colors">
                    <td className="px-3 py-2 font-medium text-ink-100 text-xs">{r.src_interface}</td>
                    <td className="px-3 py-2 text-xs">
                      <span className="bg-orange-50 text-orange-700 px-1.5 py-0.5 rounded font-medium">{r.dst_interface}</span>
                    </td>
                    <td className="px-3 py-2 font-semibold text-ink-200 text-xs">{fmt(r.bytes)}</td>
                    <td className="px-3 py-2 text-xs">
                      <div className="flex items-center gap-1.5">
                        <div className="w-14 bg-slate-100 rounded-full h-1.5">
                          <div className="h-1.5 rounded-full bg-[#0060A8]" style={{ width: `${wanOutTotal ? Math.min(r.bytes / wanOutTotal * 100, 100) : 0}%` }} />
                        </div>
                        <span className="text-ink-300">{wanOutTotal ? (r.bytes / wanOutTotal * 100).toFixed(1) : 0}%</span>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-ink-300 text-xs">{r.sessions?.toLocaleString() ?? '-'}</td>
                    <td className="px-3 py-2 text-ink-300 text-xs">{r.unique_src?.toLocaleString() ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Arabirim Matrisi */}
      {allPairs.length > 0 && (
        <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="px-5 py-3 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-ink-200">Arabirim Trafik Matrisi</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-1 border-b border-slate-200">
                <tr>
                  {['Kaynak', 'Hedef', 'Oturum', 'Trafik', 'Kaynak IP'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allPairs.map((r, i) => (
                  <tr key={i} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-2.5 text-xs">
                      <span className={`px-2 py-0.5 rounded font-medium ${isWan(r.src_interface) ? 'bg-orange-50 text-orange-700' : 'bg-orange-50 text-[#C93E1C]'}`}>
                        {r.src_interface}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      <span className={`px-2 py-0.5 rounded font-medium ${isWan(r.dst_interface) ? 'bg-orange-50 text-orange-700' : 'bg-green-50 text-green-700'}`}>
                        {r.dst_interface}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-ink-200 font-semibold text-xs">{r.sessions?.toLocaleString() ?? '-'}</td>
                    <td className="px-4 py-2.5 text-ink-300 text-xs">{fmt(r.bytes)}</td>
                    <td className="px-4 py-2.5 text-ink-300 text-xs">{r.unique_src?.toLocaleString() ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
