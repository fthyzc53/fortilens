import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, Monitor, ShieldAlert, ArrowDownUp, Globe, Layers } from 'lucide-react'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'
import { fmtBytes, fmtNum, fmtDate } from '../utils/fmt'

const BLOCKED_ACTIONS = ['deny', 'drop', 'block', 'blocked', 'reset']

const PORT_NAMES: Record<number, string> = {
  20: 'FTP', 21: 'FTP', 22: 'SSH', 23: 'Telnet', 25: 'SMTP',
  53: 'DNS', 67: 'DHCP', 68: 'DHCP', 80: 'HTTP', 110: 'POP3',
  119: 'NNTP', 123: 'NTP', 143: 'IMAP', 161: 'SNMP', 179: 'BGP',
  389: 'LDAP', 443: 'HTTPS', 445: 'SMB', 465: 'SMTPS', 500: 'IKE',
  514: 'Syslog', 587: 'SMTP', 636: 'LDAPS', 993: 'IMAPS', 995: 'POP3S',
  1080: 'SOCKS', 1194: 'OpenVPN', 1433: 'MSSQL', 1434: 'MSSQL',
  1723: 'PPTP', 3306: 'MySQL', 3389: 'RDP', 4444: 'MSF',
  5432: 'PostgreSQL', 5900: 'VNC', 6379: 'Redis',
  8080: 'HTTP', 8443: 'HTTPS', 9200: 'ES', 27017: 'MongoDB',
}

function PortCell({ port }: { port: number | string | null }) {
  if (!port) return <span className="text-ink-500">—</span>
  const num = Number(port)
  const name = PORT_NAMES[num]
  return (
    <span className="flex items-center gap-1">
      <span className="font-mono text-ink-300">{port}</span>
      {name && <span className="text-[10px] bg-slate-100 text-ink-300 px-1.5 py-0.5 rounded font-medium">{name}</span>}
    </span>
  )
}

function StatCard({ label, value, icon: Icon, color, onClick, active }: {
  label: string; value: string | number; icon: any; color: string
  onClick?: () => void; active?: boolean
}) {
  return (
    <div
      onClick={onClick}
      className={`bg-surface-1 rounded-xl border p-4 shadow-sm flex items-center gap-3 transition-all
        ${onClick ? 'cursor-pointer hover:shadow-md' : ''}
        ${active ? 'ring-2 border-transparent' : 'border-slate-200'}
      `}
      style={active ? { ringColor: color, borderColor: color + '80', backgroundColor: color + '08' } as any : undefined}
    >
      <div className="p-2.5 rounded-lg" style={{ backgroundColor: color + (active ? '25' : '15') }}>
        <Icon size={20} style={{ color }} />
      </div>
      <div>
        <p className="text-xs text-ink-300 uppercase tracking-wider font-medium">{label}</p>
        <p className="text-xl font-bold mt-0.5" style={{ color: active ? color : '#1e293b' }}>{value}</p>
      </div>
      {active && <span className="ml-auto text-[10px] font-semibold px-2 py-0.5 rounded-full" style={{ backgroundColor: color + '20', color }}>\u00d7 Filtre</span>}
    </div>
  )
}

