import { addToast } from '@heroui/react';
import { adminToast } from '../admin/ui/toaster';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

const severityMap = {
  success: 'success',
  error: 'danger',
  warning: 'warning',
  info: 'primary',
} as const;

/**
 * Unified Toast entry:
 * - Inside /star-admin/* and /user-center*: routes through the unified Veynode Toaster
 * - Outside those routes: keeps storefront/distributor HeroUI Toast untouched
 */
export const showToast = (message: string, type: ToastType = 'info') => {
  if (
    typeof window !== 'undefined' &&
    (window.location.pathname.startsWith('/star-admin') ||
      window.location.pathname.startsWith('/user-center'))
  ) {
    return adminToast[type](message);
  }
  return addToast({
    title: message,
    color: severityMap[type],
    severity: severityMap[type],
    variant: 'flat',
    timeout: type === 'warning' ? 5000 : type === 'error' ? 4000 : 3000,
    shouldShowTimeoutProgress: true,
  });
};
