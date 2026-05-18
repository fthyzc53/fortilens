import { useEffect, useState, useCallback, Fragment } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'
import { fmtDate, fmtBytes } from '../utils/fmt'
import {
  ExternalLink, X, Search, ChevronDown, ChevronRight,
  Filter, RotateCcw, FileText
} from 'lucide-react'
import DateFilter, { DateParams } from '../components/DateFilter'
import SeverityBadge from '../components/SeverityBadge'
import SavedQueryMenu from '../components/SavedQueryMenu'

interface Options {
  actions: string[]
  log_types: string[]
  users: string[]
  apps: string[]
  src_ips: string[]
  hostnames: string[]
}

interface LogRow {
  timestamp: string
  device_id: string
  log_type: string
  log_subtype: string
  severity: string
  action: string
  src_ip: string
  dst_ip: string
  user: string
  app: string
  hostname: string
  sent_byte: number
  rcvd_byte: number
  raw_log: string
}

const ACTION_STYLE = (a: string) =>
  ['deny', 'drop', 'block', 'blocked', 'reset'].includes(a)
    ? 'bg-red-50 text-red-700'
    : 'bg-green-50 text-green-700'

const LOG_TYPE_STYLE: Record<string, string> = {
  traffic: 'bg-slate-100 text-ink-300',
  utm:     'bg-purple-50 text-purple-700',
  event:   'bg-blue-500/10 text-blue-600',
}

function IpInput({ label, value, onChange }: {
  label: string
  value: string
  onChange: (v: string) => void
}) {
  const [draft, setDraft] = useState(value)

  // Dışarıdan value değişince (tabloya tıklama) draft'ı güncelle
  useEffect(() => { setDraft(value) }, [value])

  const commit = () => {
    const trimmed = draft.trim()
    if (trimmed !== value) onChange(trimmed)
  }

  return (
    <div className="relative">
      <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-500 pointer-events-none" />
      <input
        type="text"
        placeholder={label}
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') commit() }}
        onBlur={commit}
        className={`w-full pl-8 pr-8 py-2 text-xs border rounded-lg font-mono
          focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent placeholder:text-ink-500 placeholder:font-sans
          ${value ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-200 text-ink-200'}`}
      />
      {(draft || value) && (
        <button
          onClick={() => { setDraft(''); onChange('') }}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-400 hover:text-red-500 transition-colors"
        >
          <X size={12} />
        </button>
      )}
    </div>
  )
}

