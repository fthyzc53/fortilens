import { useEffect, useState } from 'react'
import api from '../api/client'
import { Plus, Trash2, ToggleLeft, ToggleRight, Bell } from 'lucide-react'
import { fmtDate } from '../utils/fmt'

const METRICS = [
  { value: 'threat_count', label: 'Tehdit Sayısı' },
  { value: 'blocked_count', label: 'Engellenen Bağlantı' },
  { value: 'bandwidth_gb', label: 'Bant Genişliği (GB)' },
]

export default function AlertRules() {
  const [rules, setRules] = useState<any[]>([])
  const [logs, setLogs] = useState<any[]>([])
  const [form, setForm] = useState({ name: '', device_id: '', metric: 'threat_count', threshold: 100, window_minutes: 60, email: '' })
  const [showForm, setShowForm] = useState(false)

  const load = () => {
    api.get('/alerts/rules').then(r => setRules(r.data))
    api.get('/alerts/logs').then(r => setLogs(r.data))
  }
  useEffect(() => { load() }, [])

  const create = async () => {
    await api.post('/alerts/rules', { ...form, device_id: form.device_id || null })
    setShowForm(false)
    load()
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-ink-100">Alarm Kuralları</h2>
        <button onClick={() => setShowForm(s => !s)}
          className="flex items-center gap-2 text-white text-sm px-4 py-2 rounded-lg transition-colors"
          style={{ backgroundColor: '#EF4444' }}>
          <Plus size={16} /> Yeni Kural
        </button>
      </div>

      {showForm && (
        <div className="bg-surface-1 border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
          <h3 className="font-semibold text-ink-200">Yeni Alarm Kuralı</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-ink-300 font-medium">Kural Adı</label>
              <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                className="mt-1 w-full bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent" />
            </div>
            <div>
              <label className="text-xs text-ink-300 font-medium">Cihaz ID (boş = tüm cihazlar)</label>
              <input value={form.device_id} onChange={e => setForm(f => ({ ...f, device_id: e.target.value }))}
                placeholder="Boş bırakılırsa tüm cihazlar"
                className="mt-1 w-full bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent" />
            </div>
            <div>
              <label className="text-xs text-ink-300 font-medium">Metrik</label>
              <select value={form.metric} onChange={e => setForm(f => ({ ...f, metric: e.target.value }))}
                className="mt-1 w-full bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent">
                {METRICS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-ink-300 font-medium">Eşik Değeri</label>
              <input type="number" value={form.threshold} onChange={e => setForm(f => ({ ...f, threshold: +e.target.value }))}
                className="mt-1 w-full bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent" />
            </div>
            <div>
              <label className="text-xs text-ink-300 font-medium">Zaman Penceresi (dakika)</label>
              <input type="number" value={form.window_minutes} onChange={e => setForm(f => ({ ...f, window_minutes: +e.target.value }))}
                className="mt-1 w-full bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent" />
            </div>
            <div>
              <label className="text-xs text-ink-300 font-medium">E-posta</label>
              <input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                className="mt-1 w-full bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent" />
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={create}
              className="text-white text-sm px-4 py-2 rounded-lg transition-colors"
              style={{ backgroundColor: '#EF4444' }}>
              Kaydet
            </button>
            <button onClick={() => setShowForm(false)}
              className="bg-slate-100 hover:bg-slate-200 text-ink-200 text-sm px-4 py-2 rounded-lg transition-colors">
              İptal
            </button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        {rules.map(r => (
          <div key={r.id} className="bg-surface-1 border border-slate-200 rounded-xl p-4 flex items-center gap-4 shadow-sm">
            <div className="p-2 rounded-lg bg-orange-50">
              <Bell size={18} className="text-orange-500" />
            </div>
            <div className="flex-1">
              <p className="font-semibold text-ink-100">{r.name}</p>
              <p className="text-xs text-ink-400 mt-0.5">
                <span className="text-ink-300">{METRICS.find(m => m.value === r.metric)?.label}</span>
                {' '}≥ <span className="font-semibold text-ink-200">{r.threshold}</span>
                {' · '}{r.window_minutes} dakika
                {' · '}{r.device_id || 'Tüm cihazlar'}
                {' · '}<span className="text-accent">{r.email}</span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={async () => { await api.put(`/alerts/rules/${r.id}`); load() }}>
                {r.enabled
                  ? <ToggleRight size={22} className="text-green-500" />
                  : <ToggleLeft size={22} className="text-ink-500" />}
              </button>
              <button onClick={async () => { await api.delete(`/alerts/rules/${r.id}`); load() }}>
                <Trash2 size={16} className="text-ink-500 hover:text-accent transition-colors" />
              </button>
            </div>
          </div>
        ))}
        {rules.length === 0 && (
          <div className="bg-surface-1 border border-slate-200 rounded-xl p-8 text-center shadow-sm">
            <Bell size={32} className="text-ink-500 mx-auto mb-3" />
            <p className="text-ink-300 font-medium">Henüz alarm kuralı yok</p>
            <p className="text-ink-400 text-sm mt-1">Yukarıdan yeni bir kural ekleyin.</p>
          </div>
        )}
      </div>

      {logs.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-ink-300 mb-3">Son Tetiklenenler</h3>
          <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            <table className="w-full text-xs">
              <thead className="bg-surface-1 border-b border-slate-200">
                <tr>{['Zaman', 'Kural', 'Cihaz', 'Metrik', 'Değer', 'Eşik'].map(h => (
                  <th key={h} className="px-3 py-2 text-left text-ink-300 font-semibold uppercase tracking-wider">{h}</th>
                ))}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l, i) => (
                  <tr key={i} className="hover:bg-slate-50 transition-colors">
                    <td className="px-3 py-2 text-ink-400">{fmtDate(l.triggered_at)}</td>
                    <td className="px-3 py-2 text-ink-300">Kural #{l.rule_id}</td>
                    <td className="px-3 py-2 text-ink-300">{l.device_id || 'Tümü'}</td>
                    <td className="px-3 py-2 text-ink-300">{l.metric}</td>
                    <td className="px-3 py-2 font-semibold" style={{ color: '#EF4444' }}>{l.value?.toFixed(1)}</td>
                    <td className="px-3 py-2 text-ink-400">{l.threshold}</td>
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