export default function HostDetail() {
  const { ip } = useParams<{ ip: string }>()
  const navigate = useNavigate()
  const { selectedDevice } = useDeviceStore()
  const [data, setData]           = useState<any>(null)
  const [hours, setHours]         = useState(24)
  const [blockedOnly, setBlocked] = useState(false)

  useEffect(() => {
    if (!ip) return
    const p: Record<string, any> = { hours }
    if (selectedDevice) p.device_id = selectedDevice
    if (blockedOnly) p.blocked_only = true
    api.get(`/inspect/host/${ip}`, { params: p }).then(r => setData(r.data))
  }, [ip, selectedDevice, hours, blockedOnly])

  const s    = data?.stats || {}
  const logs = data?.logs  || []
  const visibleLogs = logs

  return (
    <div className="space-y-5">
      {/* Başlık */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)}
            className="p-2 rounded-lg bg-surface-1 border border-slate-200 shadow-sm hover:bg-slate-50 transition-colors">
            <ArrowLeft size={16} className="text-ink-300" />
          </button>
          <div>
            <h2 className="text-xl font-bold text-ink-100 font-mono">{ip}</h2>
            {s.last_user && <p className="text-xs text-ink-400 mt-0.5">Son kullanıcı: {s.last_user}</p>}
          </div>
        </div>
        <select value={hours} onChange={e => setHours(+e.target.value)}
          className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-accent">
          {[1, 6, 24, 48, 168].map(h => <option key={h} value={h}>Son {h}s</option>)}
        </select>
      </div>

      {/* İstatistik kartları */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard label="Toplam Oturum"  value={fmtNum(s.sessions)}    icon={Monitor}    color="#0060A8" />
        <StatCard label="Engellenen"     value={fmtNum(s.blocked)}     icon={ShieldAlert} color="#E94B26"
          onClick={() => setBlocked(v => !v)} active={blockedOnly} />
        <StatCard label="Toplam Trafik"  value={fmtBytes(s.bytes)}     icon={ArrowDownUp} color="#80BC00" />
        <StatCard label="Hedef IP"       value={fmtNum(s.unique_dst)}  icon={Globe}       color="#8b5cf6" />
        <StatCard label="Uygulama"       value={fmtNum(s.unique_apps)} icon={Layers}      color="#f59e0b" />
      </div>

      {/* Log tablosu */}
      <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink-200">Bağlantı Geçmişi</h3>
          <span className="text-xs text-ink-400">
            {visibleLogs.length} kayıt gösteriliyor
            {blockedOnly && <span className="ml-2 text-[10px] font-semibold text-accent bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-full">Sadece engellenenler</span>}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-surface-1 border-b border-slate-200">
              <tr>
                {['Zaman', 'Cihaz', 'Tip', 'Aksiyon', 'Hedef IP', 'Port', 'Kullanıcı', 'Uygulama', 'Kategori', 'TX', 'RX'].map(h => (
                  <th key={h} className="px-3 py-2.5 text-left text-ink-300 font-semibold uppercase tracking-wider whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleLogs.map((l: any, i: number) => (
                <tr key={i} className="hover:bg-slate-50 transition-colors">
                  <td className="px-3 py-2 text-ink-400 whitespace-nowrap">{fmtDate(l.timestamp)}</td>
                  <td className="px-3 py-2 text-ink-300">{l.device_id}</td>
                  <td className="px-3 py-2 text-ink-300">{l.log_type}</td>
                  <td className="px-3 py-2">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      ['deny','drop','block','blocked','reset'].includes(l.action)
                        ? 'bg-orange-50 text-[#C93E1C]' : 'bg-emerald-500/10 text-emerald-600'
                    }`}>{l.action}</span>
                  </td>
                  <td className="px-3 py-2 font-mono text-ink-300">{l.dst_ip}</td>
                  <td className="px-3 py-2"><PortCell port={l.dst_port} /></td>
                  <td className="px-3 py-2 text-ink-300">{l.user || '—'}</td>
                  <td className="px-3 py-2 text-ink-300">{l.app || '—'}</td>
                  <td className="px-3 py-2 text-ink-400 max-w-[100px] truncate">{l.category || '—'}</td>
                  <td className="px-3 py-2 text-ink-400">{fmtBytes(l.sent_byte)}</td>
                  <td className="px-3 py-2 text-ink-400">{fmtBytes(l.rcvd_byte)}</td>
                </tr>
              ))}
              {visibleLogs.length === 0 && (
                <tr><td colSpan={11} className="px-4 py-8 text-center text-ink-400">
                  {blockedOnly ? 'Engellenen bağlantı bulunamadı' : 'Bu IP için log bulunamadı'}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
