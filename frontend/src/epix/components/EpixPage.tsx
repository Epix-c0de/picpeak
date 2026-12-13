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

/**
 * Card wrapper used by the Epix settings pages.
 */
export const EpixCard: React.FC<{
  title?: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ title, description, children, footer }) => (
  <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-5">
    {title && (
      <div className="mb-4">
        <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{title}</p>
        {description && (
          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">{description}</p>
        )}
      </div>
    )}
    {children}
    {footer && <div className="mt-4 flex justify-end gap-2">{footer}</div>}
  </div>
);

/**
 * Labelled text input for settings forms.
 */
export const EpixField: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  hint?: string;
  disabled?: boolean;
}> = ({ label, value, onChange, type = 'text', placeholder, hint, disabled }) => (
  <div>
    <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-neutral-400">
      {label}
    </label>
    <input
      type={type}
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-accent-dark disabled:opacity-60"
    />
    {hint && <p className="mt-1 text-[11px] text-neutral-400">{hint}</p>}
  </div>
);

/**
 * Toggle switch for settings forms.
 */
export const EpixToggle: React.FC<{
  label: string;
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}> = ({ label, description, checked, onChange, disabled }) => (
  <label className={`flex items-start justify-between gap-4 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
    <span>
      <span className="block text-sm font-medium text-neutral-800 dark:text-neutral-200">{label}</span>
      {description && (
        <span className="mt-0.5 block text-xs text-neutral-500 dark:text-neutral-400">{description}</span>
      )}
    </span>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative mt-0.5 h-6 w-11 flex-shrink-0 rounded-full transition-colors ${
        checked ? 'bg-accent-dark' : 'bg-neutral-300 dark:bg-neutral-600'
      }`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
          checked ? 'left-[22px]' : 'left-0.5'
        }`}
      />
    </button>
  </label>
);
