/**
 * Epix navigation items — spread into PicPeak's adminNavigation array.
 *
 * These appear as new sidebar entries in the existing PicPeak nav.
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
  { nameKey: 'Bookings',     href: '/admin/epix/bookings',     icon: CalendarDays,  permission: false },
  { nameKey: 'Packages',     href: '/admin/epix/packages',     icon: Package,       permission: false },
  { nameKey: 'Clients',      href: '/admin/epix/clients',      icon: Users,         permission: false },
  { nameKey: 'Transactions', href: '/admin/epix/transactions', icon: CreditCard,    permission: false },
  { nameKey: 'Reviews',      href: '/admin/epix/reviews',      icon: Star,          permission: false },
  { nameKey: 'BTS & Posts',  href: '/admin/epix/bts',          icon: Film,          permission: false },
  { nameKey: 'Social',       href: '/admin/epix/social',       icon: Globe,         permission: false },
  { nameKey: 'Inbox',        href: '/admin/epix/inbox',        icon: MessageSquare, permission: false },
  { nameKey: 'Notifications',href: '/admin/epix/notifications',icon: Bell,          permission: false },
  { nameKey: 'Support',      href: '/admin/epix/support',      icon: Headphones,    permission: false },
  { nameKey: 'Analytics',    href: '/admin/epix/analytics',    icon: BarChart3,     permission: false },
];
