import React from 'react';
import { useSearchParams } from 'react-router-dom';
import CommissionWorkspace from '../../components/site/CommissionWorkspace';

/** 收益与对账：唯一的收益入口；从站点页跳来时带 ?site= 预选站点 */
const DistributorEarningsPage: React.FC = () => {
    const [params] = useSearchParams();
    const site = Number(params.get('site'));
    return <div className="space-y-6">
        <header>
            <h1 className="text-2xl font-semibold">收益与对账</h1>
            <p className="mt-1 text-sm text-default-500">按月查看收益、退款扣回和订单明细，可复制对账摘要或导出表格。收益按各站点设定的分成比例结算，分成比例 35%（即每单实付的 35%）；具体比例见「站点与定价」。打款在线下与平台确认，累计收益不会因打款清零。</p>
        </header>
        <CommissionWorkspace distributor initialSiteId={Number.isInteger(site) && site > 0 ? site : null} />
    </div>;
};

export default DistributorEarningsPage;
