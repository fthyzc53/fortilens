import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import {
  LayoutDashboard, Users, Shield, FileText, Monitor, Bell, LogOut,
  UserCog, Network, Activity, BarChart3, AppWindow, Globe, Map, Crosshair,
  ClipboardCheck, Radio, ChevronDown, Search, Circle
} from 'lucide-react'
import { useAuthStore } from '../store/authStore'
import DeviceSelector from './DeviceSelector'
import clsx from 'clsx'

const navGroups = [
  {
    label: null,
    items: [
      { path: '/', label: 'Dashboard', icon: LayoutDashboard },
    ]
  },
  {
    label: 'Trafik',
    items: [
      { path: '/traffic',     label: 'Trafik Analizi',    icon: Activity },
      { path: '/domains',     label: 'Top Domains',       icon: Globe },
      { path: '/app-control', label: 'Uygulama Kontrol',  icon: AppWindow },
      { path: '/web-filter',  label: 'Web Filtre',        icon: Globe },
      { path: '/geo',         label: 'Coğrafi Harita',    icon: Map },
    ]
  },
  {
    label: 'Güvenlik',
    items: [
      { path: '/live',       label: 'Canlı İzleme',       icon: Radio },
      { path: '/security',   label: 'Tehditler',          icon: Shield },
      { path: '/ioc',        label: 'Tehdit İstihbaratı', icon: Crosshair },
      { path: '/vpn',        label: 'VPN İzleme',         icon: Network },
      { path: '/policy',     label: 'Politika Analizi',   icon: BarChart3 },
    ]
  },
  {
    label: 'Raporlar',
    items: [
      { path: '/reports',    label: 'Kullanıcı',          icon: Users },
      { path: '/compliance', label: 'Compliance',         icon: ClipboardCheck },
      { path: '/logs',       label: 'Log Explorer',       icon: FileText },
    ]
  },
]

const adminItems = [
  { path: '/devices', label: 'Cihazlar',     icon: Monitor },
  { path: '/alerts',  label: 'Alarmlar',     icon: Bell },
  { path: '/users',   label: 'Kullanıcılar', icon: UserCog },
]

