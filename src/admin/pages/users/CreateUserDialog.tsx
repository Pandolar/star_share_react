import React, { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import adminApiService from '../../../services/adminApi';
import type { CreateUserRequest } from '../../../types/admin';
import { FormField } from '../../components';
import {
  adminToast,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '../../ui';

const createUserSchema = z.object({
  email: z.string().trim().min(1, '请输入用户邮箱').email('邮箱格式不正确'),
  password: z.string().min(6, '密码至少需要 6 位'),
  username: z.string().trim().optional(),
  status: z.union([z.literal('1'), z.literal('0')]),
  remarks: z.string().optional(),
});

type CreateUserFormValues = z.infer<typeof createUserSchema>;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => Promise<void> | void;
}

export const CreateUserDialog: React.FC<Props> = ({ open, onOpenChange, onCreated }) => {
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateUserFormValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { email: '', password: '', username: '', status: '1', remarks: '' },
  });

  useEffect(() => {
    if (!open) reset();
  }, [open, reset]);

  const onSubmit = async (values: CreateUserFormValues) => {
    try {
      const payload: CreateUserRequest = {
        email: values.email,
        password: values.password,
        username: values.username || undefined,
        status: Number(values.status) as 0 | 1,
        remarks: values.remarks?.trim() || undefined,
      };
      const resp = await adminApiService.createUser(payload);
      if (resp.code === 20000) {
        adminToast.success('创建用户成功');
        onOpenChange(false);
        await onCreated();
      } else {
        adminToast.error(resp.msg || '创建用户失败');
      }
    } catch {
      adminToast.error('创建用户失败');
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !isSubmitting && onOpenChange(next)}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>添加用户</DialogTitle>
          <DialogDescription>创建新的平台用户账号，创建后可立即登录或分配套餐。</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} noValidate>
          <DialogBody className="space-y-4">
            <FormField htmlFor="create-email" label="邮箱" required error={errors.email?.message}>
              <Input
                id="create-email"
                type="email"
                placeholder="请输入用户邮箱"
                {...register('email')}
              />
            </FormField>

            <FormField htmlFor="create-password" label="密码" required error={errors.password?.message}>
              <Input
                id="create-password"
                masked
                placeholder="至少 6 位初始密码"
                {...register('password')}
              />
            </FormField>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField htmlFor="create-username" label="用户名" error={errors.username?.message}>
                <Input
                  id="create-username"
                  placeholder="可选"
                  {...register('username')}
                />
              </FormField>

              <FormField label="账号状态">
                <Controller
                  control={control}
                  name="status"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger aria-label="账号状态">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">正常</SelectItem>
                        <SelectItem value="0">禁用</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </FormField>
            </div>

            <FormField htmlFor="create-remarks" label="内部备注">
              <Textarea
                id="create-remarks"
                rows={3}
                placeholder="请输入备注信息（可选）"
                {...register('remarks')}
              />
            </FormField>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" disabled={isSubmitting} onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" variant="primary" loading={isSubmitting}>
              创建用户
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
