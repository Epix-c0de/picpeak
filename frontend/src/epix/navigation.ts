/**
 * Epix navigation — grouped, iconised, collapsible sections.
 *
 * Only Epix-ONLY features are listed here. Overlapping features
 * (Analytics, Bookings, Clients, Transactions, Reviews, Branding,
 * Watermark, Payment Gateway, Security, Storage) are hidden — users
 * reach them through PicPeak's own navigation instead.
 *
 * Epix-only pages render INSIDE PicPeak's AdminLayout (one nav for the
 * whole app), via /admin/epix/* routes protected by EpixAuthRequire.
 *
 * Icons use lucide-react (same library PicPeak already uses).
 */

import {
  Package,
  Film,
  Globe,
  MessageSquare,
  Bell,
  Headphones,
  Settings,
  FileText,
  Phone,
  Truck,
  CreditCard,
} from 'lucide-react';

type EpixNavItem = {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
};

export type EpixNavSection = {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  items: EpixNavItem[];
};

/**
 * Collapsible sections. Order = visual order in the sidebar.
 * Only Epix-only features — overlapping ones live in PicPeak's nav.
 */
export const epixNavigationSections: EpixNavSection[] = [
  {
    label: 'Epix Packages & Media',
    icon: Package,
    items: [
      { label: 'Packages', href: '/admin/epix/packages', icon: Package },
      { label: 'BTS & Posts', href: '/admin/epix/bts', icon: Film },
      { label: 'Social', href: '/admin/epix/social', icon: Globe },
    ],
  },
  {
    label: 'Epix Client Tools',
    icon: MessageSquare,
    items: [
      { label: 'SMS Credits', href: '/admin/epix/settings/sms-credits', icon: Phone },
      { label: 'USSD', href: '/admin/epix/settings/ussd', icon: Phone },
      { label: 'Delivery', href: '/admin/epix/settings/delivery', icon: Truck },
      { label: 'Support', href: '/admin/epix/support', icon: Headphones },
    ],
  },
  {
    label: 'Epix Settings',
    icon: Settings,
    items: [
      { label: 'Receipt', href: '/admin/epix/settings/receipt', icon: FileText },
      { label: 'Payment Gateway', href: '/admin/epix/settings/payment', icon: CreditCard },
      { label: 'Inbox', href: '/admin/epix/inbox', icon: MessageSquare },
      { label: 'Notifications', href: '/admin/epix/notifications', icon: Bell },
    ],
  },
];

/**
 * Flat backward-compatible list (nameKey / href / icon / permission).
 */
export const epixNavigation = epixNavigationSections.flatMap((section) =>
  section.items.map((item) => ({
    nameKey: item.label,
    href: item.href,
    icon: item.icon,
    permission: false,
  }))
);
