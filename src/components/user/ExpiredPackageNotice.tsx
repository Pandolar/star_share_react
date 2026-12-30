import React from 'react';
import { useNavigate } from 'react-router-dom';
import '../../admin/styles/admin.css';
import { Alert, Button } from '../../admin/ui';

export interface ExpiredPackageInfo {
  name: string;
  level?: string;
  expires_at: string;
  expired_days?: number;
}

export default function ExpiredPackageNotice({ expired }: { expired?: ExpiredPackageInfo | null }): React.ReactElement | null {
  const navigate = useNavigate();
  if (!expired) return null;
  const date = new Date(expired.expires_at);
  const formatted = Number.isNaN(date.getTime())
    ? expired.expires_at
    : new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  return (
    <div data-admin-v2-portal="" className="mb-4">
      <Alert tone="warning" className="items-center">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="font-semibold text-[var(--a-fg)]">套餐已过期</div>
            <p className="mt-0.5 text-[var(--a-fg-muted)]">
              {`您的「${expired.name}」套餐已于 ${formatted} 过期，续费后即可恢复使用。`}
            </p>
          </div>
          <Button
            size="sm"
            className="shrink-0 self-start sm:self-center bg-amber-600 text-white hover:bg-amber-700 border-transparent"
            onClick={() => navigate('/user-center?tab=subscription')}
          >
            去续费
          </Button>
        </div>
      </Alert>
    </div>
  );
}
