import { useEffect, useState } from 'react'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'
import { Shield, Search, RefreshCw, AlertTriangle, CheckCircle,
         XCircle, Info, ExternalLink } from 'lucide-react'
import { fmtDate } from '../utils/fmt'

interface LocalResult {
  ip: string
  private?: boolean
  no_data?: boolean
  risk_score: number
  country?: string
  total?: number
  blocked?: number
  block_rate?: number
  unique_dst?: number
  unique_ports?: number
  utm_hits?: number
  threat_count?: number
  threats_seen?: string[]
  tags?: string[]
  first_seen?: string
  last_seen?: string
}

interface ShodanResult {
  ip: string
  ports?: number[]
  tags?: string[]
  vulns?: string[]
  hostnames?: string[]
  cpes?: string[]
  error?: string
}

function ScoreBar({ score }: { score: number }) {
  const color = score >= 70 ? '#dc2626' : score >= 35 ? '#ea580c' : score >= 10 ? '#d97706' : '#16a34a'
  const label = score >= 70 ? 'Yüksek Risk' : score >= 35 ? 'Orta Risk' : score >= 10 ? 'Düşük Risk' : 'Temiz'
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
        <div className="h-full rounded-full transition-all duration-500"
          style={{ width: `${score}%`, backgroundColor: color }} />
      </div>
      <span className="text-xs font-semibold w-20 text-right" style={{ color }}>
        {score} · {label}
      </span>
    </div>
  )
}

function TagBadge({ tag }: { tag: string }) {
  const isAlert = tag.includes('Tarayıcı') || tag.includes('IPS') || tag.includes('Tehlike')
  return (
    <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
      isAlert ? 'bg-orange-50 text-[#C93E1C]' : 'bg-slate-100 text-ink-300'
    }`}>{tag}</span>
  )
}

// Shodan InternetDB — tarayıcıdan doğrudan çağrılır, kayıt gerekmez
async function fetchShodan(ip: string): Promise<ShodanResult> {
  try {
    const r = await fetch(`https://internetdb.shodan.io/${ip}`, {
      headers: { 'Accept': 'application/json' }
    })
    if (!r.ok) return { ip, error: `HTTP ${r.status}` }
    const d = await r.json()
    return { ip, ports: d.ports, tags: d.tags, vulns: d.vulns, hostnames: d.hostnames, cpes: d.cpes }
  } catch {
    return { ip, error: 'Erişilemiyor' }
  }
}

