import { useState, useEffect, FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import { useAuthStore } from '../store/authStore'
import { RefreshCw, Shield, Lock, User, KeyRound } from 'lucide-react'

interface Captcha { token: string; question: string }

export default function Login() {
  const navigate = useNavigate()
  const { setTokens, setUsername } = useAuthStore()

  const [username,  setUser]    = useState('')
  const [password,  setPass]    = useState('')
  const [captcha,   setCaptcha] = useState<Captcha | null>(null)
  const [answer,    setAnswer]  = useState('')
  const [error,     setError]   = useState('')
  const [locked,    setLocked]  = useState(false)
  const [loading,   setLoading] = useState(false)

  const fetchCaptcha = async () => {
    setAnswer('')
    try {
      const res = await axios.get('/api/auth/captcha')
      setCaptcha(res.data)
    } catch {
      setCaptcha(null)
    }
  }

  useEffect(() => { fetchCaptcha() }, [])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!captcha) return
    setError('')
    setLocked(false)
    setLoading(true)
    try {
      const res = await axios.post('/api/auth/login', {
        username,
        password,
        captcha_token:  captcha.token,
        captcha_answer: answer,
      })
      setTokens(res.data.access_token, res.data.refresh_token, res.data.role)
      setUsername(username)
      navigate('/')
    } catch (err: any) {
      const status = err.response?.status
      const detail = err.response?.data?.detail || 'Giriş başarısız'
      if (status === 429) {
        setLocked(true)
        setError(detail)
      } else if (status === 400) {
        setError('Güvenlik kodu hatalı, yeni kod yüklendi')
        fetchCaptcha()
      } else {
        setError(detail)
        fetchCaptcha()
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50 relative overflow-hidden">
      {/* Subtle grid bg */}
      <div className="absolute inset-0 bg-grid-dots [background-size:24px_24px] opacity-60" />

      <div className="relative w-full max-w-md">
        {/* Logo panel */}
        <div className="flex items-center justify-center mb-6">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-[#DC2626] flex items-center justify-center shadow-sm">
              <Shield className="text-white" size={22} />
            </div>
            <div className="text-left">
              <div className="text-ink-100 font-bold text-xl tracking-tight">FortiLens</div>
              <div className="text-ink-400 text-[10px] uppercase tracking-[0.2em]">Multi-Device Analyzer</div>
            </div>
          </div>
        </div>

        {/* Card */}
        <div className="card p-7 shadow-md">
          <div className="mb-6">
            <h1 className="text-ink-100 text-xl font-semibold tracking-tight">Giriş Yap</h1>
            <p className="text-ink-400 text-xs mt-1">Oturum açmak için kimlik bilgilerinizi girin</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="login-username" className="kpi-label text-[10px] mb-1.5 flex items-center gap-1.5">
                <User size={11} aria-hidden="true" /> Kullanıcı Adı
              </label>
              <input
                id="login-username"
                name="username"
                type="text" autoComplete="username"
                value={username} onChange={e => setUser(e.target.value)}
                disabled={locked}
                className="input-dark"
                placeholder="admin"
                aria-invalid={!!error && !locked}
                aria-describedby={error ? 'login-error' : undefined}
                required
              />
            </div>

            <div>
              <label htmlFor="login-password" className="kpi-label text-[10px] mb-1.5 flex items-center gap-1.5">
                <Lock size={11} aria-hidden="true" /> Şifre
              </label>
              <input
                id="login-password"
                name="password"
                type="password" autoComplete="current-password"
                value={password} onChange={e => setPass(e.target.value)}
                disabled={locked}
                className="input-dark"
                placeholder="••••••••"
                aria-invalid={!!error && !locked}
                aria-describedby={error ? 'login-error' : undefined}
                required
              />
            </div>

            <div>
              <label htmlFor="login-captcha" className="kpi-label text-[10px] mb-1.5 flex items-center gap-1.5">
                <KeyRound size={11} aria-hidden="true" /> Güvenlik Kodu
              </label>
              <div className="flex items-center gap-2 mb-2">
                <div
                  id="login-captcha-question"
                  aria-label={captcha ? `Güvenlik sorusu: ${captcha.question}` : 'Güvenlik sorusu yükleniyor'}
                  className="flex-1 bg-slate-100 border border-slate-200 rounded-lg px-4 py-2.5 text-center font-mono text-lg font-bold text-ink-100 tracking-widest select-none">
                  {captcha ? captcha.question : '— — —'}
                </div>
                <button type="button" onClick={fetchCaptcha}
                  aria-label="Yeni güvenlik kodu yükle"
                  className="p-2.5 rounded-lg border border-slate-200 text-ink-400 hover:text-accent hover:border-red-400 hover:bg-red-50 transition-all">
                  <RefreshCw size={15} aria-hidden="true" />
                </button>
              </div>
              <input
                id="login-captcha"
                name="captcha"
                type="number" inputMode="numeric"
                value={answer} onChange={e => setAnswer(e.target.value)}
                disabled={locked}
                placeholder="Sonucu yazın"
                className="input-dark"
                aria-describedby="login-captcha-question"
                aria-invalid={!!error && !locked}
                required
              />
            </div>

            {error && (
              <div id="login-error" role="alert" aria-live="assertive"
                className={`text-sm rounded-lg px-3 py-2.5 border flex items-start gap-2 ${
                locked
                  ? 'text-amber-700 bg-amber-50 border-amber-200'
                  : 'text-[#DC2626] bg-red-50 border-red-300'
              }`}>
                <span className="font-mono text-[10px] mt-0.5" aria-hidden="true">⚠</span>
                <span>{error}</span>
              </div>
            )}

            <button type="submit" disabled={loading || locked || !captcha}
              className="btn-primary w-full justify-center py-2.5 mt-2">
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Giriş yapılıyor…
                </>
              ) : locked ? 'Hesap Kilitlendi' : 'Giriş Yap'}
            </button>
          </form>
        </div>

        {/* Footer */}
        <div className="mt-6 flex flex-col items-center gap-1">
          <p className="text-ink-500 text-[11px] font-mono">FortiLens v1.7.9</p>
          <p className="text-ink-500 text-[11px]">Smart Güneş Teknolojileri © 2026</p>
        </div>
      </div>
    </div>
  )
}
