import type { User } from '../../../types/admin';
import { getPackageTierTone, type BadgeProps } from '../../ui/badge';

export function ownershipLabel(user: User): string {
  if (user.membership_type === 'released') return '已释放';
  if (user.membership_type === 'standard') return '自营';
  if (user.membership_type === 'exclusive' && user.owner_distributor_id) {
    return `${user.owner_distributor_name || '代理'} #${user.owner_distributor_id}`;
  }
  return '未确认';
}

export function ownershipShortTag(user: User): { label: string; tone: BadgeProps['tone']; title: string } {
  if (user.membership_type === 'standard') {
    return { label: '自营', tone: 'primary', title: '自营站点归属' };
  }
  if (user.membership_type === 'exclusive' && user.owner_distributor_id) {
    return {
      label: '代理',
      tone: 'warning',
      title: `${user.owner_distributor_name || '分销商'} #${user.owner_distributor_id}`,
    };
  }
  if (user.membership_type === 'released') {
    return { label: '已释放', tone: 'neutral', title: '已释放（可跨站登录）' };
  }
  return { label: '未确认', tone: 'neutral', title: '归属未确认' };
}

export function packageTierTone(level?: string | null): BadgeProps['tone'] {
  return getPackageTierTone(level);
}
