// LiveDashboard için tarayıcı bildirimi + ses uyarısı yardımcıları.
// Kullanıcı tercihi localStorage'da saklanır; izinler tarayıcının kendisinde.

const LS_NOTIFY = 'fortilens.live.notify'
const LS_SOUND  = 'fortilens.live.sound'

export function getNotifyPref(): boolean {
  return localStorage.getItem(LS_NOTIFY) === '1'
}
export function setNotifyPref(v: boolean) {
  localStorage.setItem(LS_NOTIFY, v ? '1' : '0')
}

export function getSoundPref(): boolean {
  return localStorage.getItem(LS_SOUND) === '1'
}
export function setSoundPref(v: boolean) {
  localStorage.setItem(LS_SOUND, v ? '1' : '0')
}

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window
}

export function currentPermission(): NotificationPermission {
  if (!notificationsSupported()) return 'denied'
  return Notification.permission
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!notificationsSupported()) return 'denied'
  if (Notification.permission === 'granted' || Notification.permission === 'denied') {
    return Notification.permission
  }
  try {
    return await Notification.requestPermission()
  } catch {
    return 'denied'
  }
}

/** Critical/high anomali için kısa, dikkat çekici browser notification. */
export function showAnomalyNotification(opts: {
  title: string
  body: string
  tag?: string
  onClick?: () => void
}) {
  if (!notificationsSupported() || Notification.permission !== 'granted') return
  try {
    const n = new Notification(opts.title, {
      body: opts.body,
      tag: opts.tag,         // aynı tag ile yenisi öncekini ezer (spam koruması)
      icon: '/favicon.svg',  // mevcut ikonu kullan
      requireInteraction: false,
      silent: true,          // sesi biz oynatıyoruz, çift olmasın
    })
    if (opts.onClick) {
      n.onclick = () => {
        try { window.focus() } catch {}
        opts.onClick!()
        n.close()
      }
    }
    // 8 saniye sonra otomatik kapat
    setTimeout(() => { try { n.close() } catch {} }, 8000)
  } catch {
    // bazı tarayıcılarda new Notification policy gereği fırlatabilir
  }
}

// ── Ses (Web Audio API) ──────────────────────────────────────────────────────
let _audioCtx: AudioContext | null = null

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (_audioCtx) return _audioCtx
  const AC: any = (window as any).AudioContext || (window as any).webkitAudioContext
  if (!AC) return null
  try {
    _audioCtx = new AC()
    return _audioCtx
  } catch {
    return null
  }
}

/** Kısa "bip" — critical anomali için. ~200ms, 880Hz square wave, düşük gain. */
export function playAnomalyBeep(severity: 'critical' | 'high' = 'critical') {
  const ctx = getCtx()
  if (!ctx) return
  try {
    // Tarayıcı autoplay policy: ilk kez kullanıcı etkileşimi sonrası ctx 'suspended'
    // olabilir; explicit resume çağrısı garanti.
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})

    const now = ctx.currentTime
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'square'
    o.frequency.setValueAtTime(severity === 'critical' ? 880 : 660, now)
    g.gain.setValueAtTime(0.0001, now)
    g.gain.exponentialRampToValueAtTime(0.18, now + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.20)
    o.connect(g).connect(ctx.destination)
    o.start(now)
    o.stop(now + 0.22)

    // Critical için 2 bip
    if (severity === 'critical') {
      const o2 = ctx.createOscillator()
      const g2 = ctx.createGain()
      o2.type = 'square'
      o2.frequency.setValueAtTime(1040, now + 0.28)
      g2.gain.setValueAtTime(0.0001, now + 0.28)
      g2.gain.exponentialRampToValueAtTime(0.18, now + 0.30)
      g2.gain.exponentialRampToValueAtTime(0.0001, now + 0.48)
      o2.connect(g2).connect(ctx.destination)
      o2.start(now + 0.28)
      o2.stop(now + 0.50)
    }
  } catch {
    // ses çıkartılamadı, sessizce devam
  }
}
