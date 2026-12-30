import React from 'react';
import { Checkbox } from '@heroui/react';
import { Trans, useTranslation } from 'react-i18next';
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
    <div className={`inline-flex items-center gap-2 text-[13px] leading-5 text-neutral-600 ${className}`}>
      <Checkbox
        size="sm"
        isSelected={isSelected}
        onValueChange={onValueChange}
        aria-label={t('agreement.checkboxLabel')}
        classNames={{ base: '!m-0 shrink-0 p-0', wrapper: 'm-0', label: 'hidden' }}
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
                className="font-medium text-primary hover:underline underline-offset-2"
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
