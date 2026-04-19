import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, Shield, Users } from 'lucide-react'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'
import { exportUsersReport } from '../utils/exportPdf'
import DateFilter, { DateParams } from '../components/DateFilter'

function fmt(bytes: number) {
  if (bytes > 1e9) return (bytes / 1e9).toFixed(2) + ' GB'
  if (bytes > 1e6) return (bytes / 1e6).toFixed(1) + ' MB'
  return (bytes / 1e3).toFixed(0) + ' KB'
}

function fmtDate(d: string | null) {
  if (!d) return '-'
  return new Date(d).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })
}

type Tab = 'traffic' | 'vpn'

export default function Reports() {
  const navigate = useNavigate()
  const { selectedDevice } = useDeviceStore()
  const [tab, setTab] = useState<Tab>('traffic')

  // --- Traffic Users ---
  const [users, setUsers] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [search, setSearch] = useState('')
  const [dateP, setDateP] = useState<DateParams>({ date: new Date().toISOString().slice(0, 10), hours: 24 })
  const [page, setPage] = useState(1)

  // --- VPN Users ---
  const [vpnUsers, setVpnUsers] = useState<any[]>([])
  const [vpnSearch, setVpnSearch] = useState('')
  const [vpnDateP, setVpnDateP] = useState<DateParams>({ date: new Date().toISOString().slice(0, 10), hours: 24 })
  const [vpnLoading, setVpnLoading] = useState(false)

  useEffect(() => { setPage(1) }, [selectedDevice, search, dateP])

  useEffect(() => {
    if (tab !== 'traffic') return
    api.get('/reports/top-users', {
      params: { ...(selectedDevice ? { device_id: selectedDevice } : {}), hours: dateP.hours, ...(dateP.date ? { date: dateP.date } : {}), page, per_page: 20, search }
    }).then(r => { setUsers(r.data.data); setTotal(r.data.total) })
  }, [selectedDevice, dateP, page, search, tab])

  useEffect(() => {
    if (tab !== 'vpn') return
    setVpnLoading(true)
    api.get('/reports/vpn-users', {
      params: { ...(selectedDevice ? { device_id: selectedDevice } : {}), hours: vpnDateP.hours, ...(vpnDateP.date ? { date: vpnDateP.date } : {}), search: vpnSearch }
    }).then(r => { setVpnUsers(r.data); setVpnLoading(false) })
      .catch(() => setVpnLoading(false))
  }, [selectedDevice, vpnDateP, vpnSearch, tab])

  return (
    <div className="space-y-4">
      {/* Başlık */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="text-xl font-bold text-ink-100">Kullanıcı Raporları</h2>

        {/* Tab butonları */}
        <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-1">
          <button
            onClick={() => setTab('traffic')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
              tab === 'traffic' ? 'bg-surface-1 shadow text-ink-100' : 'text-ink-300 hover:text-ink-200'
            }`}>
            <Users size={14} /> Trafik Kullanıcıları
          </button>
          <button
            onClick={() => setTab('vpn')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
              tab === 'vpn' ? 'bg-surface-1 shadow text-ink-100' : 'text-ink-300 hover:text-ink-200'
            }`}>
            <Shield size={14} /> SSL VPN Kullanıcıları
          </button>
        </div>
      </div>

      {/* ── TRAFİK KULLANICILARI ── */}
      {tab === 'traffic' && (
        <div className="space-y-3">
          <div className="flex items-center justify-end flex-wrap gap-2">
            <button
              onClick={() => exportUsersReport(users, dateP.hours, selectedDevice)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white rounded-lg transition-colors"
              style={{ backgroundColor: '#EF4444' }}>
              <Download size={14} /> PDF İndir
            </button>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Kullanıcı ara..."
              className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 w-44 shadow-sm focus:outline-none focus:ring-2 focus:ring-accent" />
            <DateFilter value={dateP} onChange={setDateP} />
          </div>

          <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-surface-1 border-b border-slate-200">
                <tr>
                  {['#', 'Kullanıcı', 'Gönderilen', 'Alınan', 'Toplam', 'Oturum'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u, i) => (
                  <tr key={i} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-2.5 text-ink-400">{(page - 1) * 20 + i + 1}</td>
                    <td className="px-4 py-2.5">
                      <button
                        onClick={() => navigate(`/user/${encodeURIComponent(u.user)}`)}
                        className="font-medium hover:underline text-left"
                        style={{ color: '#60A5FA' }}>
                        {u.user}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-ink-300">{fmt(u.sent_byte)}</td>
                    <td className="px-4 py-2.5 text-ink-300">{fmt(u.rcvd_byte)}</td>
                    <td className="px-4 py-2.5 text-ink-100 font-semibold">{fmt(u.total_byte)}</td>
                    <td className="px-4 py-2.5 text-ink-300">{u.sessions?.toLocaleString()}</td>
                  </tr>
                ))}
                {users.length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-ink-400 text-sm">Veri bulunamadı</td></tr>
                )}
              </tbody>
            </table>
            <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between bg-surface-1">
              <span className="text-xs text-ink-300">Toplam: {total.toLocaleString()} kullanıcı</span>
              <div className="flex gap-2">
                <button disabled={page === 1} onClick={() => setPage(p => p - 1)}
                  className="px-3 py-1 text-xs bg-surface-1 border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-50 transition-colors">← Önceki</button>
                <button disabled={page * 20 >= total} onClick={() => setPage(p => p + 1)}
                  className="px-3 py-1 text-xs bg-surface-1 border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-50 transition-colors">Sonraki →</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── SSL VPN KULLANICILARI ── */}
      {tab === 'vpn' && (
        <div className="space-y-3">
          <div className="flex items-center justify-end flex-wrap gap-2">
            <input value={vpnSearch} onChange={e => setVpnSearch(e.target.value)} placeholder="Kullanıcı ara..."
              className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 w-44 shadow-sm focus:outline-none focus:ring-2 focus:ring-accent" />
            <DateFilter value={vpnDateP} onChange={setVpnDateP} />
          </div>

          {/* Özet kartlar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-surface-1 border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-xs text-ink-300 mb-1">Toplam Kullanıcı</p>
              <p className="text-2xl font-bold text-ink-100">{vpnUsers.length}</p>
            </div>
            <div className="bg-surface-1 border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-xs text-ink-300 mb-1">Aktif Oturum</p>
              <p className="text-2xl font-bold text-green-600">{vpnUsers.filter(u => u.status === 'active').length}</p>
            </div>
            <div className="bg-surface-1 border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-xs text-ink-300 mb-1">Toplam Bağlantı</p>
              <p className="text-2xl font-bold text-accent">{vpnUsers.reduce((s, u) => s + u.logins, 0).toLocaleString()}</p>
            </div>
            <div className="bg-surface-1 border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-xs text-ink-300 mb-1">Başarısız Giriş</p>
              <p className="text-2xl font-bold text-accent">{vpnUsers.reduce((s, u) => s + u.failed, 0).toLocaleString()}</p>
            </div>
          </div>

          <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-surface-1 border-b border-slate-200">
                <tr>
                  {['Kullanıcı', 'Durum', 'Bağlantı', 'Kopuş', 'Hata', 'Son IP', 'İlk Giriş', 'Son Giriş'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {vpnLoading ? (
                  <tr><td colSpan={8} className="px-4 py-8 text-center text-ink-400 text-sm">Yükleniyor...</td></tr>
                ) : vpnUsers.length === 0 ? (
                  <tr><td colSpan={8} className="px-4 py-8 text-center text-ink-400 text-sm">
                    SSL VPN logu bulunamadı. FortiGate'in VPN event logları bu aralıkta yok.
                  </td></tr>
                ) : vpnUsers.map((u, i) => (
                  <tr key={i} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-2.5">
                      <button
                        onClick={() => navigate(`/user/${encodeURIComponent(u.user)}`)}
                        className="font-medium hover:underline text-left"
                        style={{ color: '#60A5FA' }}>
                        {u.user}
                      </button>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                        u.status === 'active'
                          ? 'text-green-700 bg-green-100'
                          : 'text-ink-300 bg-slate-100'
                      }`}>
                        {u.status === 'active' ? 'Aktif' : 'Çevrimdışı'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-green-700 font-semibold">{u.logins}</td>
                    <td className="px-4 py-2.5 text-ink-300">{u.logouts}</td>
                    <td className="px-4 py-2.5">
                      {u.failed > 0
                        ? <span className="text-accent font-semibold">{u.failed}</span>
                        : <span className="text-ink-400">0</span>}
                    </td>
                    <td className="px-4 py-2.5 text-ink-300 font-mono text-xs">{u.last_src_ip || '-'}</td>
                    <td className="px-4 py-2.5 text-ink-400 text-xs whitespace-nowrap">{fmtDate(u.first_seen)}</td>
                    <td className="px-4 py-2.5 text-ink-400 text-xs whitespace-nowrap">{fmtDate(u.last_seen)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {vpnUsers.length > 0 && (
              <div className="px-4 py-3 border-t border-slate-200 bg-surface-1">
                <span className="text-xs text-ink-300">
                  {vpnUsers.length} kullanıcı · Toplam {vpnUsers.reduce((s, u) => s + u.logins, 0)} başarılı bağlantı
                  {vpnUsers.reduce((s, u) => s + u.failed, 0) > 0 && (
                    <span className="text-accent ml-2">
                      · {vpnUsers.reduce((s, u) => s + u.failed, 0)} başarısız giriş denemesi
                    </span>
                  )}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
