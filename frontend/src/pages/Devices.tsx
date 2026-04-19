import { useEffect, useState } from 'react'
import api from '../api/client'
import { Wifi, WifiOff, Plus, X, Trash2 } from 'lucide-react'

interface DeviceForm { device_id: string; display_name: string; ip_address: string }

export default function Devices() {
  const [devices, setDevices] = useState<any[]>([])
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<DeviceForm>({ device_id: '', display_name: '', ip_address: '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const load = () => api.get('/devices').then(r => setDevices(r.data))
  useEffect(() => { load() }, [])

  const toggle = async (id: number, enabled: boolean) => {
    await api.put(`/devices/${id}`, { enabled: !enabled })
    load()
  }

  const remove = async (id: number, name: string) => {
    if (!confirm(`"${name}" cihazını silmek istediğinize emin misiniz?\nBu işlem geri alınamaz.`)) return
    await api.delete(`/devices/${id}`)
    load()
  }

  const create = async () => {
    if (!form.device_id || !form.display_name) { setError('Cihaz ID ve görünen ad zorunlu'); return }
    setError('')
    setSaving(true)
    try {
      await api.post('/devices', form)
      setForm({ device_id: '', display_name: '', ip_address: '' })
      setShowForm(false)
      load()
    } catch (e: any) {
      setError(e.response?.data?.detail || 'Cihaz eklenemedi')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-ink-100">Cihaz Yönetimi</h2>
        <button onClick={() => setShowForm(s => !s)}
          className="flex items-center gap-2 text-white text-sm px-4 py-2 rounded-lg transition-colors"
          style={{ backgroundColor: '#EF4444' }}>
          {showForm ? <X size={16} /> : <Plus size={16} />}
          {showForm ? 'Kapat' : 'Cihaz Ekle'}
        </button>
      </div>

      {showForm && (
        <div className="bg-surface-1 border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
          <h3 className="font-semibold text-ink-200">Yeni Cihaz Ekle</h3>
          <p className="text-xs text-ink-400">
            Cihazlar FortiGate'den ilk syslog gelince otomatik eklenir. Manuel olarak da ekleyebilirsiniz.
          </p>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-ink-300 font-medium">Cihaz ID <span className="text-accent">*</span></label>
              <input
                value={form.device_id}
                onChange={e => setForm(f => ({ ...f, device_id: e.target.value.toLowerCase() }))}
                placeholder="ör: tr-smrt-gbz-fw-2"
                className="mt-1 w-full bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent"
              />
              <p className="mt-1 text-xs text-ink-400">FortiGate'deki <span className="font-mono">devname</span> alanını küçük harfle girin (ör: set hostname üzerindeki değer)</p>
            </div>
            <div>
              <label className="text-xs text-ink-300 font-medium">Görünen Ad <span className="text-accent">*</span></label>
              <input
                value={form.display_name}
                onChange={e => setForm(f => ({ ...f, display_name: e.target.value }))}
                placeholder="ör: Ofis FortiGate"
                className="mt-1 w-full bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>
            <div>
              <label className="text-xs text-ink-300 font-medium">IP Adresi</label>
              <input
                value={form.ip_address}
                onChange={e => setForm(f => ({ ...f, ip_address: e.target.value }))}
                placeholder="ör: 192.168.1.1"
                className="mt-1 w-full bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>
          </div>
          {error && <p className="text-accent text-sm bg-orange-50 border border-orange-200 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex gap-2">
            <button onClick={create} disabled={saving}
              className="text-white text-sm px-4 py-2 rounded-lg disabled:opacity-50 transition-colors"
              style={{ backgroundColor: '#EF4444' }}>
              {saving ? 'Kaydediliyor...' : 'Kaydet'}
            </button>
            <button onClick={() => { setShowForm(false); setError('') }}
              className="bg-slate-100 hover:bg-slate-200 text-ink-200 text-sm px-4 py-2 rounded-lg transition-colors">
              İptal
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-3">
        {devices.map(d => (
          <div key={d.id} className="bg-surface-1 border border-slate-200 rounded-xl p-4 flex items-center gap-4 shadow-sm">
            <div className={`p-2.5 rounded-lg ${d.online ? 'bg-green-50' : 'bg-slate-100'}`}>
              {d.online
                ? <Wifi size={20} className="text-green-600" />
                : <WifiOff size={20} className="text-ink-400" />}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-semibold text-ink-100">{d.display_name}</p>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                  d.online ? 'bg-emerald-500/10 text-emerald-600' : 'bg-slate-100 text-ink-300'
                }`}>
                  {d.online ? 'Aktif' : 'Standby'}
                </span>
                {d.ha_role === 'primary' && (
                  <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-blue-500/10 text-blue-600">HA Primary</span>
                )}
                {d.ha_role === 'secondary' && (
                  <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-orange-100 text-orange-600">HA Secondary</span>
                )}
                {!d.enabled && (
                  <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-blue-50 text-accent">Devre Dışı</span>
                )}
              </div>
              <p className="text-xs text-ink-400 mt-0.5">
                ID: <span className="font-mono text-ink-300">{d.device_id}</span>
                {d.ip_address && <> · IP: <span className="font-mono text-ink-300">{d.ip_address}</span></>}
                {d.location && <> · Lokasyon: <span className="text-ink-300">{d.location}</span></>}
                {' · '}Son görülme: {d.last_seen ? new Date(d.last_seen).toLocaleString('tr-TR') : 'Henüz log alınmadı'}
                {d.log_count_10m !== undefined && <> · 10 dk log: <span className="font-mono text-ink-300">{d.log_count_10m.toLocaleString()}</span></>}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => toggle(d.id, d.enabled)}
                className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                  d.enabled
                    ? 'border-orange-200 text-accent bg-orange-50 hover:bg-orange-100'
                    : 'border-green-200 text-green-600 bg-green-50 hover:bg-green-100'
                }`}>
                {d.enabled ? 'Devre Dışı Bırak' : 'Aktif Et'}
              </button>
              <button
                onClick={() => remove(d.id, d.display_name)}
                title="Cihazı sil"
                className="p-1.5 rounded-lg text-ink-500 hover:text-accent hover:bg-orange-50 border border-transparent hover:border-orange-200 transition-colors">
                <Trash2 size={15} />
              </button>
            </div>
          </div>
        ))}
        {devices.length === 0 && (
          <div className="bg-surface-1 border border-slate-200 rounded-xl p-8 text-center shadow-sm">
            <WifiOff size={32} className="text-ink-500 mx-auto mb-3" />
            <p className="text-ink-300 font-medium">Henüz cihaz yok</p>
            <p className="text-ink-400 text-sm mt-1">
              FortiGate'inizi FortiLens sunucunuzun <span className="font-mono font-medium">:514/UDP</span> portuna syslog gönderecek şekilde yapılandırın veya yukarıdan manuel ekleyin.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
