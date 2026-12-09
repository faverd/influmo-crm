'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  LayoutDashboard, Calendar, Kanban, Settings, Shield, LogOut,
  ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Menu, X,
  Bot, Contact, DollarSign, FileText, Receipt, TrendingDown,
  Package, Boxes, Truck, MessageSquare, FileStack, Map,
  HardHat, CheckSquare, Inbox, MessagesSquare, StickyNote, LayoutGrid,
  CalendarDays, MapPinned, ClipboardList, MessageCircle, BarChart3,
  Users, Settings2, LayoutPanelTop, ArrowLeftRight, Warehouse,
  MapPin, PieChart, Store, Building2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { getBranding } from '@/lib/branding-cache'
import { useState, useEffect, Suspense } from 'react'

type NavItem = { href: string; icon: React.ElementType; label: string }
type NavGroup = { label: string; icon: React.ElementType; items: NavItem[] }
type NavEntry = NavItem | NavGroup

function isGroup(e: NavEntry): e is NavGroup { return 'items' in e }

// Only the single best (longest) matching base should ever be active, so a
// parent route like /geo doesn't stay highlighted alongside /geo/ubicaciones.
function isActivePath(pathname: string, search: string, href: string, best: string) {
  const [base, query] = href.split('?')
  if (base !== best) return false
  if (!query) return true
  const hrefParams = new URLSearchParams(query)
  const curParams = new URLSearchParams(search)
  for (const [k, v] of hrefParams) {
    if ((curParams.get(k) ?? (k === 'tab' ? 'chat' : '')) !== v) return false
  }
  return true
}

