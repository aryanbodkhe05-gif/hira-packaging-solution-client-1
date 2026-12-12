import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { cn } from '../../lib/utils';
import { canEditRates, canAccessSales, canAccessSupplier, canManageUsers, canAccessSettings, canAccessJobCards, canAccessLoom, canAccessPPUnit, canAccessGeneral } from '../../lib/roles';
import { useAuth } from '../../context/AuthContext';
import { useUnit } from '../../context/UnitContext';
import { useBranding } from '../../lib/branding';
import { TAPE_UNIT_ID, unitMakesTape } from '../../config';
import type { UserRole } from '../../types';
import {
  LayoutDashboard, Package, Factory, ShoppingCart, Truck,
  Building2, Bell, Settings, UserCog, Cog,
  ChevronLeft, ChevronRight, ChevronDown, Zap, Layers, Gauge,
  ClipboardList, Boxes, FileText, Archive, Rows3, Scroll, ScanLine, Trash2,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

type AccessFn = (role: UserRole) => boolean;
interface NavItem { label: string; icon: LucideIcon; to: string; access?: AccessFn }
interface NavSection { section: string; icon: LucideIcon; items: NavItem[] }

// 6-section tree. Items without `access` are visible to everyone; the rest are
// gated by the same role helpers the backend enforces.
const NAV: NavSection[] = [
  { section: 'Dashboard', icon: LayoutDashboard, items: [
    { label: 'Dashboard', icon: LayoutDashboard, to: '/',       access: canAccessGeneral },
    { label: 'Alerts',    icon: Bell,            to: '/alerts', access: canAccessGeneral },
  ]},
  { section: 'Sales', icon: ShoppingCart, items: [
    { label: 'Orders',           icon: ShoppingCart, to: '/orders',         access: canAccessSales },
    { label: 'Dispatch – Bags',  icon: Truck,        to: '/dispatch/bags',  access: canAccessSales },
    { label: 'Dispatch – Rolls', icon: Truck,        to: '/dispatch/rolls', access: canAccessSales },
  ]},
  { section: 'Production', icon: Factory, items: [
    { label: 'BOPP Job Card', icon: ClipboardList, to: '/job-card', access: canAccessJobCards },
    { label: 'Other Job Card', icon: ClipboardList, to: '/other',   access: canAccessJobCards },
  ]},
  { section: 'Inventory', icon: Package, items: [
    { label: 'Rolls',          icon: Boxes,   to: '/inventory/rolls',         access: canAccessGeneral },
    { label: 'Raw Materials',  icon: Package,  to: '/inventory/raw-materials', access: canAccessGeneral },
    { label: 'BOPP Film',      icon: Layers,   to: '/inventory/bopp-film',     access: canAccessGeneral },
    { label: 'Finished Rolls', icon: Archive,  to: '/inventory/finished-rolls', access: canAccessGeneral },
    { label: 'Scanner',        icon: ScanLine, to: '/scanner',                 access: canAccessGeneral },
    { label: 'Recycle Bin',    icon: Trash2,   to: '/inventory/recycle-bin',   access: canAccessGeneral },
  ]},
  // Separate unit — a different company, not correlated with the BOPP/bag flow.
  { section: 'Loom / P.P. Unit', icon: Gauge, items: [
    { label: 'Loom Log',          icon: Gauge,  to: '/loom-unit/loom',       access: canAccessLoom },
    { label: 'P.P. Fabric',       icon: Layers, to: '/loom-unit/pp-fabric',  access: canAccessPPUnit },
    { label: 'P.P. Granule Stock', icon: Boxes, to: '/loom-unit/pp-granule', access: canAccessPPUnit },
  ]},
  { section: 'Supplier', icon: Building2, items: [
    { label: 'Suppliers',       icon: Building2,     to: '/suppliers', access: canAccessSupplier },
    { label: 'GRN',             icon: FileText,      to: '/grn',       access: canAccessSupplier },
  ]},
  { section: 'Master', icon: Settings, items: [
    { label: 'Machines',          icon: Cog,         to: '/machines',    access: canEditRates },
    { label: 'Users & Roles',     icon: UserCog,     to: '/users',       access: canManageUsers },
    { label: 'Settings',          icon: Settings,    to: '/settings',    access: canAccessSettings },
  ]},
];

interface Props { collapsed: boolean; onToggle: () => void; mobile?: boolean; onNavigate?: () => void; }

export function Sidebar({ collapsed, onToggle, mobile = false, onNavigate }: Props) {
  const location = useLocation();
  const branding = useBranding();
  const { user } = useAuth();
  const { activeUnit } = useUnit();
  const role = user?.role;

  // Unit 1 (Umay) is tape-based: its Loom section shows Tape Stock + Roll Count
  // instead of the granule-based P.P. Fabric / P.P. Granule Stock. Unit 2 unchanged.
  const loomOrPP: AccessFn = (r) => canAccessLoom(r) || canAccessPPUnit(r);
  const tapeLoomItems: NavItem[] = [
    { label: 'Loom Log',   icon: Gauge,  to: '/loom-unit/loom',       access: canAccessLoom },
    { label: 'Tape Stock', icon: Rows3,  to: '/loom-unit/tape-stock', access: loomOrPP },
    { label: 'Roll Count', icon: Scroll, to: '/loom-unit/roll-count', access: loomOrPP },
  ];
  // Unit 2 (Navkar) makes its own tape: Tape Plant (granules → tape) → Tape Log → loom.
  const makeTapeItems: NavItem[] = [
    { label: 'Loom Log',           icon: Gauge,  to: '/loom-unit/loom',       access: canAccessLoom },
    { label: 'Tape Plant',         icon: Layers, to: '/loom-unit/pp-fabric',  access: canAccessPPUnit },
    { label: 'P.P. Granule Stock', icon: Boxes,  to: '/loom-unit/pp-granule', access: canAccessPPUnit },
    { label: 'Tape Log',           icon: Rows3,  to: '/loom-unit/tape-stock', access: loomOrPP },
    { label: 'Roll Count',         icon: Scroll, to: '/loom-unit/roll-count', access: loomOrPP },
  ];

  const loomItemsForUnit = (unit: string): NavItem[] | null =>
    unit === TAPE_UNIT_ID ? tapeLoomItems : unitMakesTape(unit) ? makeTapeItems : null;

  const visibleSections = NAV
    .map((s) => (s.section === 'Loom / P.P. Unit' && loomItemsForUnit(activeUnit) ? { ...s, items: loomItemsForUnit(activeUnit)! } : s))
    .map((s) => ({ ...s, items: s.items.filter((i) => !i.access || (role != null && i.access(role))) }))
    .filter((s) => s.items.length > 0);

  const isActive = (to: string) => (to === '/' ? location.pathname === '/' : location.pathname.startsWith(to));

  // Track collapsed groups (default: all expanded). Section containing the
  // active route is always kept open.
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const toggleSection = (name: string) =>
    setClosed((p) => { const n = new Set(p); n.has(name) ? n.delete(name) : n.add(name); return n; });

  return (
    <aside className={cn(
      'sidebar-transition flex flex-col bg-navy border-r border-accent/10 h-full',
      collapsed ? 'w-16' : 'w-56'
    )}>
      {/* Logo */}
      <div className={cn('flex items-center gap-3 px-4 py-5 border-b border-accent/10', collapsed && 'justify-center px-0')}>
        <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center flex-shrink-0">
          <Zap className="w-5 h-5 text-white" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="text-white font-bold text-xs leading-tight truncate">{branding.companyName}</p>
            <p className="text-muted text-[10px] truncate">{branding.appName}</p>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-3 overflow-y-auto">
        {collapsed ? (
          // Icon-only rail — flatten all items, no section headers
          <ul className="space-y-0.5 px-2">
            {visibleSections.flatMap((s) => s.items).map(({ label, icon: Icon, to }) => (
              <li key={to}>
                <NavLink to={to} title={label} onClick={onNavigate}
                  className={cn(
                    'flex items-center justify-center w-10 h-10 mx-auto rounded-lg transition-all duration-150',
                    isActive(to) ? 'bg-primary/30 text-white border border-primary/40' : 'text-muted hover:text-white hover:bg-white/5'
                  )}>
                  <Icon className={cn('w-4 h-4', isActive(to) && 'text-accent')} />
                </NavLink>
              </li>
            ))}
          </ul>
        ) : (
          <div className="space-y-1 px-2">
            {visibleSections.map(({ section, icon: SecIcon, items }) => {
              const hasActive = items.some((i) => isActive(i.to));
              const open = hasActive || !closed.has(section);
              return (
                <div key={section}>
                  <button onClick={() => toggleSection(section)}
                    className="flex items-center justify-between w-full px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted hover:text-white/80 transition-colors">
                    <span className="flex items-center gap-2"><SecIcon className="w-3.5 h-3.5" /> {section}</span>
                    <ChevronDown className={cn('w-3.5 h-3.5 transition-transform', !open && '-rotate-90')} />
                  </button>
                  {open && (
                    <ul className="space-y-0.5 mb-1">
                      {items.map(({ label, icon: Icon, to }) => (
                        <li key={to + label}>
                          <NavLink to={to} onClick={onNavigate}
                            className={cn(
                              'flex items-center gap-3 pl-8 pr-3 py-2 rounded-lg text-sm font-medium transition-all duration-150',
                              isActive(to) ? 'bg-primary/30 text-white border border-primary/40' : 'text-muted hover:text-white hover:bg-white/5'
                            )}>
                            <Icon className={cn('w-4 h-4 flex-shrink-0', isActive(to) && 'text-accent')} />
                            <span className="truncate">{label}</span>
                          </NavLink>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </nav>

      {!mobile && (
        <button onClick={onToggle}
          className="flex items-center justify-center w-full py-3 border-t border-accent/10 text-muted hover:text-white transition-colors">
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      )}
    </aside>
  );
}
