import React from 'react';
import { HandCoins } from 'lucide-react';
import CommissionWorkspace from '../../components/site/CommissionWorkspace';
import { AdminPageTitle } from '../../admin/ui';

export default function CommissionsManagePage() {
  return <div className="admin-page space-y-5">
    <AdminPageTitle title="代理佣金对账" description="按北京时间统计订单与佣金账本；统计结果不代表已打款，当前月未截止时为临时数据。" icon={<HandCoins className="h-5 w-5 text-default-500" />} />
    <CommissionWorkspace />
  </div>;
}
