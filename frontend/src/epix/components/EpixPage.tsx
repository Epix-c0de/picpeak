/**
 * Epix page shell — shared layout wrapper for all Epix pages.
 *
 * Provides consistent page header + content area matching PicPeak's
 * admin page conventions (Tailwind, neutral palette, dark mode).
 */

import React from 'react';

interface EpixPageProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export const EpixPage: React.FC<EpixPageProps> = ({ title, subtitle, actions, children }) => {
  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
              {subtitle}
            </p>
          )}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>

      {/* Page content */}
      {children}
    </div>
  );
};

/**
 * Stat card used across Epix dashboard pages.
 */
interface StatCardProps {
  label: string;
  value: string | number;
  icon?: React.ReactNode;
  accent?: boolean;
}

export const EpixStatCard: React.FC<StatCardProps> = ({ label, value, icon, accent }) => {
  return (
    <div
      className={`rounded-lg border p-4 ${
        accent
          ? 'border-accent-dark/30 bg-accent-dark/5'
          : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900'
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-sm text-neutral-500 dark:text-neutral-400">{label}</span>
        {icon && <span className="text-neutral-400">{icon}</span>}
      </div>
      <p className="mt-2 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
        {value}
      </p>
    </div>
  );
};

/**
 * Empty state placeholder for Epix pages still under construction.
 */
export const EpixPlaceholder: React.FC<{ feature: string }> = ({ feature }) => {
  return (
    <div className="rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600 p-12 text-center">
      <p className="text-lg font-medium text-neutral-600 dark:text-neutral-400">
        {feature}
      </p>
      <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-500">
        Coming soon — this feature is being ported from the Epix ecosystem.
      </p>
    </div>
  );
};
