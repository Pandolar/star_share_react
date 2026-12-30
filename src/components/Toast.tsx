import { adminToast } from '../admin/ui/toaster';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

/**
 * Global unified Toast entry routed through the Veynode AdminToaster mounted by AdminToastHost.
 */
export const showToast = (message: string, type: ToastType = 'info') => {
  return adminToast[type](message);
};