function Badge({ label, cls }: { label: string; cls: string }) {
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap ${cls}`}>
      {label}
    </span>
  )
}

function RawLogRow({ raw }: { raw: string }) {
  if (!raw) return <span className="text-ink-500 italic">raw log yok</span>

  // key=value çiftlerini parse et
  const pairs: [string, string][] = []
  const re = /(\w+)=(?:"([^"]*)"|(\S*))/g
  let m: RegExpExecArray | null
  while ((m = re.exec(raw)) !== null) {
    pairs.push([m[1], m[2] ?? m[3]])
  }

  if (pairs.length === 0) {
    return <span className="font-mono text-[11px] text-ink-300 break-all">{raw}</span>
  }

  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {pairs.map(([k, v]) => (
        <span key={k} className="text-[11px]">
          <span className="text-ink-400 font-medium">{k}=</span>
          <span className="text-ink-200 font-mono">{v || '""'}</span>
        </span>
      ))}
    </div>
  )
}

export default function Logs() {
  const { selectedDevice } = useDeviceStore()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const [dateP, setDateP] = useState<DateParams>({
    date: searchParams.get('date') || new Date().toISOString().slice(0, 10),
    hours: Number(searchParams.get('hours')) || 24,
  })

  const [filters, setFilters] = useState({
    src_ip:   searchParams.get('src_ip')   || '',
    dst_ip:   searchParams.get('dst_ip')   || '',
    hostname: searchParams.get('hostname') || '',
    user:     searchParams.get('user')     || '',
    action:   searchParams.get('action')   || '',
    log_type: searchParams.get('log_type') || '',
    app:      searchParams.get('app')      || '',
    hours:    Number(searchParams.get('hours')) || 24,
  })

  // Arama kutusu — birden fazla alana aynı anda
  const [searchQ, setSearchQ] = useState(searchParams.get('q') || '')

  // filters + searchQ + dateP → URL'ye senkronize (saved view / paylaşılabilir link)
  useEffect(() => {
    const next = new URLSearchParams()
    const writeIf = (k: string, v: string | number) => { if (v) next.set(k, String(v)) }
    writeIf('src_ip',   filters.src_ip)
    writeIf('dst_ip',   filters.dst_ip)
    writeIf('hostname', filters.hostname)
    writeIf('user',     filters.user)
    writeIf('action',   filters.action)
    writeIf('log_type', filters.log_type)
    writeIf('app',      filters.app)
    writeIf('q',        searchQ)
    writeIf('date',     dateP.date || '')
    if (dateP.hours && dateP.hours !== 24) next.set('hours', String(dateP.hours))
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, searchQ, dateP])

  const [options, setOptions] = useState<Options>({
    actions: [], log_types: [], users: [], apps: [], src_ips: [], hostnames: [],
  })
  const [logs, setLogs]       = useState<LogRow[]>([])
  const [total, setTotal]     = useState(0)
  const [page, setPage]       = useState(0)
  const [loading, setLoading] = useState(false)
  const [expanded, setExpanded] = useState<number | null>(null)
  const limit = 100

  useEffect(() => {
    setFilters(f => ({ ...f, hours: dateP.hours }))
  }, [dateP])

  const update = (key: string, val: string) =>
    setFilters(f => ({ ...f, [key]: val }))

  const clearFilter = (key: string) => update(key, '')

  const resetAll = () => {
    setFilters(f => ({ ...f, src_ip: '', dst_ip: '', hostname: '', user: '', action: '', log_type: '', app: '' }))
    setSearchQ('')
  }

  const activeFilters = ['src_ip', 'dst_ip', 'hostname', 'user', 'action', 'log_type', 'app']
    .filter(k => (filters as any)[k])
    .filter(k => !(k === 'hostname' && filters.dst_ip)) // dst_ip varken hostname etiketi gösterme
  const activeCount = activeFilters.length + (searchQ ? 1 : 0)

  // Options yükle
  useEffect(() => {
    const params: Record<string, any> = { hours: dateP.hours, ...(dateP.date ? { date: dateP.date } : {}) }
    if (selectedDevice) params.device_id = selectedDevice
    api.get('/logs/options', { params }).then(r => setOptions(r.data)).catch(() => {})
  }, [selectedDevice, dateP])

  useEffect(() => { setPage(0); setExpanded(null) }, [selectedDevice, filters, searchQ])

  // Log sorgusu
  const fetchLogs = useCallback(() => {
    setLoading(true)
    const params: Record<string, any> = {
      ...filters,
      ...(dateP.date ? { date: dateP.date } : {}),
      limit,
      offset: page * limit,
    }
    if (selectedDevice) params.device_id = selectedDevice
    if (searchQ) params.q = searchQ
    Object.keys(params).forEach(k => { if (!params[k] && params[k] !== 0) delete params[k] })

    api.get('/logs/', { params })
      .then(r => { setLogs(r.data.data); setTotal(r.data.total) })
      .finally(() => setLoading(false))
  }, [selectedDevice, filters, dateP, page, searchQ])

  useEffect(() => { fetchLogs() }, [fetchLogs])

  const totalPages = Math.ceil(Math.min(total, 10000) / limit)

  const SELECT_FIELDS = [
    { key: 'action',   label: 'Aksiyon',   opts: options.actions },
    { key: 'log_type', label: 'Log Tipi',  opts: options.log_types },
    { key: 'user',     label: 'Kullanıcı', opts: options.users },
    { key: 'app',      label: 'Uygulama',  opts: options.apps },
  ]

  return (
    <div className="space-y-4">

      {/* Başlık */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-3">
          <FileText size={18} className="text-red-600" aria-hidden="true" />
          <h2 className="text-xl font-bold text-ink-100">Log Explorer</h2>
          {activeCount > 0 && (
            <span className="text-xs bg-red-50 text-red-600 px-2 py-0.5 rounded-full font-semibold border border-red-100">
              {activeCount} filtre aktif
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {activeCount > 0 && (
            <button
              onClick={resetAll}
              className="flex items-center gap-1.5 text-xs text-ink-400 hover:text-ink-300 transition-colors">
              <RotateCcw size={12} aria-hidden="true" />
              Sıfırla
            </button>
          )}
          <SavedQueryMenu
            currentParams={{
              src_ip:   filters.src_ip,
              dst_ip:   filters.dst_ip,
              hostname: filters.hostname,
              user:     filters.user,
              action:   filters.action,
              log_type: filters.log_type,
              app:      filters.app,
              q:        searchQ,
              date:     dateP.date,
              hours:    dateP.hours,
            }}
            onApply={(p) => {
              // Kayıtlı görünüm seçildi — filter+searchQ+dateP'i geri yükle
              setFilters({
                src_ip:   p.src_ip   || '',
                dst_ip:   p.dst_ip   || '',
                hostname: p.hostname || '',
                user:     p.user     || '',
                action:   p.action   || '',
                log_type: p.log_type || '',
                app:      p.app      || '',
                hours:    Number(p.hours) || 24,
              })
              setSearchQ(p.q || '')
              setDateP({
                date:  p.date || new Date().toISOString().slice(0, 10),
                hours: Number(p.hours) || 24,
              })
            }}
          />
          <span className="text-xs text-ink-400 tabular-nums">
            {total.toLocaleString('tr-TR')} kayıt
          </span>
        </div>
      </div>

      {/* Arama + Filtreler */}
      <div className="bg-surface-1 border border-slate-200 rounded-xl p-3 shadow-sm space-y-3">
        {/* Üst satır: genel arama + IP filtreler */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {/* Genel arama */}
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
            <input
              type="text"
              placeholder="Genel arama…"
              value={searchQ}
              onChange={e => setSearchQ(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && fetchLogs()}
              className="w-full pl-8 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent placeholder:text-ink-500"
            />
            {searchQ && (
              <button onClick={() => setSearchQ('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-300">
                <X size={13} />
              </button>
            )}
          </div>

          {/* Kaynak IP */}
          <IpInput
            label="Kaynak IP"
            value={filters.src_ip}
            onChange={v => update('src_ip', v)}
          />

          {/* Hedef IP / Domain */}
          <IpInput
            label="Hedef IP / Domain"
            value={filters.dst_ip || filters.hostname}
            onChange={v => {
              // IP gibi görünüyorsa dst_ip, değilse hostname
              const isIp = /^[\d.:]+$/.test(v)
              if (isIp) { update('dst_ip', v); update('hostname', '') }
              else      { update('hostname', v); update('dst_ip', '') }
            }}
          />
        </div>

        {/* Dropdown filtreler */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2">
          {SELECT_FIELDS.map(({ key, label, opts }) => (
            <div key={key} className="relative">
              <Filter size={11} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-500 pointer-events-none" />
              <select
                value={(filters as any)[key]}
                onChange={e => update(key, e.target.value)}
                className={`w-full bg-surface-1 border text-xs rounded-lg pl-7 pr-6 py-2 shadow-sm appearance-none
                  focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent cursor-pointer
                  ${(filters as any)[key]
                    ? 'border-red-300 text-red-700 font-semibold bg-red-50'
                    : 'border-slate-200 text-ink-300'
                  }`}
              >
                <option value="">Tüm {label}</option>
                {opts.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
              {(filters as any)[key] && (
                <button
                  onClick={() => clearFilter(key)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-red-600 hover:text-red-600">
                  <X size={11} />
                </button>
              )}
            </div>
          ))}
          <DateFilter value={dateP} onChange={setDateP} />
        </div>
      </div>

      {/* Aktif filtre etiketleri */}
      {activeCount > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {searchQ && (
            <span className="flex items-center gap-1 text-xs bg-red-50 border border-red-200 text-red-700 px-2.5 py-1 rounded-full">
              <Search size={10} />
              <strong>{searchQ}</strong>
              <button onClick={() => setSearchQ('')}><X size={10} /></button>
            </span>
          )}
          {activeFilters.map(key => {
            const labels: Record<string, string> = {
              src_ip: 'Kaynak IP', dst_ip: 'Hedef IP', hostname: 'Domain',
              user: 'Kullanıcı', action: 'Aksiyon', log_type: 'Tip', app: 'Uygulama',
            }
            return (
              <span key={key} className="flex items-center gap-1 text-xs bg-red-50 border border-red-200 text-red-700 px-2.5 py-1 rounded-full">
                {labels[key]}: <strong>{(filters as any)[key]}</strong>
                <button onClick={() => clearFilter(key)}><X size={10} /></button>
              </span>
            )
          })}
        </div>
      )}

      {/* Tablo */}
      <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-surface-1 border-b border-slate-200">
              <tr>
                <th className="w-6" />
                {['Zaman', 'Cihaz', 'Tip', 'Severity', 'Aksiyon', 'Kaynak IP', 'Hedef', 'Kullanıcı', 'Uygulama', 'TX', 'RX'].map(h => (
                  <th key={h} className="px-3 py-2.5 text-left text-ink-300 font-semibold uppercase tracking-wider whitespace-nowrap text-[10px]">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && logs.length === 0 && (
                <tr><td colSpan={12} className="px-4 py-8 text-center text-ink-500 text-xs">Yükleniyor…</td></tr>
              )}
              {!loading && logs.length === 0 && (
                <tr><td colSpan={12} className="px-4 py-8 text-center text-ink-400">Log bulunamadı</td></tr>
              )}
              {logs.map((l, i) => (
                <Fragment key={i}>
                  <tr
                    onClick={() => setExpanded(expanded === i ? null : i)}
                    className={`hover:bg-slate-50 transition-colors cursor-pointer ${
                      expanded === i ? 'bg-surface-1' : ''
                    } ${loading ? 'opacity-50' : ''}`}
                  >
                    {/* Expand toggle */}
                    <td className="pl-2">
                      {expanded === i
                        ? <ChevronDown size={12} className="text-ink-400" />
                        : <ChevronRight size={12} className="text-ink-500" />}
                    </td>

                    <td className="px-3 py-2 text-ink-400 whitespace-nowrap font-mono text-[10px]">
                      {fmtDate(l.timestamp)}
                    </td>

                    <td className="px-3 py-2 text-ink-300 whitespace-nowrap text-[10px]">
                      {l.device_id}
                    </td>

                    {/* Tip: log_type / log_subtype */}
                    <td className="px-3 py-2 whitespace-nowrap">
                      <div className="flex flex-col gap-0.5">
                        <Badge
                          label={l.log_type}
                          cls={LOG_TYPE_STYLE[l.log_type] || 'bg-slate-100 text-ink-300'}
                        />
                        {l.log_subtype && l.log_subtype !== l.log_type && (
                          <span className="text-[9px] text-ink-400 pl-0.5">{l.log_subtype}</span>
                        )}
                      </div>
                    </td>

                    {/* Severity */}
                    <td className="px-3 py-2 whitespace-nowrap">
                      {l.severity
                        ? <SeverityBadge level={l.severity} raw />
                        : <span className="text-ink-500">—</span>}
                    </td>

                    {/* Aksiyon */}
                    <td className="px-3 py-2 whitespace-nowrap">
                      <Badge label={l.action || '—'} cls={ACTION_STYLE(l.action)} />
                    </td>

                    {/* Kaynak IP */}
                    <td className="px-3 py-2 whitespace-nowrap">
                      <button
                        onClick={e => { e.stopPropagation(); navigate(`/host/${l.src_ip}`) }}
                        className="font-mono text-red-600 hover:text-red-800 hover:underline flex items-center gap-1 text-[10px]"
                      >
                        {l.src_ip}
                        <ExternalLink size={9} className="opacity-50" />
                      </button>
                    </td>

                    {/* Hedef: hostname > dst_ip */}
                    <td className="px-3 py-2 whitespace-nowrap max-w-[160px]">
                      {l.hostname ? (
                        <div>
                          <button
                            onClick={e => { e.stopPropagation(); update('hostname', l.hostname) }}
                            className="text-ink-200 hover:text-red-600 hover:underline truncate block max-w-[150px] text-[10px]"
                            title={l.hostname}
                          >
                            {l.hostname}
                          </button>
                          <span className="font-mono text-[9px] text-ink-400">{l.dst_ip}</span>
                        </div>
                      ) : (
                        <button
                          onClick={e => { e.stopPropagation(); update('dst_ip', l.dst_ip) }}
                          className="font-mono text-ink-300 hover:text-red-600 hover:underline text-[10px]"
                        >
                          {l.dst_ip || '—'}
                        </button>
                      )}
                    </td>

                    {/* Kullanıcı */}
                    <td className="px-3 py-2 whitespace-nowrap">
                      {l.user ? (
                        <button
                          onClick={e => { e.stopPropagation(); update('user', l.user) }}
                          className="text-red-600 hover:underline text-[10px]"
                        >
                          {l.user}
                        </button>
                      ) : <span className="text-ink-500">—</span>}
                    </td>

                    {/* Uygulama */}
                    <td className="px-3 py-2 whitespace-nowrap max-w-[120px]">
                      {l.app ? (
                        <button
                          onClick={e => { e.stopPropagation(); update('app', l.app) }}
                          className="text-ink-300 hover:text-red-600 hover:underline truncate block max-w-[110px] text-[10px]"
                          title={l.app}
                        >
                          {l.app}
                        </button>
                      ) : <span className="text-ink-500">—</span>}
                    </td>

                    <td className="px-3 py-2 text-ink-400 font-mono text-[10px] whitespace-nowrap">
                      {fmtBytes(l.sent_byte)}
                    </td>
                    <td className="px-3 py-2 text-ink-400 font-mono text-[10px] whitespace-nowrap">
                      {fmtBytes(l.rcvd_byte)}
                    </td>
                  </tr>

                  {/* Expand: raw log */}
                  {expanded === i && (
                    <tr className="bg-surface-1 border-b border-slate-200">
                      <td />
                      <td colSpan={11} className="px-4 py-3">
                        <p className="text-[10px] font-semibold text-ink-400 uppercase tracking-wider mb-2">
                          Raw Log
                        </p>
                        <RawLogRow raw={l.raw_log} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>

        {/* Sayfalama */}
        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between bg-surface-1">
          <span className="text-xs text-ink-300 tabular-nums">
            {total > 0
              ? `${(page * limit + 1).toLocaleString('tr-TR')}–${Math.min((page + 1) * limit, total).toLocaleString('tr-TR')} / ${total.toLocaleString('tr-TR')} kayıt`
              : '0 kayıt'}
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page === 0}
              onClick={() => setPage(p => p - 1)}
              className="px-3 py-1.5 text-xs bg-surface-1 border border-slate-200 rounded-lg disabled:opacity-30 hover:bg-slate-100 transition-colors font-medium"
            >
              ← Önceki
            </button>
            <span className="text-xs text-ink-300 tabular-nums font-medium">
              {page + 1} / {totalPages || 1}
            </span>
            <button
              disabled={(page + 1) * limit >= Math.min(total, 10000)}
              onClick={() => setPage(p => p + 1)}
              className="px-3 py-1.5 text-xs bg-surface-1 border border-slate-200 rounded-lg disabled:opacity-30 hover:bg-slate-100 transition-colors font-medium"
            >
              Sonraki →
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
