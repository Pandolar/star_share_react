import React from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import CommissionWorkspace from '../../components/site/CommissionWorkspace';
import type { DistributorInfo } from '../../services/distributorApi';
import DistributorWithdrawalPage from './DistributorWithdrawalPage';

export default function DistributorEarningsPage() {
  const [params] = useSearchParams();
  const site = Number(params.get('site'));
  const info = useOutletContext<DistributorInfo | null>();
  const online = info?.sales_modes?.some(mode => mode === 'online' || mode === 'hybrid') ?? false;
  return (
    <main className="space-y-6">
      <h1 className="text-[21px] font-bold tracking-[-0.015em] text-[var(--a-fg)]">我的钱包</h1>
      <DistributorWithdrawalPage online={online} hasCards={!!info?.can_generate_cdk && !info.parent_distributor_id} />
      {online && <CommissionWorkspace distributor initialSiteId={Number.isInteger(site) && site > 0 ? site : null} />}
    </main>
  );
}
