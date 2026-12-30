import React from 'react';
import { useTranslation } from 'react-i18next';
import { LOCALES, setLocale, type Locale } from './index';

/** 中文 / English 切换；按钮文字固定不翻译（零 HeroUI）。 */
const LocaleSwitch: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { t, i18n } = useTranslation();
  const current = i18n.language as Locale;
  return (
    <div
      className={`inline-flex items-center gap-0.5 rounded-lg border border-zinc-200/90 bg-zinc-100/80 p-0.5 ${className}`}
      role="group"
      aria-label={t('language.switch')}
    >
      {LOCALES.map((locale) => {
        const active = current === locale;
        return (
          <button
            key={locale}
            type="button"
            className={`inline-flex h-8 min-w-0 items-center justify-center rounded-md px-3 text-[13px] font-medium transition-all ${
              active
                ? 'bg-white text-blue-600 shadow-sm'
                : 'text-zinc-700 hover:text-zinc-950'
            }`}
            aria-pressed={active}
            aria-label={t(locale === 'zh-CN' ? 'language.zh' : 'language.en')}
            onClick={() => {
              if (!active) void setLocale(locale);
            }}
          >
            {locale === 'zh-CN' ? '中文' : 'English'}
          </button>
        );
      })}
    </div>
  );
};

export default LocaleSwitch;
