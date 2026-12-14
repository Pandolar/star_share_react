import React from 'react';
import { Alert, Card, CardBody } from '@heroui/react';

export default function DistributorGuidePage() {
  return <main className="space-y-5">
    <header><h1 className="text-2xl font-semibold">经营说明</h1><p className="mt-1 text-sm text-default-500">仅显示代理后台实际可操作的范围，具体权限由管理员授予。</p></header>
    <Alert color="default" title="账号与用户" description="代理账号只能管理自己的站点、已授权商品和直属二级代理。用户权益属于平台账号，不会因为站点切换、停售或域名审批而消失。" />
    <div className="grid gap-4 lg:grid-cols-2">
      <Card shadow="none" className="border border-default-200"><CardBody className="gap-2"><h2 className="font-semibold">站点品牌与域名</h2><p className="text-sm text-default-600">可编辑的品牌、公告和功能以管理员授予的权限为准。域名别名先保存为草稿并交管理员审批；审批前，原已发布域名持续对外可用。DNS、证书和网关配置不在此后台完成。</p></CardBody></Card>
      <Card shadow="none" className="border border-default-200"><CardBody className="gap-2"><h2 className="font-semibold">商品与售价</h2><p className="text-sm text-default-600">只显示管理员授权给本站的商品。在线售价必须在管理员设定的范围内；发布只影响之后的新订单。卡密进货价由当前授权和折扣决定，生成时从采购余额扣除。代理生成的卡密只能在归属相同代理的正式代理站点兑换，不能在自营或通用白牌站点兑换。</p></CardBody></Card>
      <Card shadow="none" className="border border-default-200"><CardBody className="gap-2"><h2 className="font-semibold">二级代理</h2><p className="text-sm text-default-600">仅开启“可创建二级代理”的一级代理可新增和停用直属账号，并审批其站点申请。二级代理的可经营范围由上级和管理员共同控制。</p></CardBody></Card>
    </div>
    <Alert color="warning" title="不在代理后台处理的事项" description="客服、用户退款、结算周期和用户权益变更由平台流程处理。代理后台不会提供这些操作入口。" />
  </main>;
}
