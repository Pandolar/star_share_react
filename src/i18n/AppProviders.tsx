import React, { useEffect } from 'react';
import i18n from './index';

/** 界面语言切换时同步文档 lang 属性。 */
const AppProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  useEffect(() => {
    const sync = (lng: string) => {
      if (typeof document !== 'undefined' && lng) {
        document.documentElement.lang = lng;
      }
    };
    sync(i18n.language);
    i18n.on('languageChanged', sync);
    return () => {
      i18n.off('languageChanged', sync);
    };
  }, []);
  return <>{children}</>;
};

export default AppProviders;
