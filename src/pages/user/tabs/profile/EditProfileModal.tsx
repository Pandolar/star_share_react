import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Edit3, Eye, EyeOff } from 'lucide-react';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FieldLabel,
  Input,
} from '../../../../admin/ui';
import { userInfoApi } from '../../../../services/userApi';
import { sendEmailCode as sendAuthEmailCode, resetPassword } from '../../../../services/authApi';
import { useIsMobile } from '../../../../hooks/useIsMobile';
import { setAuthCookies } from '../../../../utils/cookies';
import type { UserInfo, EditTabKey } from './types';

interface EditProfileModalProps {
  isOpen: boolean;
  initialTab?: EditTabKey;
  showPaymentTab: boolean;
  showBillingTab: boolean;
  userInfo: UserInfo | null;
  onClose: () => void;
  onUserInfoChange: (next: Partial<UserInfo>) => void;
}

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const PHONE_REGEX = /^1[3-9]\d{9}$/;
const EDIT_TITLES: Record<EditTabKey, string> = {
  username: 'edit.titles.username',
  email: 'edit.titles.email',
  password: 'edit.titles.password',
  payment_info: 'edit.titles.payment_info',
  billing_profile: 'edit.titles.billing_profile',
};
const USCC_CHARSET = '0123456789ABCDEFGHJKLMNPQRTUWXY';
const USCC_WEIGHTS = [1, 3, 9, 27, 19, 26, 16, 17, 20, 29, 25, 13, 8, 24, 10, 30, 28];

const isStandardTaxNumber = (taxNumber: string) => {
  if (/^\d{15}$/.test(taxNumber)) return true;
  if (taxNumber.length !== 18 || taxNumber.split('').some((char) => !USCC_CHARSET.includes(char))) return false;
  const total = taxNumber.slice(0, 17).split('').reduce((sum, char, index) => sum + USCC_CHARSET.indexOf(char) * USCC_WEIGHTS[index], 0);
  return taxNumber[17] === USCC_CHARSET[(31 - (total % 31)) % 31];
};
const useCountdown = () => {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (value <= 0) return;
    const t = setTimeout(() => setValue(value - 1), 1000);
    return () => clearTimeout(t);
  }, [value]);
  return [value, setValue] as const;
};

