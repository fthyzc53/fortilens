import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, Monitor, ShieldAlert, ArrowDownUp, Globe, Layers,
  Activity, AlertTriangle, ArrowUpRight, Server, Cpu, Smartphone, HelpCircle,
} from 'lucide-react'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'
import { fmtBytes, fmtNum, fmtDate } from '../utils/fmt'
import SeverityBadge from '../components/SeverityBadge'
import { getSeverityStyle } from '../utils/severity'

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

const RISK_RING = {
  critical: { color: '#DC2626', bg: 'bg-red-50',     text: 'text-red-700',    label: 'Kritik Risk' },
  high:     { color: '#F97316', bg: 'bg-orange-50',  text: 'text-orange-700', label: 'Yüksek Risk' },
  medium:   { color: '#F59E0B', bg: 'bg-amber-50',   text: 'text-amber-700',  label: 'Orta Risk' },
  low:      { color: '#3B82F6', bg: 'bg-blue-50',    text: 'text-blue-700',   label: 'Düşük Risk' },
  safe:     { color: '#10B981', bg: 'bg-emerald-50', text: 'text-emerald-700', label: 'Güvenli' },
  unknown:  { color: '#64748B', bg: 'bg-slate-50',   text: 'text-slate-600',  label: 'Veri yok' },
}

const ASSET_LABEL: Record<string, { icon: any; label: string }> = {
  server:      { icon: Server,     label: 'Sunucu' },
  workstation: { icon: Cpu,        label: 'İş İstasyonu' },
  iot:         { icon: Smartphone, label: 'IoT / Cihaz' },
  unknown:     { icon: HelpCircle, label: 'Sınıflandırılmamış' },
}

const TIMELINE_ICON = {
  anomaly:        AlertTriangle,
  threat:         ShieldAlert,
  large_transfer: ArrowUpRight,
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
    <div onClick={onClick}
      className={`bg-surface-1 rounded-xl border p-4 shadow-sm flex items-center gap-3 transition-all
        ${onClick ? 'cursor-pointer hover:shadow-md' : ''}
        ${active ? 'ring-2 border-transparent' : 'border-slate-200'}`}
      style={active ? { ringColor: color, borderColor: color + '80', backgroundColor: color + '08' } as any : undefined}>
      <div className="p-2.5 rounded-lg" style={{ backgroundColor: color + (active ? '25' : '15') }}>
        <Icon size={20} style={{ color }} aria-hidden="true" />
      </div>
      <div>
        <p className="text-xs text-ink-300 uppercase tracking-wider font-medium">{label}</p>
        <p className="text-xl font-bold mt-0.5" style={{ color: active ? color : '#1e293b' }}>{value}</p>
      </div>
    </div>
  )
}

