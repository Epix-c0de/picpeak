import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { usePermissions } from '../../contexts/PermissionsContext';

/**
 * Route guard for superadmin-only surfaces (storage console, etc.).
 * Waits for the permission fetch so a hard refresh does not redirect early.
 */
export const RequireSuperAdmin: React.FC<{ fallback?: string }> = ({ fallback = '/admin/dashboard' }) => {
  const { isSuperAdmin, isLoading } = usePermissions();
  if (isLoading) return null;
  if (!isSuperAdmin) return <Navigate to={fallback} replace />;
  return <Outlet />;
};
