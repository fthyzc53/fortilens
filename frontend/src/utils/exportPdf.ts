/**
 * PDF / Yazdırma Raporu Üreticisi
 * Veriyi HTML'e dönüştürüp print penceresi açar.
 * Tarayıcının "PDF olarak kaydet" özelliği ile kaydedilir.
 */

function fmtBytes(b: number): string {
  if (!b) return '-'
  if (b >= 1e9) return (b / 1e9).toFixed(2) + ' GB'
  if (b >= 1e6) return (b / 1e6).toFixed(1) + ' MB'
  return (b / 1e3).toFixed(0) + ' KB'
}

function now(): string {
  const d = new Date()
  const p = (n: number) => n.toString().padStart(2, '0')
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`
}

const BASE_STYLES = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 11px; color: #1e293b; background: #fff; }
  .page { padding: 24px 28px; }

  /* Başlık */
  .header { display: flex; align-items: center; justify-content: space-between;
            border-bottom: 3px solid #0060A8; padding-bottom: 12px; margin-bottom: 18px; }
  .header-left h1 { font-size: 16px; font-weight: 700; color: #0060A8; }
  .header-left p { font-size: 10px; color: #64748b; margin-top: 2px; }
  .header-right { text-align: right; font-size: 10px; color: #64748b; }
  .header-right .company { font-weight: 700; font-size: 12px; color: #1e293b; }

  /* Alt bilgi */
  .footer { margin-top: 20px; border-top: 1px solid #e2e8f0;
            padding-top: 8px; font-size: 9px; color: #94a3b8;
            display: flex; justify-content: space-between; }

  /* Özet kartlar */
  .stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
  .stat-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px;
               background: #f8fafc; }
  .stat-card .label { font-size: 9px; text-transform: uppercase; letter-spacing: 0.05em;
                      color: #64748b; font-weight: 600; }
  .stat-card .value { font-size: 18px; font-weight: 700; color: #1e293b; margin-top: 3px; }
  .stat-card.accent .value { color: #0060A8; }
  .stat-card.danger .value { color: #E94B26; }

  /* Bölüm başlığı */
  .section-title { font-size: 12px; font-weight: 700; color: #1e293b;
                   margin: 16px 0 8px; border-left: 3px solid #0060A8; padding-left: 8px; }

  /* Tablolar */
  table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
  th { background: #0060A8; color: #fff; font-size: 9px; font-weight: 600;
       text-transform: uppercase; letter-spacing: 0.05em;
       padding: 6px 8px; text-align: left; }
  td { padding: 5px 8px; border-bottom: 1px solid #f1f5f9; font-size: 10px; color: #334155; }
  tr:nth-child(even) td { background: #f8fafc; }
  tr:last-child td { border-bottom: none; }
  .badge-allow { background: #dcfce7; color: #166534; padding: 1px 6px; border-radius: 999px; font-size: 9px; }
  .badge-block { background: #fee2e2; color: #991b1b; padding: 1px 6px; border-radius: 999px; font-size: 9px; }
  .mono { font-family: monospace; }
  .right { text-align: right; }
  .center { text-align: center; }

  /* Uyarı notu */
  .note { background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 6px;
          padding: 8px 12px; font-size: 10px; color: #1d4ed8; margin-bottom: 14px; }

  @page { size: A4; margin: 12mm; }
  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
`

function header(title: string, subtitle: string, deviceId?: string | null): string {
  const deviceInfo = deviceId ? `Cihaz: <strong>${deviceId}</strong> &nbsp;|&nbsp; ` : ''
  return `
    <div class="header">
      <div class="header-left">
        <h1>FortiLens — ${title}</h1>
        <p>${subtitle}</p>
      </div>
      <div class="header-right">
        <div class="company">${import.meta.env.VITE_COMPANY_NAME || 'FortiLens'}</div>
        <div>${deviceInfo}Oluşturulma: ${now()}</div>
      </div>
    </div>
  `
}

function footer(): string {
  return `
    <div class="footer">
      <span>FortiLens Analyzer · Open Source · MIT License</span>
      <span>Bu rapor otomatik oluşturulmuştur.</span>
    </div>
  `
}

function openPrint(bodyHtml: string) {
  const win = window.open('', '_blank', 'width=900,height=700')
  if (!win) { alert('Popup engellendi. Lütfen tarayıcı ayarlarından popup\'a izin verin.'); return }
  win.document.write(`
    <!DOCTYPE html>
    <html lang="tr">
    <head><meta charset="UTF-8"><title>FortiLens Raporu</title>
    <style>${BASE_STYLES}</style></head>
    <body><div class="page">${bodyHtml}</div>
    <script>window.onload = () => { window.print() }<\/script>
    </body></html>
  `)
  win.document.close()
}

// ─────────────────────────────────────────────
// KULLANICI RAPORU
// ─────────────────────────────────────────────
export function exportUsersReport(
  users: any[],
  hours: number,
  deviceId?: string | null
) {
  const totalBytes = users.reduce((s, u) => s + (u.total_byte || 0), 0)
  const totalSessions = users.reduce((s, u) => s + (u.sessions || 0), 0)

  const rows = users.map((u, i) => `
    <tr>
      <td class="center mono">${i + 1}</td>
      <td><strong>${u.user}</strong></td>
      <td class="right mono">${fmtBytes(u.sent_byte)}</td>
      <td class="right mono">${fmtBytes(u.rcvd_byte)}</td>
      <td class="right mono"><strong>${fmtBytes(u.total_byte)}</strong></td>
      <td class="right mono">${u.sessions?.toLocaleString() || '-'}</td>
    </tr>
  `).join('')

  const html = `
    ${header('Kullanıcı Bant Genişliği Raporu', `Son ${hours} saat — ${users.length} kullanıcı`, deviceId)}
    <div class="stats-grid">
      <div class="stat-card"><div class="label">Toplam Kullanıcı</div><div class="value">${users.length}</div></div>
      <div class="stat-card accent"><div class="label">Toplam Veri</div><div class="value">${fmtBytes(totalBytes)}</div></div>
      <div class="stat-card"><div class="label">Toplam Oturum</div><div class="value">${totalSessions.toLocaleString()}</div></div>
      <div class="stat-card"><div class="label">Ortalama / Kullanıcı</div><div class="value">${users.length ? fmtBytes(Math.round(totalBytes / users.length)) : '-'}</div></div>
    </div>
    <div class="section-title">Kullanıcı Detayları</div>
    <table>
      <tr><th class="center">#</th><th>Kullanıcı</th><th class="right">Gönderilen</th><th class="right">Alınan</th><th class="right">Toplam</th><th class="right">Oturum</th></tr>
      ${rows}
    </table>
    ${footer()}
  `
  openPrint(html)
}

// ─────────────────────────────────────────────
// GÜVENLİK / TEHDİT RAPORU
// ─────────────────────────────────────────────
export function exportSecurityReport(
  threats: any[],
  summary: { critical: number; high: number; medium: number; total: number },
  hours: number,
  deviceId?: string | null
) {
  const rows = threats.slice(0, 100).map(t => {
    const sev = (t.severity || '').toLowerCase()
    const cls = sev === 'critical' ? 'danger' : ''
    return `
      <tr>
        <td class="mono" style="font-size:9px">${t.timestamp?.slice(0, 16).replace('T', ' ') || '-'}</td>
        <td><span style="font-weight:600;color:${sev === 'critical' ? '#dc2626' : sev === 'high' ? '#ea580c' : '#64748b'}">${t.severity || '-'}</span></td>
        <td class="mono">${t.src_ip || '-'}</td>
        <td>${t.threat || '-'}</td>
        <td>${t.user || '-'}</td>
        <td><span class="${t.action?.includes('block') || t.action?.includes('drop') || t.action?.includes('deny') ? 'badge-block' : 'badge-allow'}">${t.action || '-'}</span></td>
      </tr>
    `
  }).join('')

  const html = `
    ${header('Güvenlik Tehdit Raporu', `Son ${hours} saat — ${summary.total} olay`, deviceId)}
    <div class="stats-grid">
      <div class="stat-card danger"><div class="label">Kritik</div><div class="value">${summary.critical}</div></div>
      <div class="stat-card"><div class="label">Yüksek</div><div class="value" style="color:#ea580c">${summary.high}</div></div>
      <div class="stat-card"><div class="label">Orta</div><div class="value" style="color:#d97706">${summary.medium}</div></div>
      <div class="stat-card accent"><div class="label">Toplam</div><div class="value">${summary.total}</div></div>
    </div>
    <div class="section-title">Tehdit Olayları ${threats.length > 100 ? '(İlk 100)' : ''}</div>
    <table>
      <tr><th>Zaman</th><th>Önem</th><th>Kaynak IP</th><th>Tehdit</th><th>Kullanıcı</th><th>Aksiyon</th></tr>
      ${rows}
    </table>
    ${footer()}
  `
  openPrint(html)
}

// ─────────────────────────────────────────────
// KULLANICI DETAY RAPORU
// ─────────────────────────────────────────────
export function exportUserDetailReport(
  username: string,
  data: any,
  hours: number,
  deviceId?: string | null
) {
  const s = data.summary || {}
  const topApps = (data.top_apps || []).slice(0, 10)
  const topDsts = (data.top_dsts || []).slice(0, 15)
  const logs = (data.recent_logs || []).slice(0, 100)
  const blockRate = s.sessions ? Math.round((s.blocked / s.sessions) * 100) : 0

  const appRows = topApps.map((a: any, i: number) => `
    <tr>
      <td class="center">${i + 1}</td>
      <td>${a.app || '-'}</td>
      <td class="right mono">${a.sessions?.toLocaleString()}</td>
      <td class="right mono">${a.blocked > 0 ? `<span style="color:#dc2626">${a.blocked}</span>` : '-'}</td>
      <td class="right mono">${fmtBytes(a.bytes)}</td>
    </tr>
  `).join('')

  const dstRows = topDsts.map((d: any, i: number) => `
    <tr>
      <td class="center">${i + 1}</td>
      <td class="mono">${d.dst_ip || '-'}</td>
      <td style="font-size:9px">${d.hostname || '-'}</td>
      <td>${d.country || '-'}</td>
      <td class="right mono">${d.sessions?.toLocaleString()}</td>
      <td class="right mono">${fmtBytes(d.bytes)}</td>
    </tr>
  `).join('')

  const logRows = logs.map((l: any) => `
    <tr>
      <td class="mono" style="font-size:9px;white-space:nowrap">${l.timestamp?.slice(0, 16).replace('T', ' ') || '-'}</td>
      <td><span class="${['deny','drop','block','blocked','reset'].includes(l.action) ? 'badge-block' : 'badge-allow'}">${l.action || '-'}</span></td>
      <td class="mono">${l.dst_ip || '-'}</td>
      <td>${l.app || '-'}</td>
      <td class="right mono">${fmtBytes(l.sent_byte)}</td>
      <td class="right mono">${fmtBytes(l.rcvd_byte)}</td>
    </tr>
  `).join('')

  const html = `
    ${header(`Kullanıcı Detay Raporu: ${username}`, `Son ${hours} saat`, deviceId)}
    <div class="stats-grid">
      <div class="stat-card accent"><div class="label">Toplam Oturum</div><div class="value">${s.sessions?.toLocaleString() || '0'}</div></div>
      <div class="stat-card danger"><div class="label">Engellenen</div><div class="value">${s.blocked?.toLocaleString() || '0'}</div></div>
      <div class="stat-card"><div class="label">Veri Transferi</div><div class="value">${fmtBytes(s.bytes)}</div></div>
      <div class="stat-card"><div class="label">Engelleme Oranı</div><div class="value">${blockRate}%</div></div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
      <div>
        <div class="section-title">En Çok Kullanılan Uygulamalar</div>
        <table>
          <tr><th class="center">#</th><th>Uygulama</th><th class="right">Oturum</th><th class="right">Engell.</th><th class="right">Veri</th></tr>
          ${appRows || '<tr><td colspan="5" class="center">Veri yok</td></tr>'}
        </table>
      </div>
      <div>
        <div class="section-title">En Çok Erişilen Hedefler</div>
        <table>
          <tr><th class="center">#</th><th>IP</th><th>Hostname</th><th>Ülke</th><th class="right">Oturum</th><th class="right">Veri</th></tr>
          ${dstRows || '<tr><td colspan="6" class="center">Veri yok</td></tr>'}
        </table>
      </div>
    </div>

    <div class="section-title">Son Loglar ${logs.length > 100 ? '(İlk 100)' : `(${logs.length} kayıt)`}</div>
    <table>
      <tr><th>Zaman</th><th>Aksiyon</th><th>Hedef IP</th><th>Uygulama</th><th class="right">Gönderilen</th><th class="right">Alınan</th></tr>
      ${logRows || '<tr><td colspan="6" class="center">Log bulunamadı</td></tr>'}
    </table>
    ${footer()}
  `
  openPrint(html)
}

// ─────────────────────────────────────────────
// DASHBOARD ÖZET RAPORU
// ─────────────────────────────────────────────
export function exportDashboardReport(
  stats: any,
  topSources: any[],
  topCountries: any[],
  hours: number,
  deviceId?: string | null
) {
  const srcRows = topSources.slice(0, 20).map((s: any, i: number) => `
    <tr>
      <td class="center">${i + 1}</td>
      <td class="mono">${s.src_ip}</td>
      <td class="right mono">${s.sessions?.toLocaleString()}</td>
      <td class="right mono">${s.blocked?.toLocaleString()}</td>
      <td class="right mono">${fmtBytes(s.bytes)}</td>
    </tr>
  `).join('')

  const cntRows = topCountries.slice(0, 15).map((c: any, i: number) => `
    <tr>
      <td class="center">${i + 1}</td>
      <td>${c.country}</td>
      <td class="right mono">${c.sessions?.toLocaleString()}</td>
      <td class="right mono">${c.blocked?.toLocaleString()}</td>
      <td class="right mono">${fmtBytes(c.bytes)}</td>
    </tr>
  `).join('')

  const html = `
    ${header('Dashboard Özet Raporu', `Son ${hours} saat`, deviceId)}
    <div class="stats-grid">
      <div class="stat-card accent"><div class="label">Toplam Oturum</div><div class="value">${stats.total_sessions?.toLocaleString() || '0'}</div></div>
      <div class="stat-card danger"><div class="label">Engellenen</div><div class="value">${stats.blocked?.toLocaleString() || '0'}</div></div>
      <div class="stat-card"><div class="label">Toplam Veri</div><div class="value">${fmtBytes(stats.total_bytes)}</div></div>
      <div class="stat-card"><div class="label">Benzersiz IP</div><div class="value">${stats.unique_ips?.toLocaleString() || '0'}</div></div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
      <div>
        <div class="section-title">En Çok Trafik Üreten IP'ler</div>
        <table>
          <tr><th class="center">#</th><th>Kaynak IP</th><th class="right">Oturum</th><th class="right">Engell.</th><th class="right">Veri</th></tr>
          ${srcRows || '<tr><td colspan="5" class="center">Veri yok</td></tr>'}
        </table>
      </div>
      <div>
        <div class="section-title">En Çok Erişilen Ülkeler</div>
        <table>
          <tr><th class="center">#</th><th>Ülke</th><th class="right">Oturum</th><th class="right">Engell.</th><th class="right">Veri</th></tr>
          ${cntRows || '<tr><td colspan="5" class="center">Veri yok</td></tr>'}
        </table>
      </div>
    </div>
    ${footer()}
  `
  openPrint(html)
}

// ─────────────────────────────────────────────────────────────────────────────
// COMPLIANCE RAPORLARI
// ─────────────────────────────────────────────────────────────────────────────

function periodLabel(hours: number): string {
  if (hours <= 24)  return 'Son 24 Saat'
  if (hours <= 168) return `Son ${hours / 24} Gün`
  return `Son ${Math.round(hours / 720)} Ay`
}

function complianceHeader(title: string, subtitle: string, hours: number, deviceId?: string | null): string {
  return `
    <div class="header">
      <div class="header-left">
        <h1>${title}</h1>
        <p>${subtitle} · ${periodLabel(hours)}${deviceId ? ' · Cihaz: ' + deviceId : ''}</p>
      </div>
      <div class="header-right">
        <div class="company">${import.meta.env.VITE_COMPANY_NAME || 'FortiLens'}</div>
        <div>FortiLens Analyzer Systems</div>
        <div>${now()}</div>
      </div>
    </div>`
}

export function exportISO27001Report(data: any, hours: number, deviceId?: string | null) {
  const s = data.summary || {}
  const fmt = (n: number) => (n || 0).toLocaleString('tr-TR')
  const badge = (sev: string) => {
    const map: Record<string, string> = {
      critical: '#dc2626', high: '#ea580c', medium: '#d97706', low: '#2563eb', info: '#64748b'
    }
    return `<span style="background:${map[sev] || '#64748b'};color:#fff;padding:1px 6px;border-radius:4px;font-size:9px;font-weight:600">${sev.toUpperCase()}</span>`
  }

  const threatRows = (data.top_threats || []).map((t: any, i: number) => `
    <tr>
      <td>${i + 1}</td>
      <td>${t.threat}</td>
      <td>${badge(t.severity)}</td>
      <td class="right">${fmt(t.hits)}</td>
      <td class="right">${fmt(t.affected)}</td>
    </tr>`).join('')

  const policyRows = (data.policy_violations || []).map((p: any, i: number) => `
    <tr>
      <td>${i + 1}</td>
      <td>${p.policy}</td>
      <td class="right">${fmt(p.violations)}</td>
      <td class="right">${fmt(p.sources)}</td>
      <td class="right">${fmt(p.destinations)}</td>
    </tr>`).join('')

  const riskyRows = (data.risky_sources || []).map((r: any, i: number) => `
    <tr>
      <td>${i + 1}</td>
      <td class="mono">${r.ip}</td>
      <td>${r.user || '-'}</td>
      <td class="right">${fmt(r.total)}</td>
      <td class="right danger">${fmt(r.blocked)}</td>
      <td class="right">${r.unique_ports}</td>
    </tr>`).join('')

  const html = `
    <div class="page">
      ${complianceHeader('ISO 27001 Güvenlik Uyum Raporu', 'Bilgi Güvenliği Yönetim Sistemi', hours, deviceId)}

      <div class="section-title">A.12.4 – Olay Kayıt ve İzleme Özeti</div>
      <div class="stats-grid">
        <div class="stat-card"><div class="label">Toplam Bağlantı</div><div class="value accent">${fmt(s.total)}</div></div>
        <div class="stat-card danger"><div class="label">Engellenen</div><div class="value">${fmt(s.blocked)}</div></div>
        <div class="stat-card"><div class="label">Engelleme Oranı</div><div class="value">${s.block_rate ?? 0}%</div></div>
        <div class="stat-card"><div class="label">Tehdit Olayı</div><div class="value">${fmt(s.threat_events)}</div></div>
      </div>
      <div class="stats-grid">
        <div class="stat-card"><div class="label">Benzersiz Cihaz</div><div class="value accent">${fmt(s.unique_devices)}</div></div>
        <div class="stat-card"><div class="label">Benzersiz Kullanıcı</div><div class="value accent">${fmt(s.unique_users)}</div></div>
        <div class="stat-card"><div class="label">Toplam Veri Transferi</div><div class="value">${fmtBytes(s.total_bytes)}</div></div>
        <div class="stat-card"><div class="label">Erişilen Ülke</div><div class="value">${fmt(s.countries_reached)}</div></div>
      </div>

      <div class="section-title">A.12.6 – Tespit Edilen Tehditler</div>
      <table>
        <tr><th>#</th><th>Tehdit Adı</th><th>Seviye</th><th class="right">Olay Sayısı</th><th class="right">Etkilenen Cihaz</th></tr>
        ${threatRows || '<tr><td colspan="5" class="center">Bu dönemde tehdit tespit edilmedi</td></tr>'}
      </table>

      <div class="section-title">A.9.4 – Politika İhlalleri (Engellenen Bağlantılar)</div>
      <table>
        <tr><th>#</th><th>Politika Adı</th><th class="right">İhlal Sayısı</th><th class="right">Kaynak</th><th class="right">Hedef</th></tr>
        ${policyRows || '<tr><td colspan="5" class="center">Politika ihlali yok</td></tr>'}
      </table>

      <div class="section-title">A.12.4 – Şüpheli İç Kaynak IP'ler (≥10 Engellenen Bağlantı)</div>
      <table>
        <tr><th>#</th><th>Kaynak IP</th><th>Kullanıcı</th><th class="right">Toplam</th><th class="right">Engellenen</th><th class="right">Port Çeşidi</th></tr>
        ${riskyRows || '<tr><td colspan="6" class="center">Şüpheli kaynak bulunamadı</td></tr>'}
      </table>

      ${footer()}
    </div>`
  openPrint(html)
}

export function exportKVKKReport(data: any, hours: number, deviceId?: string | null) {
  const s = data.summary || {}
  const fmt = (n: number) => (n || 0).toLocaleString('tr-TR')

  const userRows = (data.top_users || []).map((u: any, i: number) => `
    <tr>
      <td>${i + 1}</td>
      <td>${u.user}</td>
      <td class="right">${fmt(u.sessions)}</td>
      <td class="right">${fmtBytes(u.total_bytes)}</td>
      <td class="right">${fmt(u.unique_dst)}</td>
      <td class="right ${u.blocked > 0 ? 'danger' : ''}">${fmt(u.blocked)}</td>
    </tr>`).join('')

  const countryRows = (data.external_countries || []).map((c: any, i: number) => `
    <tr>
      <td>${i + 1}</td>
      <td>${c.country}</td>
      <td class="right">${fmt(c.sessions)}</td>
      <td class="right">${fmtBytes(c.sent_bytes)}</td>
      <td class="right">${fmt(c.sources)}</td>
    </tr>`).join('')

  const html = `
    <div class="page">
      ${complianceHeader('KVKK Veri Erişim ve Transfer Raporu', 'Kişisel Verilerin Korunması Kanunu', hours, deviceId)}

      <div class="section-title">Genel Erişim Özeti</div>
      <div class="stats-grid">
        <div class="stat-card"><div class="label">Toplam Oturum</div><div class="value accent">${fmt(s.total)}</div></div>
        <div class="stat-card"><div class="label">Benzersiz Kullanıcı</div><div class="value accent">${fmt(s.unique_users)}</div></div>
        <div class="stat-card"><div class="label">Toplam Veri</div><div class="value">${fmtBytes(s.total_bytes)}</div></div>
        <div class="stat-card"><div class="label">Yurt Dışı Ülke</div><div class="value danger">${fmt((data.external_countries || []).length)}</div></div>
      </div>

      <div class="section-title">Madde 12 – Kullanıcı Erişim Kayıtları (Veri İşleme Denetimi)</div>
      <p style="font-size:10px;color:#64748b;margin-bottom:8px">
        Aşağıdaki liste, ağ üzerinden en fazla veri transfer eden kullanıcıları göstermektedir.
        KVKK Madde 12 kapsamında veri güvenliği denetimine sunulmak üzere hazırlanmıştır.
      </p>
      <table>
        <tr><th>#</th><th>Kullanıcı</th><th class="right">Oturum</th><th class="right">Toplam Veri</th><th class="right">Erişilen Adres</th><th class="right">Engellenen</th></tr>
        ${userRows || '<tr><td colspan="6" class="center">Kullanıcı verisi bulunamadı</td></tr>'}
      </table>

      <div class="section-title">Madde 9 – Yurt Dışı Veri Transferi (Özel Nitelikli Veri)</div>
      <p style="font-size:10px;color:#64748b;margin-bottom:8px">
        KVKK Madde 9 gereği yurt dışına yapılan veri transferleri aşağıda listelenmektedir.
        Türkiye dışındaki ülkelere gönderilen veri miktarları gösterilmektedir.
      </p>
      <table>
        <tr><th>#</th><th>Hedef Ülke</th><th class="right">Oturum</th><th class="right">Gönderilen Veri</th><th class="right">Kaynak Sayısı</th></tr>
        ${countryRows || '<tr><td colspan="5" class="center">Yurt dışı veri transferi tespit edilmedi</td></tr>'}
      </table>

      <div style="margin-top:16px;padding:10px 12px;background:#fef3c7;border:1px solid #f59e0b;border-radius:6px;font-size:10px;color:#92400e">
        <strong>Önemli Not:</strong> Bu rapor ağ trafik loglarına dayanmaktadır. KVKK uyum değerlendirmesi için
        veri sorumlusu tarafından kişisel veri envanteri ile karşılaştırmalı analiz yapılması önerilir.
      </div>

      ${footer()}
    </div>`
  openPrint(html)
}

export function exportExecutiveSummary(data: any, hours: number, deviceId?: string | null) {
  const s = data.summary || {}
  const fmt = (n: number) => (n || 0).toLocaleString('tr-TR')

  const trendRows = (data.daily_trend || []).map((d: any) => {
    const rate = d.sessions > 0 ? Math.round(d.blocked / d.sessions * 100) : 0
    return `<tr>
      <td>${d.day}</td>
      <td class="right">${fmt(d.sessions)}</td>
      <td class="right danger">${fmt(d.blocked)}</td>
      <td class="right">${rate}%</td>
      <td class="right">${fmtBytes(d.bytes)}</td>
    </tr>`
  }).join('')

  const topThreat = (data.top_threats || [])[0]
  const topUser   = (data.top_users || [])[0]
  const topCountry = (data.external_countries || [])[0]

  const html = `
    <div class="page">
      ${complianceHeader('Yönetim Özeti — Ağ Güvenlik Raporu', 'Executive Security Summary', hours, deviceId)}

      <div class="section-title">Dönem Özeti</div>
      <div class="stats-grid">
        <div class="stat-card accent"><div class="label">Toplam Bağlantı</div><div class="value">${fmt(s.total)}</div></div>
        <div class="stat-card danger"><div class="label">Engellenen</div><div class="value">${fmt(s.blocked)} <span style="font-size:12px">(%${s.block_rate ?? 0})</span></div></div>
        <div class="stat-card"><div class="label">Aktif Kullanıcı</div><div class="value">${fmt(s.unique_users)}</div></div>
        <div class="stat-card"><div class="label">Tehdit Olayı</div><div class="value">${fmt(s.threat_events)}</div></div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:16px">
        <div style="padding:12px;background:#f0f9ff;border:1px solid #bae6fd;border-radius:8px">
          <div style="font-size:9px;color:#0284c7;font-weight:700;text-transform:uppercase;margin-bottom:4px">En Yüksek Tehdit</div>
          <div style="font-size:12px;font-weight:700;color:#1e293b">${topThreat?.threat || 'Yok'}</div>
          <div style="font-size:10px;color:#64748b">${topThreat ? fmt(topThreat.hits) + ' olay' : ''}</div>
        </div>
        <div style="padding:12px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px">
          <div style="font-size:9px;color:#16a34a;font-weight:700;text-transform:uppercase;margin-bottom:4px">En Aktif Kullanıcı</div>
          <div style="font-size:12px;font-weight:700;color:#1e293b">${topUser?.user || 'Yok'}</div>
          <div style="font-size:10px;color:#64748b">${topUser ? fmtBytes(topUser.total_bytes) + ' veri' : ''}</div>
        </div>
        <div style="padding:12px;background:#fefce8;border:1px solid #fde68a;border-radius:8px">
          <div style="font-size:9px;color:#ca8a04;font-weight:700;text-transform:uppercase;margin-bottom:4px">En Fazla Veri Giden Ülke</div>
          <div style="font-size:12px;font-weight:700;color:#1e293b">${topCountry?.country || 'Yok'}</div>
          <div style="font-size:10px;color:#64748b">${topCountry ? fmtBytes(topCountry.sent_bytes) + ' gönderildi' : ''}</div>
        </div>
      </div>

      <div class="section-title">Günlük Trafik Trendi</div>
      <table>
        <tr><th>Tarih</th><th class="right">Toplam Bağlantı</th><th class="right">Engellenen</th><th class="right">Engelleme Oranı</th><th class="right">Veri</th></tr>
        ${trendRows || '<tr><td colspan="5" class="center">Veri yok</td></tr>'}
      </table>

      <div class="section-title">Öneriler</div>
      <div style="font-size:10px;color:#334155;line-height:1.8">
        ${(s.block_rate ?? 0) > 20 ? '⚠️ Engelleme oranı yüksek (%' + (s.block_rate ?? 0) + '). Politika gözden geçirilmesi önerilir.<br>' : ''}
        ${s.threat_events > 100 ? '⚠️ ' + fmt(s.threat_events) + ' tehdit olayı tespit edildi. Detaylı güvenlik incelemesi yapılması önerilir.<br>' : ''}
        ${(data.external_countries || []).length > 10 ? '⚠️ ' + (data.external_countries || []).length + ' farklı yurt dışı ülkeye veri transferi mevcut. KVKK kapsamında değerlendirin.<br>' : ''}
        ${(data.risky_sources || []).length > 0 ? '⚠️ ' + (data.risky_sources || []).length + ' iç IP çok sayıda engellenen bağlantı oluşturdu. Cihaz incelemesi yapılması önerilir.<br>' : ''}
        ✓ Tüm loglar FortiLens sisteminde arşivlenmekte, 90 günlük veri tutulmaktadır.
      </div>

      ${footer()}
    </div>`
  openPrint(html)
}
