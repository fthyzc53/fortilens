import { useEffect, useState } from 'react'
import api from '../api/client'
import {
  Plus, Trash2, ToggleLeft, ToggleRight, Bell, Mail, Webhook, X,
  ShieldAlert, AlertTriangle, Ban, Zap, Activity, Database, Sparkles,
} from 'lucide-react'
import { fmtDate } from '../utils/fmt'

const METRICS = [
  { value: 'threat_count',  label: 'Tehdit Sayısı' },
  { value: 'blocked_count', label: 'Engellenen Bağlantı' },
  { value: 'bandwidth_gb',  label: 'Bant Genişliği (GB)' },
]

const TEMPLATE_ICONS: Record<string, any> = {
  'shield-alert':   ShieldAlert,
  'alert-triangle': AlertTriangle,
  'ban':            Ban,
  'zap':            Zap,
  'activity':       Activity,
  'database':       Database,
}

interface AlertTemplate {
  id: string
  icon: string
  category: string
  name: string
  description: string
  metric: string
  threshold: number
  window_minutes: number
}

interface AlertRuleForm {
  name: string
  device_id: string
  metric: string
  threshold: number
  window_minutes: number
  email: string
  slack_webhook: string
  teams_webhook: string
  generic_webhook: string
}

const EMPTY_FORM: AlertRuleForm = {
  name: '',
  device_id: '',
  metric: 'threat_count',
  threshold: 100,
  window_minutes: 60,
  email: '',
  slack_webhook: '',
  teams_webhook: '',
  generic_webhook: '',
}

