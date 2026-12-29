import React from 'react';
import { PageHeader } from '../../components';
import { AdminCommissionWorkspace } from './AdminCommissionWorkspace';

export default function CommissionsManagePage() {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="代理佣金对账"
        description="按北京时间统计订单与佣金账本；统计结果不代表已打款，当前月未截止时为临时数据。"
      />
      <AdminCommissionWorkspace />
    </div>
  );
}
