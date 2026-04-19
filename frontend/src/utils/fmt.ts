/** Byte → okunabilir boyut */
export function fmtBytes(bytes: number): string {
  if (!bytes) return '-'
  if (bytes > 1e9) return (bytes / 1e9).toFixed(1) + ' GB'
  if (bytes > 1e6) return (bytes / 1e6).toFixed(1) + ' MB'
  if (bytes > 1e3) return (bytes / 1e3).toFixed(0) + ' KB'
  return bytes + ' B'
}

/** Timestamp parse — FortiGate yerel saati (UTC+3) kaydeder, dönüşüm gerekmez */
function _parse(ts: string): Date {
  // "2026-04-08 14:30:00" → local time olarak parse et
  return new Date(ts.replace(' ', 'T'))
}

/** Timestamp → GG.AA.YYYY SS:DD formatı */
export function fmtDate(ts: string | null | undefined): string {
  if (!ts) return '-'
  const d = _parse(ts)
  if (isNaN(d.getTime())) return ts.slice(0, 16)
  const p = (n: number) => n.toString().padStart(2, '0')
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** Sadece tarih → GG.AA.YYYY */
export function fmtDateOnly(ts: string | null | undefined): string {
  if (!ts) return '-'
  const d = _parse(ts)
  if (isNaN(d.getTime())) return ts.slice(0, 10)
  const p = (n: number) => n.toString().padStart(2, '0')
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`
}

/** Sadece saat → SS:DD — grafik ekseni için */
export function fmtHour(ts: string | null | undefined): string {
  if (!ts) return ''
  const d = _parse(ts)
  if (isNaN(d.getTime())) return ts.slice(11, 16)
  const p = (n: number) => n.toString().padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}`
}

/** Sayı → bin ayracı ile */
export function fmtNum(n: number | undefined | null): string {
  if (n == null) return '-'
  return n.toLocaleString('tr-TR')
}
