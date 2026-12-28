import React from 'react';
import { Button } from '@heroui/react';
import { useTranslation } from 'react-i18next';
import { LOCALES, setLocale, type Locale } from './index';

/** 中文 / English 切换；按钮文字固定不翻译。 */
const LocaleSwitch: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { t, i18n } = useTranslation();
  const current = i18n.language as Locale;
  return (
    <div className={`inline-flex items-center gap-1 ${className}`} role="group" aria-label={t('language.switch')}>
      {LOCALES.map((locale) => {
        const active = current === locale;
        return (
          <Button
            key={locale}
            size="sm"
            variant={active ? 'flat' : 'light'}
            color={active ? 'primary' : 'default'}
            className="min-w-0 px-2 text-xs"
            aria-pressed={active}
            aria-label={t(locale === 'zh-CN' ? 'language.zh' : 'language.en')}
            onPress={() => { if (!active) void setLocale(locale); }}
          >
            {locale === 'zh-CN' ? '中文' : 'English'}
          </Button>
        );
      })}
    </div>
  );
};

export default LocaleSwitch;
