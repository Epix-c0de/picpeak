/**
 * Epix navigation items — spread into PicPeak's adminNavigation array.
 *
 * These appear as links in PicPeak's admin sidebar and open the separate
 * Epix Supabase-authenticated dashboard.
 * Modified by adding one import + one spread in AdminSidebar.tsx:
 *
 *   import { epixNavigation } from '../epix/navigation';
 *   export const adminNavigation: NavItem[] = [ ...existing, ...epixNavigation ];
 *
 * Icons use lucide-react (same library PicPeak already uses).
 * nameKey uses plain English labels — react-i18next returns the key
 * itself when no translation exists, so labels render correctly without
 * touching PicPeak's locale files. Add proper i18n keys later.
 */

import {
  CalendarDays,
  Package,
  Users,
  CreditCard,
  Star,
  Film,
  Globe,
  MessageSquare,
  Bell,
  Headphones,
  BarChart3,
} from 'lucide-react';

// Must match PicPeak's NavItem interface (AdminSidebar.tsx).
// permission: false = no permission gate (Epix features manage their own auth).
export const epixNavigation = [
  { nameKey: 'Bookings',     href: '/epix/bookings',     icon: CalendarDays,  permission: false },
  { nameKey: 'Packages',     href: '/epix/packages',     icon: Package,       permission: false },
  { nameKey: 'Clients',      href: '/epix/clients',      icon: Users,         permission: false },
  { nameKey: 'Transactions', href: '/epix/transactions', icon: CreditCard,    permission: false },
  { nameKey: 'Reviews',      href: '/epix/reviews',      icon: Star,          permission: false },
  { nameKey: 'BTS & Posts',  href: '/epix/bts',          icon: Film,          permission: false },
  { nameKey: 'Social',       href: '/epix/social',       icon: Globe,         permission: false },
  { nameKey: 'Inbox',        href: '/epix/inbox',        icon: MessageSquare, permission: false },
  { nameKey: 'Notifications',href: '/epix/notifications',icon: Bell,          permission: false },
  { nameKey: 'Support',      href: '/epix/support',      icon: Headphones,    permission: false },
  { nameKey: 'Analytics',    href: '/epix/analytics',    icon: BarChart3,     permission: false },
] as const;