/** Risk skoru için yarım daire gauge */
function RiskGauge({ score, level }: { score: number; level: keyof typeof RISK_RING }) {
  const ring = RISK_RING[level] || RISK_RING.unknown
  const circumference = 2 * Math.PI * 44   // r=44
  const dash = (score / 100) * circumference
  return (
    <div className="relative w-32 h-32 flex-shrink-0">
      <svg className="absolute inset-0 -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="44" stroke="currentColor" strokeWidth="8" fill="none" className="text-slate-200" />
        <circle cx="50" cy="50" r="44" stroke={ring.color} strokeWidth="8" fill="none"
          strokeDasharray={`${dash} ${circumference}`}
          strokeLinecap="round"
          style={{ transition: 'stroke-dasharray 0.5s ease' }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-bold" style={{ color: ring.color }}>{score}</span>
        <span className="text-[10px] text-ink-400 uppercase tracking-wider">/100</span>
      </div>
    </div>
  )
}

export default function HostDetail() {
  const { ip } = useParams<{ ip: string }>()
  const navigate = useNavigate()
  const { selectedDevice } = useDeviceStore()

  const [data, setData]           = useState<any>(null)
  const [risk, setRisk]           = useState<any>(null)
  const [timeline, setTimeline]   = useState<any[]>([])
  const [peers, setPeers]         = useState<any[]>([])
  const [hours, setHours]         = useState(24)
  const [blockedOnly, setBlocked] = useState(false)

  useEffect(() => {
    if (!ip) return
    const p: Record<string, any> = { hours }
    if (selectedDevice) p.device_id = selectedDevice
    if (blockedOnly) p.blocked_only = true
    api.get(`/inspect/host/${ip}`, { params: p }).then(r => setData(r.data))
  }, [ip, selectedDevice, hours, blockedOnly])

  // Yeni endpoint'ler — blockedOnly bağımsız
  useEffect(() => {
    if (!ip) return
    const p: Record<string, any> = { hours }
    if (selectedDevice) p.device_id = selectedDevice
    api.get(`/inspect/host/${ip}/risk-score`, { params: p }).then(r => setRisk(r.data)).catch(() => setRisk(null))
    api.get(`/inspect/host/${ip}/timeline`,   { params: p }).then(r => setTimeline(r.data)).catch(() => setTimeline([]))
    api.get(`/inspect/host/${ip}/peers`,      { params: p }).then(r => setPeers(r.data)).catch(() => setPeers([]))
  }, [ip, selectedDevice, hours])

  const s    = data?.stats || {}
  const logs = data?.logs  || []
  const ring = risk ? (RISK_RING[risk.level as keyof typeof RISK_RING] || RISK_RING.unknown) : RISK_RING.unknown
  const asset = risk ? (ASSET_LABEL[risk.asset_class] || ASSET_LABEL.unknown) : ASSET_LABEL.unknown
  const AssetIcon = asset.icon

  return (
    <div className="space-y-5">
      {/* Başlık */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)}
            aria-label="Geri dön"
            className="p-2 rounded-lg bg-surface-1 border border-slate-200 shadow-sm hover:bg-slate-50 transition-colors">
            <ArrowLeft size={16} className="text-ink-300" aria-hidden="true" />
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl font-bold text-ink-100 font-mono">{ip}</h2>
              {risk && risk.sessions > 0 && (
                <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${ring.bg} ${ring.text}`}>
                  <AssetIcon size={10} aria-hidden="true" />
                  {asset.label}
                </span>
              )}
            </div>
            {s.last_user && <p className="text-xs text-ink-400 mt-0.5">Son kullanıcı: {s.last_user}</p>}
          </div>
        </div>
        <select value={hours} onChange={e => setHours(+e.target.value)}
          aria-label="Zaman aralığı"
          className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-accent">
          {[1, 6, 24, 48, 168].map(h => <option key={h} value={h}>Son {h}s</option>)}
        </select>
      </div>

      {/* Risk Score kartı */}
      {risk && (
        <div className={`bg-surface-1 border ${ring.bg.replace('bg-', 'border-')}/50 rounded-xl p-5 shadow-sm flex items-center gap-6 flex-wrap`}>
          <RiskGauge score={risk.score} level={risk.level} />
          <div className="flex-1 min-w-[200px]">
            <div className="flex items-center gap-2">
              <span className={`text-sm font-bold ${ring.text}`}>{ring.label}</span>
              {risk.sessions === 0 && <span className="text-xs text-ink-400">· bu sürede log yok</span>}
            </div>
            <p className="text-xs text-ink-400 mt-1">
              {risk.sessions > 0
                ? `${fmtNum(risk.sessions)} oturum incelendi · risk faktörleri ağırlıklı toplandı`
                : 'Bu host için belirtilen zaman aralığında veri bulunamadı.'}
            </p>
            {risk.factors && risk.factors.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {risk.factors.map((f: any, i: number) => (
                  <div key={i} className="flex items-center gap-2 text-xs">
                    <span className="text-ink-300 min-w-[140px]">{f.name}</span>
                    <span className="font-mono text-ink-200">{f.value}</span>
                    <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden max-w-[140px]">
                      <div className="h-full rounded-full transition-all"
                        style={{ width: `${Math.min((f.weight / 30) * 100, 100)}%`, backgroundColor: ring.color }} />
                    </div>
                    <span className="font-mono text-[10px] text-ink-400 w-12 text-right">+{f.weight}</span>
                  </div>
                ))}
              </div>
            )}
            {risk.factors && risk.factors.length === 0 && risk.sessions > 0 && (
              <p className="text-xs text-emerald-700 mt-2">
                ✓ Anomali, tehdit veya anormal davranış tespit edilmedi.
              </p>
            )}
          </div>
        </div>
      )}

      {/* İstatistik kartları */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard label="Toplam Oturum"  value={fmtNum(s.sessions)}    icon={Monitor}    color="#0060A8" />
        <StatCard label="Engellenen"     value={fmtNum(s.blocked)}     icon={ShieldAlert} color="#E94B26"
          onClick={() => setBlocked(v => !v)} active={blockedOnly} />
        <StatCard label="Toplam Trafik"  value={fmtBytes(s.bytes)}     icon={ArrowDownUp} color="#80BC00" />
        <StatCard label="Hedef IP"       value={fmtNum(s.unique_dst)}  icon={Globe}       color="#8b5cf6" />
        <StatCard label="Uygulama"       value={fmtNum(s.unique_apps)} icon={Layers}      color="#f59e0b" />
      </div>

      {/* Timeline + Top Peers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Timeline */}
        <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity size={14} className="text-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-ink-200">Olay Zaman Çizelgesi</h3>
            </div>
            <span className="text-xs text-ink-400">{timeline.length} olay</span>
          </div>
          <div className="max-h-[420px] overflow-y-auto">
            {timeline.length === 0 ? (
              <div className="px-5 py-8 text-center text-ink-500 text-sm">
                Bu dönemde dikkate değer olay yok.
              </div>
            ) : (
              <ol className="relative" aria-label="Olay listesi">
                {timeline.map((ev, i) => {
                  const Icon = TIMELINE_ICON[ev.type as keyof typeof TIMELINE_ICON] || Activity
                  const sev = getSeverityStyle(ev.severity)
                  return (
                    <li key={i} className="px-5 py-3 border-b border-slate-100 last:border-b-0 flex items-start gap-3 hover:bg-slate-50 transition-colors">
                      <div className={`p-1.5 rounded-lg flex-shrink-0 ${sev.bg} ${sev.border} border`}>
                        <Icon size={12} className={sev.text} aria-hidden="true" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-semibold text-ink-200">{ev.title}</span>
                          <SeverityBadge level={ev.severity} />
                          {ev.score && <span className="text-[10px] font-mono text-ink-400">skor {ev.score}</span>}
                        </div>
                        <p className="text-[11px] text-ink-400 mt-0.5 break-words">{ev.detail}</p>
                        <span className="text-[10px] text-ink-500 font-mono">{fmtDate(ev.timestamp)}</span>
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </div>
        </div>

        {/* Top Peers */}
        <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Globe size={14} className="text-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-ink-200">En Çok Konuştuğu IP'ler</h3>
            </div>
            <span className="text-xs text-ink-400">{peers.length}</span>
          </div>
          <div className="overflow-x-auto max-h-[420px]">
            <table className="w-full text-xs">
              <thead className="bg-surface-1 border-b border-slate-200 sticky top-0">
                <tr>
                  {['Hedef IP', 'Trafik', 'Oturum', 'Engel', 'Port'].map(h => (
                    <th key={h} scope="col" className="px-3 py-2.5 text-left text-ink-300 font-semibold uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {peers.map((p, i) => (
                  <tr key={i} className="hover:bg-slate-50 transition-colors">
                    <td className="px-3 py-2">
                      <button onClick={() => navigate(`/host/${encodeURIComponent(p.dst_ip)}`)}
                        className="font-mono text-accent hover:underline text-[11px]">
                        {p.dst_ip}
                      </button>
                      {p.hostname && <div className="text-[10px] text-ink-500 truncate max-w-[180px]">{p.hostname}</div>}
                    </td>
                    <td className="px-3 py-2 text-ink-300">{fmtBytes(p.bytes)}</td>
                    <td className="px-3 py-2 text-ink-300">{fmtNum(p.sessions)}</td>
                    <td className="px-3 py-2">
                      {p.blocked > 0
                        ? <span className="text-[10px] bg-red-50 text-red-700 px-1.5 py-0.5 rounded-full font-semibold">{p.blocked}</span>
                        : <span className="text-ink-500">—</span>}
                    </td>
                    <td className="px-3 py-2 text-ink-400">{p.unique_ports}</td>
                  </tr>
                ))}
                {peers.length === 0 && (
                  <tr><td colSpan={5} className="px-3 py-6 text-center text-ink-500">Veri yok</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Bağlantı geçmişi tablo (mevcut) */}
      <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink-200">Bağlantı Geçmişi</h3>
          <span className="text-xs text-ink-400">
            {logs.length} kayıt gösteriliyor
            {blockedOnly && <span className="ml-2 text-[10px] font-semibold text-accent bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-full">Sadece engellenenler</span>}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-surface-1 border-b border-slate-200">
              <tr>
                {['Zaman', 'Cihaz', 'Tip', 'Aksiyon', 'Hedef IP', 'Port', 'Kullanıcı', 'Uygulama', 'Kategori', 'TX', 'RX'].map(h => (
                  <th key={h} scope="col" className="px-3 py-2.5 text-left text-ink-300 font-semibold uppercase tracking-wider whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l: any, i: number) => (
                <tr key={i} className="hover:bg-slate-50 transition-colors">
                  <td className="px-3 py-2 text-ink-400 whitespace-nowrap">{fmtDate(l.timestamp)}</td>
                  <td className="px-3 py-2 text-ink-300">{l.device_id}</td>
                  <td className="px-3 py-2 text-ink-300">{l.log_type}</td>
                  <td className="px-3 py-2">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      BLOCKED_ACTIONS.includes(l.action)
                        ? 'bg-red-50 text-red-700' : 'bg-emerald-500/10 text-emerald-600'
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
              {logs.length === 0 && (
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
