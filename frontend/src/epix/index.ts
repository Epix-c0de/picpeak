/**
 * Epix feature layer — barrel export.
 *
 * Everything Epix adds to PicPeak's frontend is exported from here.
 * PicPeak-owned files import from '../epix' (or './epix') — never from
 * individual files deep inside the epix directory.
 */

// Navigation — spread into AdminSidebar's adminNavigation array.
export { epixNavigation } from './navigation';

// API client — typed wrappers for all /api/epix/* endpoints.
export {
  epixBookings,
  epixPackages,
  epixClients,
  epixTransactions,
  epixReviews,
  epixBts,
  epixSocial,
  epixInbox,
  epixNotifications,
  epixSupport,
  epixSms,
  epixSettings,
  epixStorage,
  epixAnalytics,
} from './lib/api';

// Shared components.
export { EpixPage, EpixStatCard, EpixPlaceholder } from './components/EpixPage';

// Pages (lazy-loaded in App.tsx).
export { default as BookingsPage } from './pages/BookingsPage';
export { default as PackagesPage } from './pages/PackagesPage';
export { default as ClientsPage } from './pages/ClientsPage';
export { default as TransactionsPage } from './pages/TransactionsPage';
export { default as ReviewsPage } from './pages/ReviewsPage';
export { default as BTSPage } from './pages/BTSPage';
export { default as SocialPage } from './pages/SocialPage';
export { default as InboxPage } from './pages/InboxPage';
export { default as NotificationsPage } from './pages/NotificationsPage';
export { default as SupportPage } from './pages/SupportPage';
export { default as AnalyticsPage } from './pages/AnalyticsPage';

// Settings pages.
export { default as BrandingPage } from './pages/settings/BrandingPage';
export { default as WatermarkPage } from './pages/settings/WatermarkPage';
export { default as ReceiptPage } from './pages/settings/ReceiptPage';
export { default as PaymentGatewayPage } from './pages/settings/PaymentGatewayPage';
export { default as SMSCreditsPage } from './pages/settings/SMSCreditsPage';
export { default as USSDPage } from './pages/settings/USSDPage';
export { default as DeliveryPage } from './pages/settings/DeliveryPage';
export { default as SecurityPage } from './pages/settings/SecurityPage';
export { default as StorageSettingsPage } from './pages/settings/StorageSettingsPage';
