import React from 'react';

/** 使用说明：直接嵌入已发布的分销商帮助文章 /star/doc/fenxiaos */
const DistributorGuidePage: React.FC = () => (
    <div className="space-y-4">
        <header>
            <h1 className="text-2xl font-semibold">使用说明</h1>
            <p className="mt-1 text-sm text-default-500">两种价格的区别、站点怎么设置、收益怎么算、卡密和二级代理怎么用。</p>
        </header>
        <div className="overflow-hidden rounded-xl border border-default-200 bg-content1">
            <iframe src="/star/doc/fenxiaos" title="分销商后台使用说明" className="h-[78vh] w-full" />
        </div>
    </div>
);

export default DistributorGuidePage;
