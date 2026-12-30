import React, { useState } from 'react';
import { KeyRound, Lock } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from '../../admin/ui';
import { FormField } from '../../admin/components';
import distributorApiService from '../../services/distributorApi';
import { showToast } from '../../components/Toast';

const DistributorSecurityPage: React.FC = () => {
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const handleChangePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!oldPassword || !newPassword || !confirmPassword) {
      showToast('请填写完整的密码信息', 'warning');
      return;
    }
    if (newPassword.length < 8) {
      showToast('新密码至少 8 位', 'warning');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('两次输入的新密码不一致', 'warning');
      return;
    }
    setChangingPassword(true);
    try {
      const response = await distributorApiService.changePassword({
        old_password: oldPassword,
        new_password: newPassword,
      });
      if (response.code === 20000) {
        distributorApiService.clearLocalSession('密码已修改，请使用新密码重新登录');
      } else {
        showToast(response.msg || '密码修改失败', 'error');
      }
    } catch (error: unknown) {
      showToast(error instanceof Error ? error.message : '密码修改失败', 'error');
    } finally {
      setChangingPassword(false);
    }
  };

  const confirmMismatch = Boolean(confirmPassword && newPassword !== confirmPassword);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-[21px] font-bold tracking-[-0.015em] text-[var(--a-fg)]">账号安全</h1>
        <p className="mt-1 text-sm text-[var(--a-fg-muted)]">
          定期更换密码保护账号与余额安全。
        </p>
      </header>
      <div className="mx-auto max-w-2xl">
        <Card>
          <CardHeader className="flex-col items-start gap-1">
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[var(--a-warning)]" />
              修改登录密码
            </CardTitle>
            <CardDescription>
              修改成功后当前登录立即失效，需要使用新密码重新登录。
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-4"
              onSubmit={(event) => void handleChangePassword(event)}
            >
              <FormField htmlFor="dist-old-password" label="当前密码" required>
                <Input
                  id="dist-old-password"
                  type="password"
                  value={oldPassword}
                  onChange={(event) => setOldPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                />
              </FormField>

              <FormField
                htmlFor="dist-new-password"
                label="新密码"
                required
                hint="至少 8 位，建议使用字母、数字和符号组合。"
              >
                <Input
                  id="dist-new-password"
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </FormField>

              <FormField
                htmlFor="dist-confirm-password"
                label="确认新密码"
                required
                error={confirmMismatch ? '两次输入的新密码不一致' : undefined}
              >
                <Input
                  id="dist-confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                  aria-invalid={confirmMismatch || undefined}
                  required
                />
              </FormField>

              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={changingPassword}
                className="w-full sm:w-auto"
              >
                {!changingPassword && <Lock className="h-4 w-4" />}
                修改密码并重新登录
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default DistributorSecurityPage;
