import React from 'react';
import { useAdminUIStore } from '../stores/useAdminUIStore';

/**
 * Wraps the archived comparison route (/star-admin/users-old) inside AdminShell
 * so legacy HeroUI + .admin-shell tokens stay visually synced with theme & density.
 */
export const LegacyAdminBridge: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const dark = useAdminUIStore((s) => s.dark);
  const density = useAdminUIStore((s) => s.density);
  return (
    <div
      className="admin-shell admin-legacy-bridge px-5 py-5 lg:px-6"
      data-theme={dark ? 'dark' : 'light'}
      data-density={density}
    >
      <div className="admin-main">{children}</div>
    </div>
  );
};