export default function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { role, username, logout } = useAuthStore()

  const getInitialOpen = () => {
    const groupLabels: Record<string, boolean> = { Trafik: true, 'Güvenlik': true, Raporlar: true, 'Yönetim': true }
    return groupLabels
  }
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(getInitialOpen)

  const toggleGroup = (label: string) =>
    setOpenGroups(prev => ({ ...prev, [label]: !prev[label] }))

  const handleLogout = () => { logout(); navigate('/login') }
  const handleLogoClick = () => navigate('/')

  const currentTitle = (() => {
    const all = [
      ...navGroups.flatMap(g => g.items),
      ...adminItems,
    ]
    return all.find(i => i.path === location.pathname)?.label ?? 'FortiLens'
  })()

  return (
    <div className="flex h-screen bg-slate-50 text-slate-900">
      {/* Skip-to-content link — klavye/screen reader kullanıcıları için */}
      <a href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-white focus:text-ink-100 focus:px-3 focus:py-2 focus:rounded-lg focus:shadow-lg focus:border focus:border-accent focus:outline-none">
        İçeriğe atla
      </a>

      {/* Sidebar — Derin kor kırmızı (v1.4) */}
      <aside aria-label="Ana navigasyon" className="w-60 flex flex-col flex-shrink-0 bg-[#7F1D1D] border-r border-red-950">
        {/* Logo */}
        <button type="button"
          onClick={handleLogoClick}
          aria-label="Dashboard ana sayfasına git"
          className="w-full text-left px-5 py-4 border-b border-red-950/60 hover:bg-[#991B1B] transition-colors focus:outline-none focus:ring-2 focus:ring-white/40 focus:ring-inset">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center">
              <Shield className="text-white" size={18} aria-hidden="true" />
            </div>
            <div>
              <div className="text-white font-bold text-sm tracking-tight">FortiLens</div>
              <div className="text-white/70 text-[10px] uppercase tracking-widest">Analyzer</div>
            </div>
          </div>
        </button>

        {/* Navigasyon */}
        <nav className="flex-1 p-3 overflow-y-auto space-y-4">
          {navGroups.map((group, gi) => {
            if (!group.label) {
              return (
                <div key={gi} className="space-y-0.5">
                  {group.items.map(({ path, label, icon: Icon }) => {
                    const active = location.pathname === path
                    return (
                      <Link key={path} to={path}
                        aria-current={active ? 'page' : undefined}
                        className={clsx(
                          'flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all relative focus:outline-none focus:ring-2 focus:ring-white/50 focus:ring-inset',
                          active
                            ? 'bg-white/15 text-white'
                            : 'text-white/85 hover:bg-white/10 hover:text-white'
                        )}>
                        {active && <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-white rounded-r" aria-hidden="true" />}
                        <Icon size={16} aria-hidden="true" /> {label}
                      </Link>
                    )
                  })}
                </div>
              )
            }

            const isOpen = openGroups[group.label] ?? true
            const hasActive = group.items.some(i => i.path === location.pathname)

            const groupId = `nav-group-${gi}`
            return (
              <div key={gi}>
                <button
                  onClick={() => toggleGroup(group.label!)}
                  aria-expanded={isOpen}
                  aria-controls={groupId}
                  className="w-full flex items-center justify-between px-3 py-1 text-[11px] uppercase tracking-[0.15em] font-bold text-white/75 hover:text-white transition-colors focus:outline-none focus:text-white">
                  <span className={clsx(hasActive && 'text-white')}>{group.label}</span>
                  <ChevronDown size={11} aria-hidden="true" className={clsx('transition-transform', isOpen ? '' : '-rotate-90')} />
                </button>
                {isOpen && (
                  <div id={groupId} className="mt-1 space-y-0.5">
                    {group.items.map(({ path, label, icon: Icon }) => {
                      const active = location.pathname === path
                      return (
                        <Link key={path} to={path}
                          aria-current={active ? 'page' : undefined}
                          className={clsx(
                            'flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all relative focus:outline-none focus:ring-2 focus:ring-white/50 focus:ring-inset',
                            active
                              ? 'bg-white/15 text-white'
                              : 'text-white/85 hover:bg-white/10 hover:text-white'
                          )}>
                          {active && <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-white rounded-r" aria-hidden="true" />}
                          <Icon size={15} aria-hidden="true" /> {label}
                        </Link>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}

          {role === 'admin' && (() => {
            const isOpen = openGroups['Yönetim'] ?? true
            const hasActive = adminItems.some(i => i.path === location.pathname)
            return (
              <div>
                <button
                  onClick={() => toggleGroup('Yönetim')}
                  aria-expanded={isOpen}
                  aria-controls="nav-group-admin"
                  className="w-full flex items-center justify-between px-3 py-1 text-[11px] uppercase tracking-[0.15em] font-bold text-white/75 hover:text-white transition-colors focus:outline-none focus:text-white">
                  <span className={clsx(hasActive && 'text-white')}>Yönetim</span>
                  <ChevronDown size={11} aria-hidden="true" className={clsx('transition-transform', isOpen ? '' : '-rotate-90')} />
                </button>
                {isOpen && (
                  <div id="nav-group-admin" className="mt-1 space-y-0.5">
                    {adminItems.map(({ path, label, icon: Icon }) => {
                      const active = location.pathname === path
                      return (
                        <Link key={path} to={path}
                          aria-current={active ? 'page' : undefined}
                          className={clsx(
                            'flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all relative focus:outline-none focus:ring-2 focus:ring-white/50 focus:ring-inset',
                            active
                              ? 'bg-white/15 text-white'
                              : 'text-white/85 hover:bg-white/10 hover:text-white'
                          )}>
                          {active && <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-white rounded-r" aria-hidden="true" />}
                          <Icon size={15} aria-hidden="true" /> {label}
                        </Link>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })()}
        </nav>

        {/* Alt — Kullanıcı kartı */}
        <div className="p-3 border-t border-red-950/60">
          <div className="flex items-center gap-3 px-2 py-2 rounded-lg bg-white/10">
            <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
              {username?.charAt(0).toUpperCase() ?? '?'}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-white text-sm font-medium truncate">{username}</div>
              <div className="text-white/75 text-[11px] capitalize flex items-center gap-1">
                <Circle size={5} className="fill-emerald-400 text-emerald-600" />
                {role}
              </div>
            </div>
            <button onClick={handleLogout}
              title="Çıkış Yap"
              aria-label="Çıkış yap"
              className="p-1.5 rounded-md text-white/80 hover:text-white hover:bg-white/10 transition-colors">
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      {/* İçerik */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Topbar */}
        <header className="h-14 bg-white border-b border-slate-200 flex items-center px-6 gap-4 flex-shrink-0 shadow-sm">
          <div className="flex items-center gap-3">
            <h1 className="text-slate-900 text-base font-semibold tracking-tight">{currentTitle}</h1>
            <span className="badge badge-low">LIVE</span>
          </div>
          <div className="flex-1" />
          <div className="flex items-center gap-2 text-slate-500 text-sm bg-slate-50 rounded-lg px-3 py-1.5 border border-slate-200 min-w-[280px]">
            <Search size={14} />
            <span className="text-xs">Ara... (log, IP, host)</span>
            <span className="ml-auto text-[10px] text-slate-400 font-mono border border-slate-200 px-1.5 py-0.5 rounded bg-white">⌘K</span>
          </div>
          <DeviceSelector />
          <button className="relative p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors">
            <Bell size={16} />
            <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#DC2626] animate-pulse-slow" />
          </button>
          <span className="text-[10px] font-mono px-2 py-1 rounded-md bg-slate-100 text-slate-500 border border-slate-200" title="PolicyAnalysis: shadow rule detection (dormant/low-usage/too-broad/no-blocks/high-block-rate) + insight panel · Dalga 1 tamam (2026-05-18)">v1.7.9</span>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 overflow-auto p-6 focus:outline-none">
          {children}
        </main>
      </div>
    </div>
  )
}
