import React from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import CustomerServiceEntry from '../chat/CustomerServiceEntry';
import { useWhiteLabel } from '../../contexts/WhiteLabelContext';
import LocaleSwitch from '../../i18n/LocaleSwitch';
import { siteBrand, siteIdentity } from '../../utils/siteBrand';
import selfLogo from '../../assets/logo.png';

interface AuthLayoutProps {
  children: React.ReactNode;
  title: string;
}

const AuthLayout: React.FC<AuthLayoutProps> = ({ children, title }) => {
  const { t } = useTranslation('auth');
  const site = useWhiteLabel();
  if (site.loading) return <div className="min-h-screen bg-background" />;
  if (site.error) return <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background px-4 text-center"><p className="text-default-600">{t('layout.unavailable')}</p><button type="button" className="text-primary underline" onClick={() => window.location.reload()}>{t('layout.reload')}</button></main>;
  const identity = siteIdentity(site);
  const brand = siteBrand(site);
  const logo = identity ? site.logo_url || (identity === 'self' ? selfLogo : '') : '';
  return (
    <div className="relative min-h-screen flex items-center justify-center bg-gray-25 px-4 sm:px-6 lg:px-8">
      <LocaleSwitch className="absolute right-4 top-4" />
      <div className="w-full max-w-md space-y-8">
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="text-center"
        >
          {logo && <img className="mx-auto h-12 w-auto" src={logo} alt={brand || t('layout.logoAlt')} />}
          {identity !== 'self' && brand && <p className="mt-2.5 text-[13.5px] font-medium text-neutral-500">{brand}</p>}
          <h2 className="mt-5 text-center text-[24px] font-bold tracking-[-0.02em] text-neutral-900">
            {title}
          </h2>
        </motion.div>
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, delay: 0.2 }}
          className="bg-white p-8 shadow-soft rounded-2xl space-y-6"
        >
          {children}
        </motion.div>
      </div>

      <CustomerServiceEntry mode="guest" />
    </div>
  );
};

export default AuthLayout;