export default function IOCScanner() {
  const { selectedDevice } = useDeviceStore()
  const [results, setResults] = useState<LocalResult[]>([])
  const [shodanMap, setShodanMap] = useState<Record<string, ShodanResult>>({})
  const [manualIp, setManualIp] = useState('')
  const [scanning, setScanning] = useState(false)
  const [shodanLoading, setShodanLoading] = useState(false)
  const [hours, setHours] = useState(24)
  const [filter, setFilter] = useState<'all' | 'risk' | 'clean'>('all')
  const [manualResult, setManualResult] = useState<LocalResult | null>(null)
  const [manualLoading, setManualLoading] = useState(false)

  function handleScan() {
    setScanning(true)
    setResults([])
    setShodanMap({})
    api.get('/ioc/scan', {
      params: { ...(selectedDevice ? { device_id: selectedDevice } : {}), hours, limit: 50 }
    }).then(r => {
      const data: LocalResult[] = r.data || []
      setResults(data)
      // Shodan zenginleştirmesi — arka planda
      enrichWithShodan(data.map(d => d.ip))
    }).finally(() => setScanning(false))
  }

  async function enrichWithShodan(ips: string[]) {
    if (!ips.length) return
    setShodanLoading(true)
    // 5'er 5'er yükle (rate limit önlemi)
    for (let i = 0; i < ips.length; i += 5) {
      const batch = ips.slice(i, i + 5)
      const batch_results = await Promise.all(batch.map(ip => fetchShodan(ip)))
      setShodanMap(prev => {
        const next = { ...prev }
        batch_results.forEach(r => { next[r.ip] = r })
        return next
      })
      await new Promise(res => setTimeout(res, 300)) // 300ms bekleme
    }
    setShodanLoading(false)
  }

  function handleManualCheck() {
    const ip = manualIp.trim()
    if (!ip) return
    setManualLoading(true)
    setManualResult(null)
    api.get('/ioc/analyze', {
      params: { ip, ...(selectedDevice ? { device_id: selectedDevice } : {}), hours }
    }).then(r => {
      setManualResult(r.data)
      // Shodan zenginleştir
      fetchShodan(ip).then(s => setShodanMap(prev => ({ ...prev, [ip]: s })))
    }).finally(() => setManualLoading(false))
  }

  const filtered = results.filter(r => {
    if (r.private || r.no_data) return false
    if (filter === 'risk') return (r.risk_score || 0) >= 10
    if (filter === 'clean') return (r.risk_score || 0) < 10
    return true
  })

  const highCount = results.filter(r => (r.risk_score || 0) >= 70).length
  const midCount  = results.filter(r => (r.risk_score || 0) >= 35 && (r.risk_score || 0) < 70).length
  const lowCount  = results.filter(r => (r.risk_score || 0) > 0 && (r.risk_score || 0) < 35).length

  return (
    <div className="space-y-6">
      {/* Başlık */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-ink-100">Tehdit İstihbaratı</h2>
          <p className="text-sm text-ink-300 mt-0.5">
            Yerel davranış analizi + Shodan InternetDB zenginleştirme
          </p>
        </div>
        <select value={hours} onChange={e => setHours(+e.target.value)}
          className="bg-surface-1 border border-slate-200 text-sm text-ink-200 rounded-lg px-3 py-1.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-accent">
          <option value={1}>Son 1 saat</option>
          <option value={6}>Son 6 saat</option>
          <option value={24}>Son 24 saat</option>
          <option value={72}>Son 3 gün</option>
          <option value={168}>Son 7 gün</option>
        </select>
      </div>

      {/* Nasıl çalışır */}
      <div className="bg-surface-1 border border-slate-200 rounded-xl p-4 flex items-start gap-3">
        <Info size={16} className="text-ink-300 flex-shrink-0 mt-0.5" />
        <div className="text-xs text-ink-200">
          <strong>İki katmanlı analiz:</strong>
          {' '}<span className="font-medium">① Yerel Skor</span> — kendi FortiGate verilerinden hesaplanır (blok oranı, port tarama davranışı, IPS tetiklemeleri).
          {' '}<span className="font-medium">② Shodan</span> — tarayıcınız üzerinden internetteki açık port ve güvenlik açığı bilgisi çekilir. Kayıt gerekmez.
        </div>
      </div>

      {/* Tarama + Manuel kontrol */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-surface-1 rounded-xl border border-slate-200 shadow-sm p-5">
          <h3 className="text-sm font-semibold text-ink-200 mb-2">Otomatik Tarama</h3>
          <p className="text-xs text-ink-300 mb-4">
            İç kullanıcıların bağlandığı harici sunucuları analiz eder — engelleme oranı,
            çok portlu bağlantı ve IPS tetiklemelerine göre risk skoru hesaplar.
          </p>
          <button onClick={handleScan} disabled={scanning}
            className="w-full flex items-center justify-center gap-2 py-2.5 text-sm font-medium text-white rounded-lg disabled:opacity-50 transition-colors"
            style={{ backgroundColor: '#EF4444' }}>
            {scanning
              ? <><RefreshCw size={15} className="animate-spin" /> Analiz ediliyor…</>
              : <><Shield size={15} /> Analizi Başlat</>}
          </button>
          {shodanLoading && (
            <p className="mt-2 text-xs text-ink-400 flex items-center gap-1">
              <RefreshCw size={11} className="animate-spin" /> Shodan'dan zenginleştiriliyor…
            </p>
          )}
        </div>

        <div className="bg-surface-1 rounded-xl border border-slate-200 shadow-sm p-5">
          <h3 className="text-sm font-semibold text-ink-200 mb-2">Manuel IP Analizi</h3>
          <div className="flex gap-2 mb-3">
            <input value={manualIp} onChange={e => setManualIp(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleManualCheck()}
              placeholder="Örn: 185.220.101.45"
              className="flex-1 bg-surface-1 border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent" />
            <button onClick={handleManualCheck} disabled={manualLoading || !manualIp.trim()}
              className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white rounded-lg disabled:opacity-50"
              style={{ backgroundColor: '#EF4444' }}>
              {manualLoading ? <RefreshCw size={14} className="animate-spin" /> : <Search size={14} />}
              Analiz Et
            </button>
          </div>
          {manualResult && !manualResult.private && !manualResult.no_data && (
            <div className="p-3 bg-surface-1 rounded-lg border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-bold text-ink-100">{manualResult.ip}</span>
                <span className="text-xs text-ink-300">{manualResult.country || ''}</span>
              </div>
              <ScoreBar score={manualResult.risk_score} />
              <div className="grid grid-cols-3 gap-2 text-xs text-ink-300">
                <span>Bağlantı: <strong>{manualResult.total?.toLocaleString()}</strong></span>
                <span>Engellenen: <strong className="text-accent">{manualResult.blocked?.toLocaleString()}</strong></span>
                <span>Port: <strong>{(manualResult as any).unique_ports ?? manualResult.unique_ports}</strong></span>
              </div>
              {(manualResult.tags || []).length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {manualResult.tags!.map(t => <TagBadge key={t} tag={t} />)}
                </div>
              )}
              {/* Shodan */}
              {shodanMap[manualResult.ip] && !shodanMap[manualResult.ip].error && (
                <div className="pt-1 border-t border-slate-200">
                  <p className="text-[10px] text-ink-400 font-semibold uppercase mb-1">Shodan</p>
                  <div className="text-xs text-ink-300 space-y-0.5">
                    {(shodanMap[manualResult.ip].ports || []).length > 0 && (
                      <p>Açık portlar: {shodanMap[manualResult.ip].ports!.join(', ')}</p>
                    )}
                    {(shodanMap[manualResult.ip].vulns || []).length > 0 && (
                      <p className="text-accent">CVE: {shodanMap[manualResult.ip].vulns!.join(', ')}</p>
                    )}
                    {(shodanMap[manualResult.ip].tags || []).length > 0 && (
                      <p>Etiketler: {shodanMap[manualResult.ip].tags!.join(', ')}</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
          {manualResult?.private && (
            <p className="text-xs text-ink-300 mt-2">Bu IP özel/iç ağ adresi, analiz edilmez.</p>
          )}
          {manualResult?.no_data && (
            <p className="text-xs text-ink-300 mt-2">Bu IP için seçilen zaman diliminde log bulunamadı.</p>
          )}
        </div>
      </div>

      {/* Özet */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Analiz Edilen IP', value: filtered.length, icon: Info,          color: '#64748b' },
          { label: 'Yüksek Risk (≥70)', value: highCount,       icon: XCircle,       color: '#dc2626' },
          { label: 'Orta Risk (35–69)', value: midCount,         icon: AlertTriangle, color: '#ea580c' },
          { label: 'Düşük / Temiz',    value: lowCount,          icon: CheckCircle,   color: '#16a34a' },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-surface-1 rounded-xl border border-slate-200 p-4 shadow-sm flex items-center gap-3">
            <div className="p-2.5 rounded-xl flex-shrink-0" style={{ backgroundColor: color + '15' }}>
              <Icon size={20} style={{ color }} />
            </div>
            <div>
              <p className="text-[10px] text-ink-300 uppercase tracking-wider font-medium leading-tight">{label}</p>
              <p className="text-lg font-bold text-ink-100 mt-0.5">{value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Sonuç tablosu */}
      <div className="bg-surface-1 rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="flex gap-1 bg-slate-100 rounded-lg p-1">
            {[['all', 'Tümü'], ['risk', 'Riskli'], ['clean', 'Temiz']].map(([v, l]) => (
              <button key={v} onClick={() => setFilter(v as any)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  filter === v ? 'bg-surface-1 text-ink-100 shadow-sm' : 'text-ink-300 hover:text-ink-200'
                }`}>{l}</button>
            ))}
          </div>
          {shodanLoading && (
            <span className="text-xs text-ink-400 flex items-center gap-1">
              <RefreshCw size={11} className="animate-spin" /> Shodan yükleniyor…
            </span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-1 border-b border-slate-200">
              <tr>
                {['Hedef IP / Ülke', 'Risk Skoru', 'Bağlantı', 'Engelleme', 'Port Çeşidi', 'Etiket', 'Shodan', 'Son Görülme'].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((r, i) => {
                const sh = shodanMap[r.ip]
                const rowBg = r.risk_score >= 70 ? 'bg-orange-50/40' : r.risk_score >= 35 ? 'bg-orange-50/30' : ''
                return (
                  <tr key={i} className={`hover:bg-slate-50 transition-colors ${rowBg}`}>
                    <td className="px-4 py-3">
                      <p className="font-mono text-ink-100 text-xs font-semibold">{r.ip}</p>
                      <p className="text-[10px] text-ink-400">{r.country || ''}</p>
                    </td>
                    <td className="px-4 py-3 min-w-[180px]"><ScoreBar score={r.risk_score} /></td>
                    <td className="px-4 py-3 text-ink-200 text-xs font-mono">{r.total?.toLocaleString() || '-'}</td>
                    <td className="px-4 py-3">
                      <span className="text-accent font-mono text-xs font-semibold">{r.blocked?.toLocaleString() || '-'}</span>
                      {r.block_rate !== undefined && (
                        <span className="text-ink-400 text-[10px] ml-1">({r.block_rate}%)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink-300 text-xs">{r.unique_ports ?? '-'}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {(r.tags || []).map(t => <TagBadge key={t} tag={t} />)}
                        {!r.tags?.length && <span className="text-ink-500 text-xs">—</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {sh && !sh.error ? (
                        <div className="text-xs space-y-0.5">
                          {(sh.ports || []).length > 0 && (
                            <p className="text-ink-300">
                              Portlar: <span className="font-mono">{sh.ports!.slice(0, 4).join(', ')}{sh.ports!.length > 4 ? '…' : ''}</span>
                            </p>
                          )}
                          {(sh.vulns || []).length > 0 && (
                            <p className="text-accent font-semibold">CVE: {sh.vulns!.length} adet</p>
                          )}
                          {(sh.tags || []).length > 0 && (
                            <p className="text-orange-600">{sh.tags!.join(', ')}</p>
                          )}
                        </div>
                      ) : sh?.error ? (
                        <span className="text-ink-500 text-xs">—</span>
                      ) : (
                        <span className="text-ink-500 text-xs">…</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink-400 text-xs whitespace-nowrap">
                      {r.last_seen ? fmtDate(r.last_seen) : '-'}
                    </td>
                  </tr>
                )
              })}
              {filtered.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-10 text-center text-ink-400">
                  {scanning ? 'Analiz ediliyor…' : '"Analizi Başlat" butonuna tıklayın.'}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
        {filtered.length > 0 && (
          <div className="px-4 py-2.5 border-t border-slate-200 bg-surface-1 flex justify-between items-center">
            <span className="text-xs text-ink-300">{filtered.length} IP analiz edildi</span>
            <a href="https://internetdb.shodan.io" target="_blank" rel="noreferrer"
              className="text-xs text-accent hover:underline flex items-center gap-1">
              <ExternalLink size={11} /> Shodan InternetDB
            </a>
          </div>
        )}
      </div>
    </div>
  )
}
