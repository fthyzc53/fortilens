import { useEffect, useRef, useState } from 'react'
import { Bookmark, BookmarkPlus, ChevronDown, Trash2, X } from 'lucide-react'
import api from '../api/client'

export interface SavedQuery {
  id: number
  name: string
  params: Record<string, string>
  created_at: string
  updated_at: string
}

interface Props {
  /** Şu anki filter+searchQ+dateP değerleri — backend'e bu gönderilir */
  currentParams: Record<string, string | number | undefined | null>
  /** Kayıtlı görünüm seçilince filter state'i geri yükleyecek callback */
  onApply: (params: Record<string, string>) => void
  /** Aktif uygulanmış görünümün adı (varsa) — başlıkta göster */
  activeName?: string | null
}

export default function SavedQueryMenu({ currentParams, onApply, activeName }: Props) {
  const [queries, setQueries] = useState<SavedQuery[]>([])
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showSaveDialog, setShowSaveDialog] = useState(false)
  const [newName, setNewName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const load = () => {
    api.get('/saved-queries').then(r => setQueries(r.data)).catch(() => {})
  }

  useEffect(() => { load() }, [])

  // Dışa tıklamada kapat
  useEffect(() => {
    if (!open && !showSaveDialog) return
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false)
        setShowSaveDialog(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open, showSaveDialog])

  const onSave = async () => {
    const name = newName.trim()
    if (!name) {
      setError('Görünüm adı boş olamaz')
      return
    }
    setSaving(true)
    setError(null)
    try {
      // null/undefined/boş değerleri at — backend de yapacak ama UI'ı temiz tut
      const cleanParams: Record<string, string> = {}
      for (const [k, v] of Object.entries(currentParams)) {
        if (v !== undefined && v !== null && String(v).length > 0) {
          cleanParams[k] = String(v)
        }
      }
      await api.post('/saved-queries', { name, params: cleanParams })
      setNewName('')
      setShowSaveDialog(false)
      setOpen(true)
      load()
    } catch (e: any) {
      const detail = e?.response?.data?.detail
      setError(detail || 'Kaydedilemedi')
    } finally {
      setSaving(false)
    }
  }

  const onDelete = async (q: SavedQuery, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!confirm(`"${q.name}" görünümünü silmek istediğinize emin misiniz?`)) return
    try {
      await api.delete(`/saved-queries/${q.id}`)
      load()
    } catch {}
  }

  const onSelect = (q: SavedQuery) => {
    onApply(q.params)
    setOpen(false)
  }

  // Şu an kayıtlı görünüm sayısı varsa öne çıkar
  const count = queries.length

  return (
    <div ref={menuRef} className="relative flex items-center gap-1">
      {/* Kaydet */}
      <button
        type="button"
        onClick={() => { setShowSaveDialog(s => !s); setOpen(false); setError(null) }}
        title="Şu anki filtreleri görünüm olarak kaydet"
        aria-label="Görünüm kaydet"
        className="btn-ghost flex items-center gap-1.5">
        <BookmarkPlus size={13} aria-hidden="true" />
        <span className="hidden sm:inline">Kaydet</span>
      </button>

      {/* Liste aç/kapa */}
      <button
        type="button"
        onClick={() => { setOpen(o => !o); setShowSaveDialog(false) }}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Kayıtlı görünümler"
        className="btn-ghost flex items-center gap-1.5">
        <Bookmark size={13} aria-hidden="true" />
        <span className="hidden sm:inline">Görünümler</span>
        {count > 0 && (
          <span className="text-[10px] bg-red-100 text-red-700 px-1.5 py-0.5 rounded-full font-semibold">
            {count}
          </span>
        )}
        <ChevronDown size={11} aria-hidden="true" className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {/* Dropdown — kayıtlı liste */}
      {open && (
        <div role="menu"
          className="absolute right-0 top-full mt-1 z-50 w-72 max-h-80 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-lg">
          <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between">
            <span className="text-xs font-semibold text-ink-200">Kayıtlı Görünümler</span>
            <span className="text-[10px] text-ink-400">{count} adet</span>
          </div>
          {queries.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-ink-400">
              Henüz kayıtlı görünüm yok.<br />
              Filtreleri ayarladıktan sonra <strong>Kaydet</strong>'e tıkla.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {queries.map(q => {
                const paramCount = Object.keys(q.params || {}).length
                const isActive = activeName === q.name
                return (
                  <li key={q.id}>
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => onSelect(q)}
                      className={`w-full text-left px-3 py-2 hover:bg-slate-50 transition-colors flex items-center justify-between gap-2 group ${
                        isActive ? 'bg-red-50/60 border-l-2 border-red-400' : ''
                      }`}>
                      <div className="min-w-0 flex-1">
                        <div className={`text-xs font-medium truncate ${isActive ? 'text-red-700' : 'text-ink-100'}`}>
                          {q.name}
                        </div>
                        <div className="text-[10px] text-ink-400 mt-0.5">
                          {paramCount} filtre · {new Date(q.updated_at).toLocaleDateString('tr-TR')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => onDelete(q, e)}
                        aria-label={`${q.name} görünümünü sil`}
                        className="p-1 rounded text-ink-400 hover:text-red-600 hover:bg-red-50 transition-colors opacity-0 group-hover:opacity-100">
                        <Trash2 size={12} />
                      </button>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}

      {/* Kaydet dialog'u — small popover */}
      {showSaveDialog && (
        <div
          className="absolute right-0 top-full mt-1 z-50 w-80 bg-white border border-slate-200 rounded-lg shadow-lg p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-ink-200">Görünümü Kaydet</span>
            <button type="button" onClick={() => setShowSaveDialog(false)}
              aria-label="Kapat"
              className="text-ink-400 hover:text-ink-200">
              <X size={13} aria-hidden="true" />
            </button>
          </div>
          <label htmlFor="sq-name" className="text-[10px] uppercase tracking-wider text-ink-400 font-bold">
            Görünüm Adı
          </label>
          <input
            id="sq-name"
            type="text"
            value={newName}
            onChange={(e) => { setNewName(e.target.value); setError(null) }}
            onKeyDown={(e) => { if (e.key === 'Enter') onSave() }}
            placeholder="Örn. Kritik tehditler — son 24h"
            autoFocus
            maxLength={128}
            className="w-full mt-1 px-2 py-1.5 text-sm border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-accent"
          />
          {error && (
            <div role="alert" className="mt-2 text-[11px] text-red-600 bg-red-50 border border-red-200 rounded px-2 py-1">
              {error}
            </div>
          )}
          <div className="mt-2 text-[10px] text-ink-400">
            {Object.keys(currentParams).filter(k => {
              const v = currentParams[k]
              return v !== undefined && v !== null && String(v).length > 0
            }).length} aktif filtre kaydedilecek
          </div>
          <div className="flex justify-end gap-2 mt-3">
            <button type="button" onClick={() => setShowSaveDialog(false)}
              className="btn-ghost text-xs">
              İptal
            </button>
            <button type="button" onClick={onSave} disabled={saving || !newName.trim()}
              className="btn-primary text-xs disabled:opacity-50">
              {saving ? 'Kaydediliyor…' : 'Kaydet'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
