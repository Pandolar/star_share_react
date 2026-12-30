import React from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { Button } from '../ui/button';
import { LoadingState } from '../components/feedback/States';

export const AdminProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const { isAuthenticated, isLoading, principal } = useAdminAuth();

  if (isLoading) {
    return (
      <div className="admin-v2 flex min-h-screen items-center justify-center">
        <LoadingState label="正在验证管理员会话…" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/star-admin/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  if (principal?.must_change_password && location.pathname !== '/star-admin/security') {
    return <Navigate to="/star-admin/security?forcePassword=1" replace />;
  }

  return <>{children}</>;
};

export const AdminPermissionRoute: React.FC<{
  permission?: string;
  anyOf?: string[];
  children: React.ReactNode;
}> = ({ permission, anyOf, children }) => {
  const { can, canAny } = useAdminAuth();
  const navigate = useNavigate();
  const allowed = anyOf?.length ? canAny(...anyOf) : can(permission);

  if (allowed) return <>{children}</>;

  return (
    <div className="flex min-h-[55vh] flex-col items-center justify-center px-6 text-center">
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--a-danger-soft)] text-[var(--a-danger)]">
        <ShieldAlert className="h-6 w-6" />
      </span>
      <h2 className="mt-4 text-base font-semibold text-[var(--a-fg)]">当前账号无权访问此页面</h2>
      <p className="mt-1.5 max-w-md text-[13px] text-[var(--a-fg-muted)]">
        需要权限：{anyOf?.length ? anyOf.join(' / ') : permission || '未知权限'}。如需开通请联系超级管理员。
      </p>
      <Button variant="outline" className="mt-5" onClick={() => navigate('/star-admin', { replace: true })}>
        返回有权限页面
      </Button>
    </div>
  );
};
