import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Modal,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  Input,
  Checkbox,
  Button,
  Alert,
} from '@heroui/react';
import { Edit3, AlertCircle, Eye, EyeOff } from 'lucide-react';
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
          if (ret?.xtoken && ret?.xuserid) setAuthCookies({ xuserid: String(ret.xuserid), xtoken: String(ret.xtoken), xy_uuid_token: ret.xy_uuid_token ? String(ret.xy_uuid_token) : undefined });
          onClose();
        } else {
          if (!currentPassword) {
            setEditError(t('validation.currentPasswordRequired'));
            return;
          }
          const response = await userInfoApi.changeUserInfo({ change_type: 'password', old_password: btoa(currentPassword), password: btoa(newPassword) });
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

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} placement={isMobile ? 'bottom' : 'center'} size="2xl" scrollBehavior="inside" classNames={isMobile ? { base: 'm-0 max-h-[100dvh] h-[100dvh] rounded-none', body: 'px-3 pb-6', footer: 'sticky bottom-0 border-t border-divider bg-content1 pb-[max(1rem,env(safe-area-inset-bottom))]' } : undefined}>
      <ModalContent>
        <ModalHeader className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Edit3 size={20} className="text-primary" />
            <span>{modalTitle}</span>
          </div>
        </ModalHeader>
        <ModalBody className="overflow-x-hidden px-3 sm:px-6">
          <div>
            {activeTab === 'username' && <div>
              <div className="space-y-4 mt-4">
                <div>
                  <label className="block text-sm font-medium text-default-700 mb-2">{t('edit.username.current')}</label>
                  <Input value={userInfo?.username || ''} isReadOnly variant="flat" className="bg-default-100" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-default-700 mb-2">
                    {t('edit.username.new')} <span className="text-danger">*</span>
                  </label>
                  <Input
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    placeholder={t('edit.username.placeholder')}
                    variant="bordered"
                    isInvalid={!!editError && !newUsername.trim()}
                  />
                </div>
              </div>
            </div>}

            {activeTab === 'email' && <div>
              <div className="space-y-4 mt-4">
                <div>
                  <label className="block text-sm font-medium text-default-700 mb-2">{t('edit.email.current')}</label>
                  <Input value={userInfo?.email || ''} isReadOnly variant="flat" className="bg-default-100" />
                  {userInfo?.email && !userInfo.email.endsWith('@default.com') && (
                    <p className="text-xs text-warning mt-1">{t('edit.email.notEditable')}</p>
                  )}
                </div>
                {userInfo?.email?.endsWith('@default.com') ? <>
                  <div>
                    <label className="block text-sm font-medium text-default-700 mb-2">{t('edit.email.new')} <span className="text-danger">*</span></label>
                    <div className="flex gap-2">
                      <Input value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder={t('edit.email.placeholder')} variant="bordered" isInvalid={!!editError && !newEmail.trim()} className="flex-1" type="email" />
                      <Button color="primary" size="sm" isLoading={emailCodeSending} isDisabled={sendCodeDisabled} onPress={sendEmailCodeAction}>{countdown > 0 ? t('countdown', { seconds: countdown }) : t('actions.sendCode')}</Button>
                    </div>
                    {emailCodeSent && <p className="text-xs text-success mt-1">{t('edit.email.codeSent')}</p>}
                  </div>
                </> : <Alert color="default" variant="flat" title={t('edit.email.cannotEditTitle')} description={t('edit.email.cannotEditDesc')} />}
                {userInfo?.email?.endsWith('@default.com') && <>
                  <div>
                    <label className="block text-sm font-medium text-default-700 mb-2">{t('edit.email.codeLabel')} <span className="text-danger">*</span></label>
                    <Input value={emailCode} onChange={(e) => { const value = e.target.value; if (value === '' || /^\d+$/.test(value)) setEmailCode(value); }} placeholder={t('edit.codePlaceholder')} variant="bordered" type="text" inputMode="numeric" isInvalid={!!editError && !emailCode.trim()} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-default-700 mb-2">{t('edit.email.optionalPassword')}</label>
                    <Input value={bindPassword} onChange={(e) => setBindPassword(e.target.value)} placeholder={t('edit.email.passwordPlaceholder')} variant="bordered" type={showBindPassword ? 'text' : 'password'} endContent={<button className="focus:outline-none" type="button" onClick={() => setShowBindPassword(!showBindPassword)}>{showBindPassword ? <EyeOff size={16} className="text-default-400" /> : <Eye size={16} className="text-default-400" />}</button>} />
                    <p className="text-xs text-default-400 mt-1">{t('edit.email.passwordHint')}</p>
                  </div>
                </>}
              </div>
            </div>}

            {activeTab === 'password' && <div>
              <div className="space-y-4 mt-4">
                <div className="flex items-center justify-between gap-3"><p className="text-sm text-default-600">{useEmailReset ? t('edit.password.emailModeHint') : t('edit.password.currentModeHint')}</p><Button size="sm" variant="light" onPress={() => { setUseEmailReset(!useEmailReset); setEditError(''); }}>{useEmailReset ? t('edit.password.useCurrent') : t('edit.password.useEmail')}</Button></div>
                {!useEmailReset && <Input label={t('edit.password.current')} value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} type={showCurrentPassword ? 'text' : 'password'} endContent={<button className="focus:outline-none" type="button" onClick={() => setShowCurrentPassword(!showCurrentPassword)}>{showCurrentPassword ? <EyeOff size={16} className="text-default-400" /> : <Eye size={16} className="text-default-400" />}</button>} />}
                {useEmailReset && <>
                  {userInfo?.email?.endsWith('@default.com') && <Alert color="warning" title={t('edit.password.bindRealTitle')} description={t('edit.password.bindRealDesc')} />}
                  <div className="flex gap-2"><Input label={t('edit.email.codeLabel')} value={pwdEmailCode} onValueChange={setPwdEmailCode} placeholder={t('edit.codePlaceholder')} /><Button color="primary" variant="flat" isLoading={pwdCodeSending} isDisabled={sendPwdCodeDisabled} onPress={sendPwdResetCode}>{pwdCountdown > 0 ? t('countdown', { seconds: pwdCountdown }) : t('actions.sendCode')}</Button></div>
                  {pwdCodeSent && <p className="text-xs text-success">{t('edit.password.codeSent')}</p>}
                </>}
                <Input label={t('edit.password.new')} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder={t('edit.password.placeholder')} type={showNewPassword ? 'text' : 'password'} endContent={<button className="focus:outline-none" type="button" onClick={() => setShowNewPassword(!showNewPassword)}>{showNewPassword ? <EyeOff size={16} className="text-default-400" /> : <Eye size={16} className="text-default-400" />}</button>} />
                <Input label={t('edit.password.confirm')} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} type={showConfirmPassword ? 'text' : 'password'} endContent={<button className="focus:outline-none" type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)}>{showConfirmPassword ? <EyeOff size={16} className="text-default-400" /> : <Eye size={16} className="text-default-400" />}</button>} />
              </div>
            </div>}

            {(showPaymentTab || showBillingTab) && (
              <>
            {showPaymentTab && activeTab === 'payment_info' && <div>
              <div className="space-y-4 mt-4">
                <div className="p-3 bg-primary/10 border border-primary/20 rounded-lg">
                  <p className="text-sm text-primary">{t('edit.payment.infoTitle')}</p>
                  <p className="text-xs text-default-500 mt-1">{t('edit.payment.infoDesc')}</p>
                </div>
                {userInfo?.preferences?.payment_info && (
                  <div className="p-3 bg-success/10 border border-success/20 rounded-lg">
                    <p className="text-xs text-success">{t('edit.payment.currentSet')}</p>
                    <p className="text-xs text-default-500 mt-1">
                      {t('edit.payment.realNameLine', { name: userInfo.preferences.payment_info.real_name })}
                    </p>
                    <p className="text-xs text-default-500">
                      {t('edit.payment.accountLine', { account: userInfo.preferences.payment_info.account })}
                    </p>
                  </div>
                )}
                <div>
                  <label className="block text-sm font-medium text-default-700 mb-2">
                    {t('edit.payment.realName')} <span className="text-danger">*</span>
                  </label>
                  <Input
                    value={realName}
                    onChange={(e) => setRealName(e.target.value)}
                    placeholder={t('edit.payment.realNamePlaceholder')}
                    variant="bordered"
                    isInvalid={!!editError && !realName.trim()}
                  />
                  <p className="text-xs text-default-400 mt-1">{t('edit.payment.realNameHint')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-default-700 mb-2">
                    {t('edit.payment.account')} <span className="text-danger">*</span>
                  </label>
                  <Input
                    value={paymentAccount}
                    onChange={(e) => setPaymentAccount(e.target.value)}
                    placeholder={t('edit.payment.accountPlaceholder')}
                    variant="bordered"
                    isInvalid={!!editError && !paymentAccount.trim()}
                  />
                  <p className="text-xs text-default-400 mt-1">
                    {t('edit.payment.accountHint')}
                  </p>
                </div>
                <div className="p-3 bg-warning/10 border border-warning/20 rounded-lg">
                  <p className="text-xs text-warning">{t('edit.payment.warning')}</p>
                </div>
              </div>
            </div>}
            {showBillingTab && activeTab === 'billing_profile' && <div>
              <div className="space-y-4 mt-4">
                <Alert
                  color="danger"
                  variant="solid"
                  title={t('edit.billing.warnTitle')}
                  description={t('edit.billing.warnDesc')}
                  classNames={{ title: 'font-bold text-base', description: 'text-sm font-medium' }}
                />
                {userInfo?.preferences?.billing_profile ? (
                  <Alert
                    color="warning"
                    variant="flat"
                    title={t('edit.billing.editTitle')}
                    description={t('edit.billing.editDesc')}
                  />
                ) : (
                  <Alert color="primary" variant="flat" title={t('edit.billing.setupTitle')} description={t('edit.billing.setupDesc')} />
                )}
                <Input
                  label={t('edit.billing.titleLabel')}
                  value={billingTitle}
                  onChange={(event) => setBillingTitle(event.target.value)}
                  placeholder={t('edit.billing.titlePlaceholder')}
                  variant="bordered"
                  isRequired
                />
                <Input
                  label={t('edit.billing.taxLabel')}
                  value={billingTaxNumber}
                  onChange={(event) => setBillingTaxNumber(event.target.value.toUpperCase())}
                  placeholder={t('edit.billing.taxPlaceholder')}
                  variant="bordered"
                  isRequired
                />
                <Checkbox isSelected={billingConfirmed} onValueChange={setBillingConfirmed}>
                  {t('edit.billing.confirmCheckbox')}
                </Checkbox>
              </div>
            </div>}
              </>
            )}
          </div>

          {editError && (
            <div className="p-3 bg-danger/10 border border-danger/20 rounded-lg mt-4">
              <div className="flex items-start gap-2">
                <AlertCircle size={16} className="text-danger flex-shrink-0 mt-0.5" />
                <p className="text-sm text-danger">{editError}</p>
              </div>
            </div>
          )}
        </ModalBody>
        <ModalFooter>
          <Button variant="light" onPress={onClose} isDisabled={editLoading}>
            {t('actions.cancel')}
          </Button>
          <Button color="primary" onPress={() => void handleSubmit()} isDisabled={isSubmitDisabled} isLoading={editLoading}>
            {t('actions.save')}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
      <Modal isOpen={specialTaxWarningOpen} onClose={() => setSpecialTaxWarningOpen(false)} placement="center" size="md">
        <ModalContent>
          {(onCloseWarning) => (
            <>
              <ModalHeader>{t('edit.specialTax.title')}</ModalHeader>
              <ModalBody>
                <Alert
                  color="warning"
                  variant="flat"
                  title={t('edit.specialTax.message')}
                />
              </ModalBody>
              <ModalFooter>
                <Button variant="light" onPress={onCloseWarning}>{t('edit.specialTax.back')}</Button>
                <Button color="primary" onPress={() => { onCloseWarning(); void handleSubmit(true); }}>{t('edit.specialTax.confirm')}</Button>
              </ModalFooter>
            </>
          )}
        </ModalContent>
      </Modal>
    </>
   );
};
