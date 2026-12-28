/**
 * Epix navigation — flat top-level links rendered in PicPeak's main sidebar.
 *
 * No dropdowns / collapsible groups: every page is a direct entry, styled
 * exactly like PicPeak's own nav items (Dashboard, CRM, Accounting...).
 * The settings pages (Receipt, Payment Gateway, SMS Credits, Delivery) do
 * NOT live here — they are tabs inside PicPeak's main Settings page
 * (features/settings/settingsNav.tsx).
 *
 * Epix-only pages render INSIDE PicPeak's AdminLayout via /admin/* routes,
 * sharing the PicPeak admin session (one dashboard, one login).
 */

import {
  Package,
  Film,
  Globe,
  MessageSquare,
  Bell,
  Headphones,
  HardDrive,
  type LucideIcon,
} from 'lucide-react';

export type EpixNavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Only render for super_admin roles (the route is also guarded). */
  superAdminOnly?: boolean;
};

export const epixNavigationItems: EpixNavItem[] = [
  { label: 'Packages', href: '/admin/epix/packages', icon: Package },
  { label: 'BTS & Posts', href: '/admin/epix/bts', icon: Film },
  { label: 'Social', href: '/admin/epix/social', icon: Globe },
  { label: 'Support', href: '/admin/epix/support', icon: Headphones },
  { label: 'Inbox', href: '/admin/epix/inbox', icon: MessageSquare },
  { label: 'Notifications', href: '/admin/epix/notifications', icon: Bell },
  { label: 'My Storage', href: '/admin/storage', icon: HardDrive },
];

/**
 * Backward-compatible flat list (nameKey / href / icon / permission).
 */
export const epixNavigation = epixNavigationItems.map((item) => ({
  nameKey: item.label,
  href: item.href,
  icon: item.icon,
  permission: false,
}));
