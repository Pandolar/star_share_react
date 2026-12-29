import React, { useEffect, useState } from 'react';
import { Autocomplete, AutocompleteItem, Button, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Textarea } from '@heroui/react';
import adminApiService from '../../services/adminApi';
import type { User, UserOwnerOption } from '../../types/admin';
import { showToast } from '../../components/Toast';

export function ownershipLabel(user: User) {
  if (user.membership_type === 'released') return '已释放（可跨站登录）';
  if (user.membership_type === 'standard') return '自营';
  if (user.membership_type === 'exclusive' && user.owner_distributor_id) {
    return `${user.owner_distributor_name || '分销商'} #${user.owner_distributor_id}`;
  }
  return '归属未确认';
}

type Props = { user: User; onClose: () => void; onChanged: () => Promise<void> };

export default function UserOwnershipModal({ user, onClose, onChanged }: Props) {
  const [owners, setOwners] = useState<UserOwnerOption[] | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    adminApiService.getUserOwners().then(response => {
      if (!active) return;
      if (response.code !== 20000) setError(response.msg || '无法获取可分配的分销商');
      else setOwners(response.data);
    }).catch(() => { if (active) setError('分销商加载失败，请关闭后重试'); });
    return () => { active = false; };
  }, []);

  const options = (owners ?? []).filter(owner => owner.id !== user.owner_distributor_id).map(owner => ({
    key: String(owner.id),
    label: `${owner.username} #${owner.id} · ${owner.parent_distributor_id ? '二级' : '一级'} · ${owner.hostname}`,
  }));
  if (user.membership_type !== 'standard') options.unshift({ key: 'self', label: '自营' });
  const selected = options.find(option => option.key === target);

  const submit = async () => {
    if (!selected || !reason.trim() || saving || user.membership_version == null) return;
    setSaving(true);
    setError('');
    try {
      const response = await adminApiService.changeUserOwner({
        id: user.id,
        membership_version: user.membership_version,
        owner_distributor_id: selected.key === 'self' ? null : Number(selected.key),
        reason: reason.trim(),
      });
      if (response.code !== 20000) {
        setError(response.msg || '修改归属失败');
        return;
      }
      showToast(response.msg, 'success');
      onClose();
      await onChanged();
    } catch {
      setError('未能确认修改结果，请刷新用户列表后核对。');
    } finally { setSaving(false); }
  };

  return (
    <Modal isOpen size="lg" scrollBehavior="inside" onClose={onClose} isDismissable={!saving} isKeyboardDismissDisabled={saving} hideCloseButton={saving}>
      <ModalContent>
        <ModalHeader>修改用户归属</ModalHeader>
        <ModalBody className="gap-4">
          <div className="break-all rounded-lg bg-default-100 p-3 text-sm">
            <div className="font-medium">{user.email || user.username || '未设置邮箱'} · 用户 #{user.id}</div>
            <div className="mt-1 text-default-600">当前归属：{ownershipLabel(user)}</div>
          </div>
          <Autocomplete label="新归属" placeholder="搜索自营、分销商账号、编号或域名" isRequired
            isLoading={!owners && !error} isDisabled={!owners || saving} defaultItems={options}
            selectedKey={target} onSelectionChange={key => setTarget(key == null ? null : String(key))}
            listboxProps={{ emptyContent: '没有匹配的可用分销商' }}
            description="仅列出有可用站点的分销商，每家显示一个登录域名。">
            {item => <AutocompleteItem key={item.key} textValue={item.label}>{item.label}</AutocompleteItem>}
          </Autocomplete>
          <Textarea label="修改原因" placeholder="例如：核实注册渠道后纠正误分配" minRows={2} maxLength={500}
            isRequired isDisabled={saving} value={reason} onValueChange={setReason} />
          <div className="text-sm text-default-600">
            {selected && <p className="mb-1 break-all font-medium text-foreground">将转至：{selected.label}</p>}
            用户需在新归属对应的站点重新登录。注册来源、套餐、邀请关系和已有订单（含待支付订单）的分佣不变。
          </div>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </ModalBody>
        <ModalFooter>
          <Button variant="light" isDisabled={saving} onPress={onClose}>取消</Button>
          <Button color="primary" isDisabled={!selected || !reason.trim()} isLoading={saving} onPress={submit}>确认修改归属</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