export const EditProfileModal: React.FC<EditProfileModalProps> = ({
  isOpen,
  initialTab = 'username' as EditTabKey,
  userInfo,
  showPaymentTab,
  showBillingTab,
  onClose,
  onUserInfoChange,
}) => {
  const isMobile = useIsMobile();
  const { t } = useTranslation('user-profile');
  const activeTab = initialTab;
  const modalTitle = activeTab === 'email' && userInfo?.email?.endsWith('@default.com')
    ? t('edit.titles.bindEmail')
    : t(EDIT_TITLES[activeTab]);
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState('');

  // 用户名
  const [newUsername, setNewUsername] = useState('');

  // 邮箱
  const [newEmail, setNewEmail] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [emailCodeSent, setEmailCodeSent] = useState(false);
  const [emailCodeSending, setEmailCodeSending] = useState(false);
  const [countdown, setCountdown] = useCountdown();
  const [bindPassword, setBindPassword] = useState('');
  const [showBindPassword, setShowBindPassword] = useState(false);

  // 密码
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [pwdEmailCode, setPwdEmailCode] = useState('');
  const [pwdCodeSent, setPwdCodeSent] = useState(false);
  const [pwdCodeSending, setPwdCodeSending] = useState(false);
  const [pwdCountdown, setPwdCountdown] = useCountdown();
  const [useEmailReset, setUseEmailReset] = useState(false);

  // 收款方式
  const [realName, setRealName] = useState('');
  const [paymentAccount, setPaymentAccount] = useState('');

  // 开票主体
  const [billingTitle, setBillingTitle] = useState('');
  const [billingTaxNumber, setBillingTaxNumber] = useState('');
  const [billingConfirmed, setBillingConfirmed] = useState(false);
  const [specialTaxWarningOpen, setSpecialTaxWarningOpen] = useState(false);

  // Modal 打开时，初始化字段
  useEffect(() => {
    if (!isOpen) return;
    setEditError('');
    setNewUsername(userInfo?.username || '');
    setNewEmail(userInfo?.email || '');
    setEmailCode('');
    setEmailCodeSent(false);
    setCountdown(0);
    setBindPassword('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwdEmailCode('');
    setPwdCodeSent(false);
    setPwdCountdown(0);
    setUseEmailReset(false);
    setRealName(userInfo?.preferences?.payment_info?.real_name || '');
    setPaymentAccount(userInfo?.preferences?.payment_info?.account || '');
    setBillingTitle(userInfo?.preferences?.billing_profile?.title || '');
    setBillingTaxNumber(userInfo?.preferences?.billing_profile?.tax_number || '');
    setBillingConfirmed(false);
    setSpecialTaxWarningOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialTab]);

  const sendEmailCodeAction = async () => {
    setEditError('');
    if (!newEmail.trim()) {
      setEditError(t('validation.emailRequired'));
      return;
    }
    if (!EMAIL_REGEX.test(newEmail.trim())) {
      setEditError(t('validation.emailInvalid'));
      return;
    }
    setEmailCodeSending(true);
    try {
      const response = await userInfoApi.sendEmailCode(newEmail.trim());
      if (response.code === 20000) {
        setEmailCodeSent(true);
        setCountdown(60);
      } else {
        setEditError(response.msg || t('validation.sendCodeFailedRetry'));
      }
    } catch (err) {
      setEditError(err instanceof Error ? err.message : t('validation.sendCodeFailedNetwork'));
    } finally {
      setEmailCodeSending(false);
    }
  };

  const sendPwdResetCode = async () => {
    if (!userInfo?.email || userInfo.email.endsWith('@default.com')) {
      setEditError(t('validation.bindEmailBeforeReset'));
      return;
    }
    setPwdCodeSending(true);
    setEditError('');
    try {
      await sendAuthEmailCode(userInfo.email, 'back_password');
      setPwdCodeSent(true);
      setPwdCountdown(60);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : t('validation.sendCodeFailed'));
    } finally {
      setPwdCodeSending(false);
    }
  };

  const handleSubmit = async (allowSpecialTaxNumber = false) => {
    setEditLoading(true);
    setEditError('');
    try {
      if (activeTab === 'username') {
        if (!newUsername.trim()) {
          setEditError(t('validation.usernameRequired'));
          return;
        }
        const response = await userInfoApi.changeUserInfo({
          change_type: 'username',
          username: newUsername.trim(),
        });
        if (response.code === 20000) {
          onUserInfoChange({ username: newUsername.trim() });
          onClose();
        } else {
          setEditError(response.msg || t('validation.changeUsernameFailed'));
        }
      } else if (activeTab === 'email') {
        if (!userInfo?.email.endsWith('@default.com')) {
          setEditError(t('validation.emailNotDefault'));
          return;
        }
        if (!newEmail.trim()) {
          setEditError(t('validation.emailRequired'));
          return;
        }
        if (!EMAIL_REGEX.test(newEmail.trim())) {
          setEditError(t('validation.emailInvalid'));
          return;
        }
        if (!emailCode.trim()) {
          setEditError(t('validation.emailCodeRequired'));
          return;
        }
        if (!/^\d+$/.test(emailCode.trim())) {
          setEditError(t('validation.codeNumeric'));
          return;
        }
        if (bindPassword && bindPassword.trim().length > 0 && bindPassword.trim().length < 8) {
          setEditError(t('validation.passwordMin8'));
          return;
        }
        const payload: any = {
          change_type: 'email',
          email: newEmail.trim(),
          email_code: emailCode.trim(),
        };
        if (bindPassword && bindPassword.trim()) {
          payload.password = btoa(bindPassword.trim());
        }
        const response = await userInfoApi.changeUserInfo(payload);
        if (response.code === 20000) {
          onUserInfoChange({ email: newEmail.trim() });
          onClose();
        } else {
          setEditError(response.msg || t('validation.changeEmailFailed'));
        }
      } else if (activeTab === 'password') {
        if (!newPassword.trim() || newPassword.trim().length < 8) {
          setEditError(t('validation.newPasswordMin8'));
          return;
        }
        if (newPassword !== confirmPassword) {
          setEditError(t('validation.passwordMismatch'));
          return;
        }
        if (useEmailReset) {
          if (!userInfo?.email || userInfo.email.endsWith('@default.com')) {
            setEditError(t('validation.bindRealEmailForReset'));
            return;
          }
          if (!/^\d+$/.test(pwdEmailCode.trim())) {
            setEditError(t('validation.numericEmailCode'));
            return;
          }
          const ret: any = await resetPassword(userInfo.email, pwdEmailCode.trim(), newPassword.trim());
          if (ret?.xtoken && ret?.xuserid) {
            setAuthCookies({
              xuserid: String(ret.xuserid),
              xtoken: String(ret.xtoken),
              xy_uuid_token: ret.xy_uuid_token ? String(ret.xy_uuid_token) : undefined,
            });
          }
          onClose();
        } else {
          if (!currentPassword) {
            setEditError(t('validation.currentPasswordRequired'));
            return;
          }
          const response = await userInfoApi.changeUserInfo({
            change_type: 'password',
            old_password: btoa(currentPassword),
            password: btoa(newPassword),
          });
          if (response.code === 20000) onClose();
          else setEditError(response.msg || t('validation.changePasswordFailed'));
        }
      } else if (activeTab === 'payment_info') {
        if (!realName.trim()) {
          setEditError(t('validation.realNameRequired'));
          return;
        }
        if (!paymentAccount.trim()) {
          setEditError(t('validation.accountRequired'));
          return;
        }
        // 验证账号格式：必须是手机号或邮箱
        const isPhone = PHONE_REGEX.test(paymentAccount.trim());
        const isEmail = EMAIL_REGEX.test(paymentAccount.trim());
        if (!isPhone && !isEmail) {
          setEditError(t('validation.accountInvalid'));
          return;
        }
        const response = await userInfoApi.changeUserInfo({
          change_type: 'payment_info',
          payment_info: {
            real_name: realName.trim(),
            account: paymentAccount.trim(),
          },
        });
        if (response.code === 20000) {
          const updatedPreferences = {
            ...userInfo?.preferences,
            payment_info: {
              type: 'alipay',
              real_name: realName.trim(),
              account: paymentAccount.trim(),
            },
          };
          onUserInfoChange({ preferences: updatedPreferences });
          onClose();
        } else {
          setEditError(response.msg || t('validation.changePaymentFailed'));
        }
      } else if (activeTab === 'billing_profile') {
        if (billingTitle.trim().length < 2) {
          setEditError(t('validation.billingTitleRequired'));
          return;
        }
        const normalizedTaxNumber = billingTaxNumber.replace(/\s+/g, '').toUpperCase();
        if (!normalizedTaxNumber) {
          setEditError(t('validation.taxNumberRequired'));
          return;
        }
        if (!allowSpecialTaxNumber && !isStandardTaxNumber(normalizedTaxNumber)) {
          setSpecialTaxWarningOpen(true);
          return;
        }
        if (!billingConfirmed) {
          setEditError(t('validation.billingConfirmRequired'));
          return;
        }
        const response = await userInfoApi.changeUserInfo({
          change_type: 'billing_profile',
          billing_profile: {
            title: billingTitle.trim(),
            tax_number: normalizedTaxNumber,
            confirmed: true,
          },
        });
        if (response.code === 20000) {
          onUserInfoChange({
            preferences: {
              ...userInfo?.preferences,
              billing_profile: { title: billingTitle.trim(), tax_number: normalizedTaxNumber },
            },
          });
          onClose();
        } else {
          setEditError(response.msg || t('validation.saveBillingFailed'));
        }
      }
    } catch (err) {
      setEditError(err instanceof Error ? err.message : t('validation.operationFailed'));
    } finally {
      setEditLoading(false);
    }
  };

  const isSubmitDisabled = editLoading || (
    activeTab === 'username'
      ? !newUsername.trim()
      : activeTab === 'email'
        ? (!userInfo?.email.endsWith('@default.com') || !newEmail.trim() || !emailCode.trim())
        : activeTab === 'password'
          ? (!newPassword.trim() || !confirmPassword.trim() || (!useEmailReset && !currentPassword) || (useEmailReset && !pwdEmailCode.trim()))
          : activeTab === 'billing_profile'
            ? (!billingTitle.trim() || !billingTaxNumber.trim() || !billingConfirmed)
            : (!realName.trim() || !paymentAccount.trim())
  );

  const sendCodeDisabled = emailCodeSending || countdown > 0 || !newEmail.trim() || Boolean(userInfo?.email && !userInfo.email.endsWith('@default.com'));
  const sendPwdCodeDisabled = pwdCodeSending || pwdCountdown > 0 || !userInfo?.email || userInfo.email.endsWith('@default.com');

  const renderPasswordToggle = (visible: boolean, onToggle: () => void) => (
    <button
      type="button"
      onClick={onToggle}
      aria-label={visible ? 'Hide password' : 'Show password'}
      className="inline-flex items-center justify-center rounded p-1 text-[var(--a-fg-subtle)] transition-colors hover:text-[var(--a-fg)] focus:outline-none"
    >
      {visible ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
    </button>
  );

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
        <DialogContent size={isMobile ? 'full' : 'lg'}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Edit3 size={18} className="text-[var(--a-primary-text)]" aria-hidden="true" />
              <span>{modalTitle}</span>
            </DialogTitle>
          </DialogHeader>
          <DialogBody className={isMobile ? 'overflow-x-hidden px-4 pb-6' : 'overflow-x-hidden'}>
            <div>
              {activeTab === 'username' && (
                <div className="space-y-4">
                  <div>
                    <FieldLabel>{t('edit.username.current')}</FieldLabel>
                    <Input
                      value={userInfo?.username || ''}
                      readOnly
                      autoComplete="off"
                      className="bg-[var(--a-surface-subtle)] text-[var(--a-fg-muted)]"
                    />
                  </div>
                  <div>
                    <FieldLabel required>{t('edit.username.new')}</FieldLabel>
                    <Input
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                      placeholder={t('edit.username.placeholder')}
                      autoComplete="off"
                      aria-invalid={!!editError && !newUsername.trim()}
                    />
                  </div>
                </div>
              )}

              {activeTab === 'email' && (
                <div className="space-y-4">
                  <div>
                    <FieldLabel>{t('edit.email.current')}</FieldLabel>
                    <Input
                      value={userInfo?.email || ''}
                      readOnly
                      autoComplete="off"
                      className="bg-[var(--a-surface-subtle)] text-[var(--a-fg-muted)]"
                    />
                    {userInfo?.email && !userInfo.email.endsWith('@default.com') && (
                      <p className="mt-1 text-xs text-[var(--a-warning)]">{t('edit.email.notEditable')}</p>
                    )}
                  </div>
                  {userInfo?.email?.endsWith('@default.com') ? (
                    <>
                      <div>
                        <FieldLabel required>{t('edit.email.new')}</FieldLabel>
                        <div className="flex items-center gap-2">
                          <Input
                            value={newEmail}
                            onChange={(e) => setNewEmail(e.target.value)}
                            placeholder={t('edit.email.placeholder')}
                            aria-invalid={!!editError && !newEmail.trim()}
                            className="flex-1"
                            type="email"
                            autoComplete="off"
                          />
                          <Button
                            variant="primary"
                            size="sm"
                            loading={emailCodeSending}
                            disabled={sendCodeDisabled}
                            onClick={sendEmailCodeAction}
                          >
                            {countdown > 0 ? t('countdown', { seconds: countdown }) : t('actions.sendCode')}
                          </Button>
                        </div>
                        {emailCodeSent && (
                          <p className="mt-1 text-xs text-[var(--a-success)]">{t('edit.email.codeSent')}</p>
                        )}
                      </div>
                      <div>
                        <FieldLabel required>{t('edit.email.codeLabel')}</FieldLabel>
                        <Input
                          value={emailCode}
                          onChange={(e) => {
                            const value = e.target.value;
                            if (value === '' || /^\d+$/.test(value)) setEmailCode(value);
                          }}
                          placeholder={t('edit.codePlaceholder')}
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          aria-invalid={!!editError && !emailCode.trim()}
                        />
                      </div>
                      <div>
                        <FieldLabel>{t('edit.email.optionalPassword')}</FieldLabel>
                        <Input
                          value={bindPassword}
                          onChange={(e) => setBindPassword(e.target.value)}
                          placeholder={t('edit.email.passwordPlaceholder')}
                          type={showBindPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          endIcon={renderPasswordToggle(showBindPassword, () => setShowBindPassword(!showBindPassword))}
                        />
                        <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">{t('edit.email.passwordHint')}</p>
                      </div>
                    </>
                  ) : (
                    <Alert tone="info" title={t('edit.email.cannotEditTitle')}>
                      {t('edit.email.cannotEditDesc')}
                    </Alert>
                  )}
                </div>
              )}

              {activeTab === 'password' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm text-[var(--a-fg-muted)]">
                      {useEmailReset ? t('edit.password.emailModeHint') : t('edit.password.currentModeHint')}
                    </p>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setUseEmailReset(!useEmailReset);
                        setEditError('');
                      }}
                    >
                      {useEmailReset ? t('edit.password.useCurrent') : t('edit.password.useEmail')}
                    </Button>
                  </div>
                  {!useEmailReset && (
                    <div>
                      <FieldLabel>{t('edit.password.current')}</FieldLabel>
                      <Input
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        type={showCurrentPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        endIcon={renderPasswordToggle(showCurrentPassword, () => setShowCurrentPassword(!showCurrentPassword))}
                      />
                    </div>
                  )}
                  {useEmailReset && (
                    <>
                      {userInfo?.email?.endsWith('@default.com') && (
                        <Alert tone="warning" title={t('edit.password.bindRealTitle')}>
                          {t('edit.password.bindRealDesc')}
                        </Alert>
                      )}
                      <div>
                        <FieldLabel>{t('edit.email.codeLabel')}</FieldLabel>
                        <div className="flex items-center gap-2">
                          <Input
                            value={pwdEmailCode}
                            onChange={(e) => setPwdEmailCode(e.target.value)}
                            placeholder={t('edit.codePlaceholder')}
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            className="flex-1"
                          />
                          <Button
                            variant="secondary"
                            size="sm"
                            loading={pwdCodeSending}
                            disabled={sendPwdCodeDisabled}
                            onClick={sendPwdResetCode}
                          >
                            {pwdCountdown > 0 ? t('countdown', { seconds: pwdCountdown }) : t('actions.sendCode')}
                          </Button>
                        </div>
                        {pwdCodeSent && (
                          <p className="mt-1 text-xs text-[var(--a-success)]">{t('edit.password.codeSent')}</p>
                        )}
                      </div>
                    </>
                  )}
                  <div>
                    <FieldLabel>{t('edit.password.new')}</FieldLabel>
                    <Input
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder={t('edit.password.placeholder')}
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      endIcon={renderPasswordToggle(showNewPassword, () => setShowNewPassword(!showNewPassword))}
                    />
                  </div>
                  <div>
                    <FieldLabel>{t('edit.password.confirm')}</FieldLabel>
                    <Input
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      endIcon={renderPasswordToggle(showConfirmPassword, () => setShowConfirmPassword(!showConfirmPassword))}
                    />
                  </div>
                </div>
              )}

              {(showPaymentTab || showBillingTab) && (
                <>
                  {showPaymentTab && activeTab === 'payment_info' && (
                    <div className="space-y-4">
                      <Alert tone="info" title={t('edit.payment.infoTitle')}>
                        {t('edit.payment.infoDesc')}
                      </Alert>
                      {userInfo?.preferences?.payment_info && (
                        <Alert tone="success" title={t('edit.payment.currentSet')}>
                          <p className="text-xs">
                            {t('edit.payment.realNameLine', { name: userInfo.preferences.payment_info.real_name })}
                          </p>
                          <p className="text-xs">
                            {t('edit.payment.accountLine', { account: userInfo.preferences.payment_info.account })}
                          </p>
                        </Alert>
                      )}
                      <div>
                        <FieldLabel required>{t('edit.payment.realName')}</FieldLabel>
                        <Input
                          value={realName}
                          onChange={(e) => setRealName(e.target.value)}
                          placeholder={t('edit.payment.realNamePlaceholder')}
                          autoComplete="off"
                          aria-invalid={!!editError && !realName.trim()}
                        />
                        <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">{t('edit.payment.realNameHint')}</p>
                      </div>
                      <div>
                        <FieldLabel required>{t('edit.payment.account')}</FieldLabel>
                        <Input
                          value={paymentAccount}
                          onChange={(e) => setPaymentAccount(e.target.value)}
                          placeholder={t('edit.payment.accountPlaceholder')}
                          autoComplete="off"
                          aria-invalid={!!editError && !paymentAccount.trim()}
                        />
                        <p className="mt-1 text-xs text-[var(--a-fg-subtle)]">
                          {t('edit.payment.accountHint')}
                        </p>
                      </div>
                      <Alert tone="warning">
                        <span className="text-xs text-[var(--a-warning)]">{t('edit.payment.warning')}</span>
                      </Alert>
                    </div>
                  )}

                  {showBillingTab && activeTab === 'billing_profile' && (
                    <div className="space-y-4">
                      <Alert tone="danger" title={t('edit.billing.warnTitle')}>
                        <span className="font-medium text-[var(--a-danger)]">{t('edit.billing.warnDesc')}</span>
                      </Alert>
                      {userInfo?.preferences?.billing_profile ? (
                        <Alert tone="warning" title={t('edit.billing.editTitle')}>
                          {t('edit.billing.editDesc')}
                        </Alert>
                      ) : (
                        <Alert tone="info" title={t('edit.billing.setupTitle')}>
                          {t('edit.billing.setupDesc')}
                        </Alert>
                      )}
                      <div>
                        <FieldLabel required>{t('edit.billing.titleLabel')}</FieldLabel>
                        <Input
                          value={billingTitle}
                          onChange={(event) => setBillingTitle(event.target.value)}
                          placeholder={t('edit.billing.titlePlaceholder')}
                          autoComplete="off"
                          required
                        />
                      </div>
                      <div>
                        <FieldLabel required>{t('edit.billing.taxLabel')}</FieldLabel>
                        <Input
                          value={billingTaxNumber}
                          onChange={(event) => setBillingTaxNumber(event.target.value.toUpperCase())}
                          placeholder={t('edit.billing.taxPlaceholder')}
                          autoComplete="off"
                          required
                        />
                      </div>
                      <label className="flex cursor-pointer select-none items-start gap-2.5 text-sm text-[var(--a-fg)]">
                        <Checkbox
                          checked={billingConfirmed}
                          onCheckedChange={(v) => setBillingConfirmed(v === true)}
                          className="mt-0.5"
                        />
                        <span className="leading-snug">{t('edit.billing.confirmCheckbox')}</span>
                      </label>
                    </div>
                  )}
                </>
              )}
            </div>

            {editError && (
              <Alert tone="danger" className="mt-4">
                <span className="text-[var(--a-danger)]">{editError}</span>
              </Alert>
            )}
          </DialogBody>
          <DialogFooter className={isMobile ? 'pb-[max(1rem,env(safe-area-inset-bottom))]' : undefined}>
            <Button variant="ghost" onClick={onClose} disabled={editLoading}>
              {t('actions.cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={() => void handleSubmit()}
              disabled={isSubmitDisabled}
              loading={editLoading}
            >
              {t('actions.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={specialTaxWarningOpen} onOpenChange={setSpecialTaxWarningOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{t('edit.specialTax.title')}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <Alert tone="warning" title={t('edit.specialTax.message')} />
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSpecialTaxWarningOpen(false)}>
              {t('edit.specialTax.back')}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setSpecialTaxWarningOpen(false);
                void handleSubmit(true);
              }}
            >
              {t('edit.specialTax.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
