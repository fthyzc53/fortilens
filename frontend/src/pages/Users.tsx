import { useEffect, useState } from 'react'
import api from '../api/client'
import { Plus, Trash2, UserCheck, UserX, Users as UsersIcon, KeyRound } from 'lucide-react'

interface User {
  id: number
  username: string
  role: string
  is_active: boolean
  created_at: string
}

export default function Users() {
  const [users, setUsers] = useState<User[]>([])
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ username: '', password: '', role: 'viewer' })
  const [error, setError]       = useState('')
  const [loading, setLoading]   = useState(false)
  const [resetId, setResetId]   = useState<number | null>(null)
  const [newPass, setNewPass]   = useState('')
  const [resetErr, setResetErr] = useState('')

  const doReset = async (id: number) => {
    if (!newPass || newPass.length < 4) { setResetErr('En az 4 karakter'); return }
    try {
      await api.put(`/auth/users/${id}`, { password: newPass })
      setResetId(null); setNewPass(''); setResetErr('')
    } catch (e: any) {
      setResetErr(e.response?.data?.detail || 'Hata')
    }
  }

  const load = () => api.get('/auth/users').then(r => setUsers(r.data)).catch(() => {})
  useEffect(() => { load() }, [])

  const create = async () => {
    if (!form.username || !form.password) { setError('Kullanıcı adı ve şifre zorunlu'); return }
    setError('')
    setLoading(true)
    try {
      await api.post('/auth/users', form)
      setForm({ username: '', password: '', role: 'viewer' })
      setShowForm(false)
      load()
    } catch (e: any) {
      setError(e.response?.data?.detail || 'Kullanıcı oluşturulamadı')
    } finally {
      setLoading(false)
    }
  }

  const toggle = async (id: number, active: boolean) => {
    await api.put(`/auth/users/${id}`, { is_active: !active })
    load()
  }

  const remove = async (id: number) => {
    if (!confirm('Kullanıcıyı silmek istediğinize emin misiniz?')) return
    await api.delete(`/auth/users/${id}`)
    load()
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-ink-100">Kullanıcı Yönetimi</h2>
        <button onClick={() => setShowForm(s => !s)}
          className="flex items-center gap-2 text-white text-sm px-4 py-2 rounded-lg transition-colors"
          style={{ backgroundColor: '#EF4444' }}>
          <Plus size={16} /> Yeni Kullanıcı
        </button>
      </div>

      {showForm && (
        <div className="bg-surface-1 border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
          <h3 className="font-semibold text-ink-200">Yeni Kullanıcı Ekle</h3>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-ink-300 font-medium">Kullanıcı Adı <span className="text-accent">*</span></label>
              <input
                value={form.username}
                onChange={e => setForm(f => ({ ...f, username: e.target.value }))}
                className="mt-1 w-full bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>
            <div>
              <label className="text-xs text-ink-300 font-medium">Şifre <span className="text-accent">*</span></label>
              <input
                type="password"
                value={form.password}
                onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                className="mt-1 w-full bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>
            <div>
              <label className="text-xs text-ink-300 font-medium">Rol</label>
              <select
                value={form.role}
                onChange={e => setForm(f => ({ ...f, role: e.target.value }))}
                className="mt-1 w-full bg-surface-1 border border-slate-200 text-sm text-ink-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent">
                <option value="viewer">Görüntüleyici</option>
                <option value="admin">Admin</option>
              </select>
            </div>
          </div>
          {error && <p className="text-accent text-sm bg-orange-50 border border-orange-200 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex gap-2">
            <button onClick={create} disabled={loading}
              className="text-white text-sm px-4 py-2 rounded-lg disabled:opacity-50 transition-colors"
              style={{ backgroundColor: '#EF4444' }}>
              {loading ? 'Kaydediliyor...' : 'Kaydet'}
            </button>
            <button onClick={() => { setShowForm(false); setError('') }}
              className="bg-slate-100 hover:bg-slate-200 text-ink-200 text-sm px-4 py-2 rounded-lg transition-colors">
              İptal
            </button>
          </div>
        </div>
      )}

      <div className="bg-surface-1 border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-surface-1 border-b border-slate-200">
            <tr>
              {['Kullanıcı Adı', 'Rol', 'Durum', 'Oluşturulma', 'İşlemler'].map(h => (
                <th key={h} className="px-4 py-3 text-left text-xs text-ink-300 font-semibold uppercase tracking-wider">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map(u => (
              <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                <td className="px-4 py-3 font-semibold text-ink-100">{u.username}</td>
                <td className="px-4 py-3">
                  <span className={`text-xs px-2.5 py-1 rounded-full font-semibold ${
                    u.role === 'admin'
                      ? 'bg-orange-100 text-orange-700'
                      : 'bg-slate-100 text-ink-300'
                  }`}>
                    {u.role === 'admin' ? 'Admin' : 'Görüntüleyici'}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className={`text-xs px-2.5 py-1 rounded-full font-semibold ${
                    u.is_active
                      ? 'bg-emerald-500/10 text-emerald-600'
                      : 'bg-slate-100 text-ink-300'
                  }`}>
                    {u.is_active ? 'Aktif' : 'Pasif'}
                  </span>
                </td>
                <td className="px-4 py-3 text-ink-400 text-xs">
                  {new Date(u.created_at).toLocaleString('tr-TR')}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => toggle(u.id, u.is_active)}
                      title={u.is_active ? 'Devre Dışı Bırak' : 'Aktif Et'}
                      className="text-ink-400 hover:text-accent transition-colors">
                      {u.is_active ? <UserX size={16} /> : <UserCheck size={16} />}
                    </button>
                    <button
                      onClick={() => { setResetId(resetId === u.id ? null : u.id); setNewPass(''); setResetErr('') }}
                      title="Şifre Sıfırla"
                      className={`transition-colors ${resetId === u.id ? 'text-amber-500' : 'text-ink-400 hover:text-amber-500'}`}>
                      <KeyRound size={16} />
                    </button>
                    <button
                      onClick={() => remove(u.id)}
                      title="Sil"
                      className="text-ink-400 hover:text-accent transition-colors">
                      <Trash2 size={16} />
                    </button>
                  </div>
                  {resetId === u.id && (
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        type="password"
                        value={newPass}
                        onChange={e => { setNewPass(e.target.value); setResetErr('') }}
                        placeholder="Yeni şifre"
                        className="bg-surface-1 border border-slate-200 text-xs text-ink-100 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-amber-400 w-36"
                        autoFocus
                      />
                      <button
                        onClick={() => doReset(u.id)}
                        className="text-xs bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1.5 rounded-lg transition-colors">
                        Kaydet
                      </button>
                      <button
                        onClick={() => { setResetId(null); setNewPass(''); setResetErr('') }}
                        className="text-xs text-ink-400 hover:text-ink-300 transition-colors">
                        İptal
                      </button>
                      {resetErr && <span className="text-xs text-accent">{resetErr}</span>}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {users.length === 0 && (
          <div className="py-8 text-center">
            <UsersIcon size={32} className="text-ink-500 mx-auto mb-2" />
            <p className="text-ink-400 text-sm">Kullanıcı bulunamadı</p>
          </div>
        )}
      </div>
    </div>
  )
}