const NAV: NavEntry[] = [
  { href: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { href: '/contactos',  icon: Contact,         label: 'Gestión Contactos' },
  {
    label: 'Finanzas', icon: DollarSign,
    items: [
      { href: '/finanzas/empresas',     icon: Building2,    label: 'Empresas' },
      { href: '/finanzas/clientes',     icon: Users,        label: 'Clientes' },
      { href: '/finanzas/cotizaciones', icon: FileText,     label: 'Cotizaciones' },
      { href: '/finanzas/facturas',     icon: Receipt,      label: 'Facturas' },
      { href: '/finanzas/gastos',       icon: TrendingDown, label: 'Gastos' },
    ],
  },
  {
    label: 'Kanban', icon: Kanban,
    items: [
      { href: '/kanban',       icon: LayoutGrid,  label: 'Tablero' },
      { href: '/kanban/notas', icon: StickyNote,  label: 'Crear notas' },
    ],
  },
  {
    label: 'Calendario', icon: Calendar,
    items: [
      { href: '/calendar',        icon: CalendarDays,   label: 'Vista mensual' },
      { href: '/calendar/zonas',  icon: MapPinned,      label: 'Eventos por zona' },
      { href: '/calendar/tareas', icon: ClipboardList,  label: 'Tareas de campo' },
    ],
  },
  {
    label: 'Consultor BOT IA', icon: Bot,
    items: [
      { href: '/bot-ia?tab=chat',       icon: MessageCircle, label: 'Chat' },
      { href: '/bot-ia?tab=bots',       icon: Bot,           label: 'Bots' },
      { href: '/bot-ia?tab=docs',       icon: FileText,      label: 'Documentos' },
      { href: '/bot-ia?tab=calendario', icon: CalendarDays,  label: 'Calendario' },
      { href: '/bot-ia?tab=stats',      icon: BarChart3,     label: 'Estadísticas' },
      { href: '/bot-ia?tab=usuarios',   icon: Users,         label: 'Usuarios' },
      { href: '/bot-ia?tab=ajustes',    icon: Settings2,     label: 'Ajustes' },
    ],
  },
  {
    label: 'Almacén', icon: Package,
    items: [
      { href: '/almacen',              icon: LayoutPanelTop, label: 'Dashboard' },
      { href: '/almacen/inventario',   icon: Boxes,          label: 'Productos' },
      { href: '/almacen/movimientos',  icon: ArrowLeftRight, label: 'Entradas / Salidas' },
      { href: '/almacen/ubicaciones',  icon: Warehouse,      label: 'Ubicaciones' },
      { href: '/almacen/proveedores',  icon: Truck,          label: 'Proveedores' },
    ],
  },
  { href: '/whatsapp',     icon: MessageSquare, label: 'WhatsApp' },
  {
    label: 'Aplicaciones', icon: FileStack,
    items: [
      { href: '/aplicaciones/plantillas', icon: FileText, label: 'Plantillas' },
    ],
  },
  {
    label: 'Geolocalización', icon: Map,
    items: [
      { href: '/geo',              icon: MapPin,   label: 'Mapa Comercial' },
      { href: '/geo/analitica',    icon: PieChart, label: 'Analítica Geográfica' },
      { href: '/geo/ubicaciones',  icon: Store,    label: 'Ubicaciones' },
    ],
  },
  {
    label: 'Proyectos', icon: HardHat,
    items: [
      { href: '/proyectos',            icon: CheckSquare,    label: 'Mis Proyectos' },
    ],
  },
  {
    label: 'Comunicación', icon: MessagesSquare,
    items: [
      { href: '/comunicacion/bandeja',       icon: Inbox,          label: 'Bandeja de entrada' },
      { href: '/comunicacion/contactos',     icon: Contact,        label: 'Contactos' },
      { href: '/comunicacion/archivos',      icon: FileStack,      label: 'Archivos' },
      { href: '/comunicacion/configuracion', icon: Settings,       label: 'Configuración' },
    ],
  },
]

const BOTTOM_NAV: NavItem[] = [
  { href: '/settings', icon: Settings, label: 'Configuración' },
  { href: '/admin',    icon: Shield,   label: 'Administración' },
]

// All nav bases (path without query), used to pick the single best (longest) match.
const ALL_BASES = [
  ...NAV.flatMap(e => isGroup(e) ? e.items.map(i => i.href.split('?')[0]) : [e.href.split('?')[0]]),
  ...BOTTOM_NAV.map(i => i.href.split('?')[0]),
]
function bestBase(pathname: string): string {
  let best = ''
  for (const b of ALL_BASES) {
    if ((pathname === b || pathname.startsWith(b + '/')) && b.length > best.length) best = b
  }
  return best
}

function SidebarInner() {
  const pathname = usePathname()
  const router = useRouter()
  const search = useSearchParams().toString()
  const best = bestBase(pathname)
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [navLogo, setNavLogo] = useState('')
  const [appName, setAppName] = useState('')
  const [appTagline, setAppTagline] = useState('')
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => {
    // auto-open group containing current path
    return new Set<string>()
  })

  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ''))
    getBranding().then(b => {
      if (b.brand_nav_logo) setNavLogo(b.brand_nav_logo)
      if (b.brand_app_name) setAppName(b.brand_app_name)
      if (b.brand_app_tagline) setAppTagline(b.brand_app_tagline)
    })
    // open group that contains active route
    const b = bestBase(pathname)
    const active = new Set<string>()
    for (const entry of NAV) {
      if (isGroup(entry) && entry.items.some(i => isActivePath(pathname, search, i.href, b))) {
        active.add(entry.label)
      }
    }
    setOpenGroups(active)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Close the mobile drawer whenever the route changes (link tapped)
  useEffect(() => { setMobileOpen(false) }, [pathname])

  function toggleGroup(label: string) {
    setOpenGroups(prev => {
      const next = new Set(prev)
      next.has(label) ? next.delete(label) : next.add(label)
      return next
    })
  }

  async function handleLogout() {
    await createClient().auth.signOut()
    router.push('/login')
  }

  const initials = email ? email.slice(0, 2).toUpperCase() : 'IN'

  const linkClass = (active: boolean, extra = '') => cn(
    'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all',
    active ? 'bg-brand text-white shadow-sm' : 'text-white/80 hover:bg-white/10 hover:text-white',
    collapsed && 'justify-center px-0 w-11 mx-auto',
    extra
  )

  return (
    <>
      {/* Mobile hamburger trigger — floats over the dark top band.
          Must out-rank TopBar's own z-50 stacking context. */}
      <button
        onClick={() => setMobileOpen(true)}
        className={cn(
          'md:hidden fixed top-2.5 left-2.5 z-[60] w-9 h-9 bg-white/10 border border-white/20 rounded-xl flex items-center justify-center transition-opacity',
          mobileOpen && 'opacity-0 pointer-events-none'
        )}
      >
        <Menu size={17} className="text-white" />
      </button>

      {/* Mobile backdrop */}
      {mobileOpen && (
        <div onClick={() => setMobileOpen(false)}
          className="md:hidden fixed inset-0 bg-black/50 z-[55]" />
      )}

      <aside className={cn(
        'bg-deep text-white flex flex-col shrink-0 transition-all duration-200',
        'fixed inset-y-0 left-0 z-[60] w-[260px]',
        mobileOpen ? 'translate-x-0' : '-translate-x-full',
        'md:relative md:inset-auto md:translate-x-0 md:h-full',
        collapsed ? 'md:w-[76px]' : 'md:w-[250px]'
      )}>
        <button
          onClick={() => setMobileOpen(false)}
          className="md:hidden absolute right-3 top-3.5 z-10 w-7 h-7 flex items-center justify-center text-white/60 hover:text-white transition-colors"
        >
          <X size={16} />
        </button>
        <button
          onClick={() => setCollapsed(c => !c)}
          title={collapsed ? 'Expandir menú' : 'Contraer menú'}
          className="hidden md:flex absolute -right-3 top-[60px] z-10 w-6 h-6 bg-white border border-gray-200 text-gray-600 rounded-full items-center justify-center shadow-sm hover:bg-gray-50 transition-colors"
        >
          {collapsed ? <ChevronRight size={12} /> : <ChevronLeft size={12} />}
        </button>

      {/* Logo — sits in the same dark band as the top bar */}
      <div className={cn('h-14 shrink-0 flex items-center gap-2.5 px-4', collapsed && 'justify-center px-2')}>
        {navLogo ? (
          // White chip keeps any logo legible on the dark background
          <span className="bg-white rounded-lg px-2 py-1 flex items-center shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={navLogo} alt="Logo" className={cn('object-contain', collapsed ? 'w-7 h-7' : 'h-8 max-w-[170px]')} />
          </span>
        ) : (
          <>
            <div className="w-9 h-9 bg-brand rounded-xl flex items-center justify-center shrink-0 shadow-sm">
              <span className="text-white font-bold text-xs">{(appName || process.env.NEXT_PUBLIC_APP_NAME || 'In').slice(0, 2).toUpperCase()}</span>
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="font-bold text-white text-sm leading-tight truncate">{appName || process.env.NEXT_PUBLIC_APP_NAME || 'Sistema'}</p>
                <p className="text-[10px] text-white/60 leading-tight truncate">{appTagline || 'Decoración de Interiores'}</p>
              </div>
            )}
          </>
        )}
      </div>

      {/* Main nav */}
      <nav className="sidebar-scroll flex flex-col gap-1 px-3 py-2 flex-1 overflow-y-auto">
        {NAV.map(entry => {
          if (!isGroup(entry)) {
            const active = entry.href === '/dashboard'
              ? pathname === '/dashboard'
              : isActivePath(pathname, search, entry.href, best)
            return (
              <Link key={entry.href} href={entry.href} title={collapsed ? entry.label : undefined}
                className={linkClass(active)}>
                <entry.icon size={18} className="shrink-0" />
                {!collapsed && <span className="truncate">{entry.label}</span>}
              </Link>
            )
          }

          // Group
          const isOpen = openGroups.has(entry.label)
          const groupActive = entry.items.some(i => isActivePath(pathname, search, i.href, best))

          if (collapsed) {
            // In collapsed mode, show each sub-link as an icon
            return entry.items.map(item => {
              const active = isActivePath(pathname, search, item.href, best)
              return (
                <Link key={item.href} href={item.href} title={item.label}
                  className={linkClass(active)}>
                  <item.icon size={18} className="shrink-0" />
                </Link>
              )
            })
          }

          return (
            <div key={entry.label}>
              <button
                onClick={() => toggleGroup(entry.label)}
                className={cn(
                  'w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all',
                  isOpen || groupActive ? 'bg-brand text-white shadow-sm' : 'text-white/80 hover:bg-white/10 hover:text-white'
                )}
              >
                <entry.icon size={18} className="shrink-0" />
                <span className="flex-1 text-left truncate">{entry.label}</span>
                {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {isOpen && (
                <div className="ml-[22px] mt-1 mb-1 flex flex-col gap-0.5 border-l border-white/20 pl-3">
                  {entry.items.map(item => {
                    const active = isActivePath(pathname, search, item.href, best)
                    return (
                      <Link key={item.href} href={item.href}
                        className={cn(
                          'relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-all',
                          'before:absolute before:-left-3 before:top-1/2 before:w-2.5 before:border-t before:border-white/20',
                          active ? 'bg-white/15 text-white' : 'text-white/65 hover:bg-white/10 hover:text-white'
                        )}>
                        <item.icon size={14} className="shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}

        <div className="my-1.5 border-t border-white/10" />
        {BOTTOM_NAV.map(({ href, icon: Icon, label }) => {
          const active = isActivePath(pathname, search, href, best)
          return (
            <Link key={href} href={href} title={collapsed ? label : undefined}
              className={linkClass(active)}>
              <Icon size={18} className="shrink-0" />
              {!collapsed && <span>{label}</span>}
            </Link>
          )
        })}
      </nav>

      {/* User */}
      <div className="border-t border-white/10 p-3">
        <div className={cn('flex items-center gap-2.5 px-1', collapsed && 'justify-center')}>
          <div className="w-9 h-9 rounded-full bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            <span className="text-white text-xs font-bold">{initials}</span>
          </div>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-white truncate">{email || 'Usuario'}</p>
              <button onClick={handleLogout}
                className="text-[11px] text-white/60 hover:text-white flex items-center gap-1 transition-colors mt-0.5">
                <LogOut size={11} /> Cerrar sesión
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
    </>
  )
}

export default function Sidebar() {
  return <Suspense><SidebarInner /></Suspense>
}