export default function AlertRules() {
  const [rules, setRules]         = useState<any[]>([])
  const [logs, setLogs]           = useState<any[]>([])
  const [templates, setTemplates] = useState<AlertTemplate[]>([])
  const [form, setForm]           = useState<AlertRuleForm>(EMPTY_FORM)
  const [showForm, setShowForm]   = useState(false)
  const [showTemplates, setShowTemplates] = useState(false)
  const [error, setError]         = useState<string | null>(null)
  const [saving, setSaving]       = useState(false)

  const load = () => {
    api.get('/alerts/rules').then(r => setRules(r.data)).catch(() => {})
    api.get('/alerts/logs').then(r => setLogs(r.data)).catch(() => {})
    api.get('/alerts/templates').then(r => setTemplates(r.data)).catch(() => {})
  }
  useEffect(() => { load() }, [])

  const channelCount = (r: any) =>
    [r.email, r.slack_webhook, r.teams_webhook, r.generic_webhook].filter(Boolean).length

  const startFromTemplate = (t: AlertTemplate) => {
    setForm({
      ...EMPTY_FORM,
      name:           t.name,
      metric:         t.metric,
      threshold:      t.threshold,
      window_minutes: t.window_minutes,
    })
    setShowTemplates(false)
    setShowForm(true)
    setError(null)
  }

  const openBlankForm = () => {
    setForm(EMPTY_FORM)
    setShowForm(true)
    setShowTemplates(false)
    setError(null)
  }

  const create = async () => {
    setError(null)
    setSaving(true)
    try {
      const payload: any = {
        name: form.name.trim(),
        device_id: form.device_id.trim() || null,
        metric: form.metric,
        threshold: form.threshold,
        window_minutes: form.window_minutes,
      }
      // Sadece doldurulmuş kanalları gönder
      if (form.email.trim())           payload.email           = form.email.trim()
      if (form.slack_webhook.trim())   payload.slack_webhook   = form.slack_webhook.trim()
      if (form.teams_webhook.trim())   payload.teams_webhook   = form.teams_webhook.trim()
      if (form.generic_webhook.trim()) payload.generic_webhook = form.generic_webhook.trim()

      await api.post('/alerts/rules', payload)
      setShowForm(false)
      setForm(EMPTY_FORM)
      load()
    } catch (e: any) {
      const detail = e?.response?.data?.detail
      if (Array.isArray(detail)) {
        setError(detail.map((d: any) => d.msg).join(', '))
      } else {
        setError(detail || 'Kaydedilemedi')
      }
    } finally {
      setSaving(false)
    }
  }

  // Şablonları kategoriye göre grupla
  const byCategory = templates.reduce((acc, t) => {
    (acc[t.category] = acc[t.category] || []).push(t)
    return acc
  }, {} as Record<string, AlertTemplate[]>)

  return (
    <div className="space-y-6">
      {/* Başlık */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink-100">Alarm Kuralları</h2>
          <p className="text-xs text-ink-400 mt-0.5">
            Eşik bazlı uyarı kuralları — e-posta, Slack, MS Teams ve webhook desteği.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => { setShowTemplates(s => !s); setShowForm(false) }}
            className="btn-ghost flex items-center gap-1.5">
            <Sparkles size={14} aria-hidden="true" />
            Şablonlar
            {templates.length > 0 && (
              <span className="text-[10px] bg-red-100 text-red-700 px-1.5 py-0.5 rounded-full font-semibold">
                {templates.length}
              </span>
            )}
          </button>
          <button onClick={openBlankForm}
            className="btn-primary flex items-center gap-1.5">
            <Plus size={14} aria-hidden="true" /> Yeni Kural
          </button>
        </div>
      </div>

      {/* Template gallery */}
      {showTemplates && (
        <div className="bg-surface-1 border border-slate-200 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Sparkles size={16} className="text-accent" aria-hidden="true" />
              <h3 className="font-semibold text-ink-100">Hazır Şablonlar</h3>
            </div>
            <button onClick={() => setShowTemplates(false)}
              aria-label="Şablonları kapat"
              className="text-ink-400 hover:text-ink-200">
              <X size={15} aria-hidden="true" />
            </button>
          </div>
          {Object.entries(byCategory).map(([category, items]) => (
            <div key={category} className="mb-4 last:mb-0">
              <p className="text-[10px] uppercase tracking-widest font-bold text-ink-400 mb-2">{category}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {items.map(t => {
                  const Icon = TEMPLATE_ICONS[t.icon] || Bell
                  return (
                    <button key={t.id} onClick={() => startFromTemplate(t)}
                      className="text-left p-3 rounded-lg border border-slate-200 hover:border-red-300 hover:bg-red-50/40 transition-all focus:outline-none focus:ring-2 focus:ring-accent group">
                      <div className="flex items-start gap-3">
                        <div className="p-2 rounded-lg bg-red-50 text-accent group-hover:bg-red-100 transition-colors">
                          <Icon size={16} aria-hidden="true" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-semibold text-ink-100 truncate">{t.name}</div>
                          <div className="text-[11px] text-ink-400 mt-1 line-clamp-2">{t.description}</div>
                          <div className="text-[10px] text-ink-500 mt-1.5 font-mono">
                            ≥ {t.threshold} · {t.window_minutes}dk
                          </div>
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Yeni kural formu */}
      {showForm && (
        <div className="bg-surface-1 border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-ink-200">Yeni Alarm Kuralı</h3>
            <button onClick={() => setShowForm(false)}
              aria-label="Formu kapat"
              className="text-ink-400 hover:text-ink-200">
              <X size={15} aria-hidden="true" />
            </button>
          </div>

          {/* Temel parametreler */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ar-name" className="text-xs text-ink-300 font-medium">Kural Adı</label>
              <input id="ar-name" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="Örn. Mesai dışı yüksek trafik"
                className="mt-1 w-full bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent" />
            </div>
            <div>
              <label htmlFor="ar-device" className="text-xs text-ink-300 font-medium">Cihaz ID</label>
              <input id="ar-device" value={form.device_id} onChange={e => setForm(f => ({ ...f, device_id: e.target.value }))}
                placeholder="Boş bırakılırsa tüm cihazlar"
                className="mt-1 w-full bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent" />
            </div>
            <div>
              <label htmlFor="ar-metric" className="text-xs text-ink-300 font-medium">Metrik</label>
              <select id="ar-metric" value={form.metric} onChange={e => setForm(f => ({ ...f, metric: e.target.value }))}
                className="mt-1 w-full bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent">
                {METRICS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="ar-threshold" className="text-xs text-ink-300 font-medium">Eşik Değeri</label>
              <input id="ar-threshold" type="number" value={form.threshold}
                onChange={e => setForm(f => ({ ...f, threshold: +e.target.value }))}
                className="mt-1 w-full bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent" />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="ar-window" className="text-xs text-ink-300 font-medium">Zaman Penceresi (dakika)</label>
              <input id="ar-window" type="number" value={form.window_minutes}
                onChange={e => setForm(f => ({ ...f, window_minutes: +e.target.value }))}
                className="mt-1 w-full md:w-1/2 bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent" />
              <p className="text-[10px] text-ink-400 mt-1">Son N dakika içindeki olaylara bakılır.</p>
            </div>
          </div>

          {/* Bildirim kanalları */}
          <div className="border-t border-slate-100 pt-4">
            <p className="text-xs font-semibold text-ink-200 mb-2">Bildirim Kanalları</p>
            <p className="text-[11px] text-ink-400 mb-3">En az bir kanal tanımlanmalı. Boş bıraktıkların gönderilmez.</p>
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Mail size={14} className="text-ink-400 flex-shrink-0" aria-hidden="true" />
                <input id="ar-email" type="email" value={form.email}
                  onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                  placeholder="alerts@example.com"
                  aria-label="E-posta adresi"
                  className="flex-1 bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent" />
              </div>
              <div className="flex items-center gap-2">
                <svg className="flex-shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="#611f69" aria-hidden="true">
                  <path d="M5 15a2 2 0 1 1-2-2h2v2zm1 0a2 2 0 1 1 4 0v5a2 2 0 1 1-4 0v-5zm2-8a2 2 0 1 1 2-2v2H8zm0 1a2 2 0 1 1 0 4H3a2 2 0 1 1 0-4h5zm8 2a2 2 0 1 1 2 2h-2v-2zm-1 0a2 2 0 1 1-4 0V5a2 2 0 1 1 4 0v5zm-2 8a2 2 0 1 1-2 2v-2h2zm0-1a2 2 0 1 1 0-4h5a2 2 0 1 1 0 4h-5z" />
                </svg>
                <input id="ar-slack" type="url" value={form.slack_webhook}
                  onChange={e => setForm(f => ({ ...f, slack_webhook: e.target.value }))}
                  placeholder="https://hooks.slack.com/services/..."
                  aria-label="Slack Incoming Webhook URL"
                  className="flex-1 bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent font-mono text-xs" />
              </div>
              <div className="flex items-center gap-2">
                <svg className="flex-shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="#6264a7" aria-hidden="true">
                  <path d="M20.5 10a3.5 3.5 0 0 1-3.5 3.5h-1V18a4 4 0 0 1-8 0v-1H4.5A2.5 2.5 0 0 1 2 14.5v-5A2.5 2.5 0 0 1 4.5 7H8V5a3 3 0 1 1 6 0v2h3a3.5 3.5 0 0 1 3.5 3z" />
                </svg>
                <input id="ar-teams" type="url" value={form.teams_webhook}
                  onChange={e => setForm(f => ({ ...f, teams_webhook: e.target.value }))}
                  placeholder="https://outlook.office.com/webhook/..."
                  aria-label="MS Teams Incoming Webhook URL"
                  className="flex-1 bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent font-mono text-xs" />
              </div>
              <div className="flex items-center gap-2">
                <Webhook size={14} className="text-ink-400 flex-shrink-0" aria-hidden="true" />
                <input id="ar-webhook" type="url" value={form.generic_webhook}
                  onChange={e => setForm(f => ({ ...f, generic_webhook: e.target.value }))}
                  placeholder="https://your-soar.example.com/api/alerts"
                  aria-label="Genel Webhook URL"
                  className="flex-1 bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent font-mono text-xs" />
              </div>
            </div>
          </div>

          {/* Hata */}
          {error && (
            <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          {/* Aksiyonlar */}
          <div className="flex gap-2 pt-2 border-t border-slate-100">
            <button onClick={create} disabled={saving || !form.name.trim()}
              className="btn-primary text-sm disabled:opacity-50">
              {saving ? 'Kaydediliyor…' : 'Kaydet'}
            </button>
            <button onClick={() => setShowForm(false)} className="btn-ghost text-sm">İptal</button>
          </div>
        </div>
      )}

      {/* Kural listesi */}
      <div className="space-y-2">
        {rules.map(r => {
          const channels = channelCount(r)
          return (
            <div key={r.id} className="bg-surface-1 border border-slate-200 rounded-xl p-4 flex items-center gap-4 shadow-sm">
              <div className={`p-2 rounded-lg ${r.enabled ? 'bg-red-50' : 'bg-slate-100'}`}>
                <Bell size={18} className={r.enabled ? 'text-accent' : 'text-ink-500'} aria-hidden="true" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-semibold text-ink-100 truncate">{r.name}</p>
                  {!r.enabled && (
                    <span className="text-[10px] bg-slate-100 text-ink-400 px-1.5 py-0.5 rounded-full font-semibold">PASİF</span>
                  )}
                </div>
                <p className="text-xs text-ink-400 mt-0.5">
                  <span className="text-ink-300">{METRICS.find(m => m.value === r.metric)?.label}</span>
                  {' '}≥ <span className="font-semibold text-ink-200">{r.threshold}</span>
                  {' · '}{r.window_minutes} dk
                  {' · '}{r.device_id || 'Tüm cihazlar'}
                </p>
                {/* Kanal rozetleri */}
                <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                  {r.email           && <span className="inline-flex items-center gap-1 text-[10px] bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded-full"><Mail size={9} aria-hidden="true" />E-posta</span>}
                  {r.slack_webhook   && <span className="inline-flex items-center gap-1 text-[10px] bg-purple-50 text-purple-700 px-1.5 py-0.5 rounded-full">Slack</span>}
                  {r.teams_webhook   && <span className="inline-flex items-center gap-1 text-[10px] bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded-full">Teams</span>}
                  {r.generic_webhook && <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded-full"><Webhook size={9} aria-hidden="true" />Webhook</span>}
                  {channels === 0 && <span className="text-[10px] text-red-600">⚠ Kanal yok</span>}
                </div>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <button onClick={async () => { await api.put(`/alerts/rules/${r.id}`); load() }}
                  aria-label={r.enabled ? 'Kuralı devre dışı bırak' : 'Kuralı aktifleştir'}
                  className="p-1 rounded hover:bg-slate-50 transition-colors">
                  {r.enabled
                    ? <ToggleRight size={22} className="text-emerald-500" aria-hidden="true" />
                    : <ToggleLeft size={22} className="text-ink-400" aria-hidden="true" />}
                </button>
                <button onClick={async () => {
                    if (confirm(`"${r.name}" kuralını silmek istediğine emin misin?`)) {
                      await api.delete(`/alerts/rules/${r.id}`); load()
                    }
                  }}
                  aria-label={`${r.name} kuralını sil`}
                  className="p-1 rounded text-ink-400 hover:text-red-600 hover:bg-red-50 transition-colors">
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          )
        })}
        {rules.length === 0 && (
          <div className="bg-surface-1 border border-slate-200 rounded-xl p-8 text-center shadow-sm">
            <Bell size={32} className="text-ink-500 mx-auto mb-3" aria-hidden="true" />
            <p className="text-ink-300 font-medium">Henüz alarm kuralı yok</p>
            <p className="text-ink-400 text-sm mt-1 mb-3">
              Hazır şablonlardan başlayabilir veya sıfırdan kural ekleyebilirsin.
            </p>
            <div className="flex items-center justify-center gap-2">
              <button onClick={() => setShowTemplates(true)} className="btn-ghost text-sm">
                <Sparkles size={13} aria-hidden="true" /> Şablonları Gör
              </button>
              <button onClick={openBlankForm} className="btn-primary text-sm">
                <Plus size={13} aria-hidden="true" /> Yeni Kural
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Tetiklenme geçmişi */}
      {logs.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-ink-300 mb-3">Son Tetiklenenler</h3>
          <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            <table className="w-full text-xs">
              <thead className="bg-surface-1 border-b border-slate-200">
                <tr>{['Zaman', 'Kural', 'Cihaz', 'Metrik', 'Değer', 'Eşik'].map(h => (
                  <th key={h} scope="col" className="px-3 py-2 text-left text-ink-300 font-semibold uppercase tracking-wider">{h}</th>
                ))}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l, i) => (
                  <tr key={i} className="hover:bg-slate-50 transition-colors">
                    <td className="px-3 py-2 text-ink-400">{fmtDate(l.triggered_at)}</td>
                    <td className="px-3 py-2 text-ink-300">Kural #{l.rule_id}</td>
                    <td className="px-3 py-2 text-ink-300">{l.device_id || 'Tümü'}</td>
                    <td className="px-3 py-2 text-ink-300">{l.metric}</td>
                    <td className="px-3 py-2 font-semibold text-accent">{l.value?.toFixed(1)}</td>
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
