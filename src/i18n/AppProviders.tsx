import React, { useEffect, useState } from 'react';
import { HeroUIProvider, ToastProvider } from '@heroui/react';
import i18n from './index';

/** 界面语言切换时同步 HeroUI 的 locale（日期选择等内置文案）。 */
const AppProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [locale, setLocale] = useState(i18n.language);
  useEffect(() => {
    const sync = (lng: string) => setLocale(lng);
    i18n.on('languageChanged', sync);
    return () => { i18n.off('languageChanged', sync); };
  }, []);
  return (
    <HeroUIProvider locale={locale}>
      <ToastProvider placement="top-right" maxVisibleToasts={4} />
      {children}
    </HeroUIProvider>
  );
};

export default AppProviders;
