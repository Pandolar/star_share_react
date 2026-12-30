import React from 'react';
import { Alert, Card, CardContent, CardHeader, CardTitle } from '../../admin/ui';

export default function DistributorGuidePage() {
  return (
    <main className="space-y-5">
      <header>
        <h1 className="text-[21px] font-bold tracking-[-0.015em] text-[var(--a-fg)]">经营说明</h1>
        <p className="mt-1 text-sm text-[var(--a-fg-muted)]">
          仅显示代理后台实际可操作的范围，具体权限由管理员授予。
        </p>
      </header>

      <Alert tone="info" title="账号与用户">
        代理账号只能管理自己的站点、已授权商品和直属二级代理。用户权益属于平台账号，不会因为站点切换、停售或域名审批而消失。
      </Alert>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>站点品牌与域名</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-relaxed text-[var(--a-fg-muted)]">
              可编辑的品牌、公告和功能以管理员授予的权限为准。域名别名先保存为草稿并交管理员审批；审批前，原已发布域名持续对外可用。DNS、证书和网关配置不在此后台完成。
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>商品与售价</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm leading-relaxed text-[var(--a-fg-muted)]">
            <p>
              在「商品与售价」查看已授权商品的参考价、最低可售价和每单预计收益。跟随参考价会随参考价变化，固定售价由你输入。批量调价可预览售价与收益，再选择仅应用有效项，或按边界调整后全部应用。发布只影响之后的新订单。
            </p>
            <p>
              开启在线收益的站点会展示「我的收益规则」。高于参考价的部分会收取溢价服务费。调价通知会显示受影响的售价和预计收益，标记已读后仍可查阅。
            </p>
            <p>
              卡密进货价由当前授权和折扣决定，生成时从采购余额扣除。代理生成的卡密只能在归属相同代理的正式代理站点兑换。
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>二级代理</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-relaxed text-[var(--a-fg-muted)]">
              一级代理可在「下级代理」查看直属账号，在「我的站点」查看下级域名。工作台切换到「本人及直属二级」可查看团队经营数据。创建和停用下级、设置分成、审批站点需要管理员开启「管理二级代理」。
            </p>
          </CardContent>
        </Card>
      </div>

      <Alert tone="warning" title="不在代理后台处理的事项">
        客服、用户退款、结算周期和用户权益变更由平台流程处理。代理后台不会提供这些操作入口。
      </Alert>
    </main>
  );
}
