import React from 'react';
import { Trans, useTranslation } from 'react-i18next';
import '../admin/styles/admin.css';
import { Checkbox } from '../admin/ui';
import { useWhiteLabel } from '../contexts/WhiteLabelContext';

interface UserAgreementConsentProps {
  isSelected: boolean;
  onValueChange: (selected: boolean) => void;
  className?: string;
}

export const useUserAgreementRequirement = () => {
  const { loading, userAgreementUrl } = useWhiteLabel();
  const isVisible = !loading && Boolean(userAgreementUrl);
  return {
    isVisible,
    isRequired: loading || isVisible,
    userAgreementUrl,
  };
};

export const UserAgreementConsent: React.FC<UserAgreementConsentProps> = ({
  isSelected,
  onValueChange,
  className = '',
}) => {
  const { t } = useTranslation('auth');
  const { isVisible, userAgreementUrl } = useUserAgreementRequirement();
  if (!isVisible) return null;

  return (
    <div
      data-admin-v2-portal=""
      className={`inline-flex items-center gap-2 text-[13px] leading-5 text-[var(--a-fg-muted)] ${className}`}
    >
      <Checkbox
        checked={isSelected}
        onCheckedChange={(checked) => onValueChange(checked === true)}
        aria-label={t('agreement.checkboxLabel')}
        className="shrink-0"
      />
      <span>
        <Trans
          i18nKey="agreement.text"
          ns="auth"
          components={{
            a: (
              <a
                href={userAgreementUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="font-medium text-[var(--a-primary-text)] hover:underline underline-offset-2"
              >
                《用户协议》
              </a>
            ),
          }}
        />
      </span>
    </div>
  );
};
