import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { Tabs, TabsList, TabsTrigger } from '../../admin/ui';
import DistributorPurchasePage from './DistributorPurchasePage';
import DistributorCdksPage from './DistributorCdksPage';

type CardsTab = 'purchase' | 'cdks';

/** 卡密进货：采购与已有卡密放在同一处，用地址参数 ?tab= 记住当前页签 */
const DistributorCardsPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const tab: CardsTab = params.get('tab') === 'cdks' ? 'cdks' : 'purchase';

  return (
    <div className="space-y-4">
      <Tabs
        value={tab}
        onValueChange={(key) =>
          setParams(
            (current) => {
              const next = new URLSearchParams(current);
              if (key === 'cdks') next.set('tab', 'cdks');
              else {
                next.delete('tab');
                next.delete('batch_id');
              }
              return next;
            },
            { replace: true },
          )
        }
      >
        <TabsList aria-label="卡密进货">
          <TabsTrigger value="purchase">进货</TabsTrigger>
          <TabsTrigger value="cdks">我的卡密</TabsTrigger>
        </TabsList>
      </Tabs>
      {tab === 'purchase' ? <DistributorPurchasePage /> : <DistributorCdksPage />}
    </div>
  );
};

export default DistributorCardsPage;
