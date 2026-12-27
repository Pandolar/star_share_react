import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import OverviewDashboardPage from './OverviewDashboardPage';
import { Button, Input, Select, SelectItem } from '@heroui/react';
import { Activity, ChevronRight, MessageCircle, RefreshCw, Search, Users, WalletCards, X } from 'lucide-react';
import dayjs from 'dayjs';
import adminApiService from '../../services/adminApi';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useAdminAsync } from '../../admin/useAdminAsync';
import type { UsageOverviewData, UsageUserRow } from '../../types/usage';
import { AdminCenterTabs, AdminPageTitle, BarDistribution, EmptyBlock, ErrorBlock, LoadingBlock, MetricCard, Panel, SegmentedTabs, SortableTh, Sparkline, dateTime, fmt, ms, pct, sortRows, useTableSort } from '../../admin/ui';
import { AdminDatePicker } from '../../admin/date';

const TABS = [{key:'business',label:'经营概览'},{key:'overview',label:'对话使用'},{key:'models',label:'模型分析'},{key:'users',label:'用户明细'},{key:'activity',label:'活跃与留存'},{key:'subscriptions',label:'套餐使用覆盖'}];

export default function UsageAnalyticsPage() {
  const { can } = useAdminAuth();
  const canExportUsage = can('analytics.usage.export');
  const [exporting,setExporting]=useState(false);
  const exportUsage=async()=>{setExporting(true);try{const text=await adminApiService.exportUsage({start_date:applied.startDate,end_date:applied.endDate});const blob=new Blob([text],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='user-usage-'+applied.startDate+'-'+applied.endDate+'.csv';a.click();URL.revokeObjectURL(url);}catch(e){setMessage(e instanceof Error?e.message:'导出失败');}finally{setExporting(false);}};
  const [searchParams,setSearchParams]=useSearchParams();
  const tab=searchParams.get('tab')||'business';
  const setTab=(next:string)=>{const p=new URLSearchParams(searchParams);p.set('tab',next);setSearchParams(p,{replace:true});};
  const [startDate,setStartDate]=useState(dayjs().subtract(29,'day').format('YYYY-MM-DD'));
  const [endDate,setEndDate]=useState(dayjs().format('YYYY-MM-DD'));
  const [applied,setApplied]=useState({startDate,endDate});
  const [tick,setTick]=useState(0);
  const [message,setMessage]=useState('');
  const dateParams=useMemo(()=>({start_date:applied.startDate,end_date:applied.endDate}),[applied]);
  const qkey=`${tab}-${applied.startDate}-${applied.endDate}-${tick}`;
  const apply=()=>{const s=dayjs(startDate),e=dayjs(endDate);if(!s.isValid()||!e.isValid()){setMessage('请选择有效的日期');return;}if(s.isAfter(e)){setMessage('开始日期不能晚于结束日期');return;}if(e.diff(s,'day')+1>365){setMessage('统计区间最多365天');return;}setApplied({startDate,endDate});setMessage('');};
  const preset=(days:number)=>{const s=dayjs().subtract(days-1,'day').format('YYYY-MM-DD');const e=dayjs().format('YYYY-MM-DD');setStartDate(s);setEndDate(e);setApplied({startDate:s,endDate:e});};
  return <div className="admin-page space-y-5">
    <AdminCenterTabs value="operations" items={[{key:'performance',label:'性能数据中心',path:'/star-admin/overview/performance'},{key:'operations',label:'运营数据中心',path:'/star-admin/overview/operations'}]} />
    <AdminPageTitle title="运营数据中心" description="经营表现、用户活跃与每日模型使用统计；只记录聚合计数，不采集任何聊天正文。" actions={<>
      {tab!=='business'&&<><Button size="sm" variant="flat" onPress={()=>preset(7)}>近7天</Button><Button size="sm" variant="flat" onPress={()=>preset(30)}>近30天</Button><Button size="sm" variant="flat" onPress={()=>preset(90)}>近90天</Button><Button size="sm" variant="flat" startContent={<RefreshCw className="h-4 w-4"/>} onPress={()=>setTick(v=>v+1)}>刷新</Button>{canExportUsage&&<Button size="sm" variant="flat" isLoading={exporting} onPress={()=>void exportUsage()}>导出用量 CSV</Button>}</>}
    </>}/>
    {tab!=='business'&&<div className="admin-filter-bar admin-usage-datebar">
      <AdminDatePicker aria-label="开始日期" label="开始日期" labelPlacement="outside" value={startDate} onValueChange={setStartDate}/>
      <AdminDatePicker aria-label="结束日期" label="结束日期" labelPlacement="outside" value={endDate} onValueChange={setEndDate}/>
      <Button size="sm" color="primary" onPress={apply}>应用日期</Button>
      {message&&<span className="admin-inline-error" role="alert">{message}</span>}
      <span className="admin-date-hint">数据按上海自然日聚合；今日为截至最近落库周期的统计。</span>
    </div>}
    <SegmentedTabs ariaLabel="运营分析页签" value={tab} onChange={setTab} items={TABS}/>
    {tab==='business'&&<OverviewDashboardPage embedded/>}
    {tab==='overview'&&<UsageOverviewPanel key={`overview-${qkey}`} params={dateParams}/>} 
    {tab==='models'&&<UsageModelsPanel key={`models-${qkey}`} params={dateParams}/>} 
    {tab==='users'&&(can('analytics.usage.user.read')?<UsageUsersPanel key={`users-${qkey}`} params={dateParams}/>:<EmptyBlock text="暂无查看具体用户用量的权限" detail="需要 analytics.usage.user.read 权限；全站匿名趋势仍可查看。"/>)}
    {tab==='activity'&&<UsageActivityPanel key={`activity-${qkey}`} params={dateParams}/>} 
    {tab==='subscriptions'&&<UsageSubscriptionsPanel key={`subs-${qkey}`} params={dateParams}/>} 
    {tab!=='business'&&<div className="admin-callout"><strong>隐私与口径</strong><p>本页不展示问题、模型回复、附件或会话编号。默认有效提问仅统计后置确认计费成功的次数；额度消耗按模型权重累计；每日模型明细保留 365 天，旧数据无法追溯补造。</p></div>}
  </div>;
}
function UsageOverviewPanel({params}:{params:{start_date:string;end_date:string}}) {
  const {data,loading,error,reload}=useAdminAsync<UsageOverviewData>(`usage-${params.start_date}-${params.end_date}`,()=>adminApiService.getUsageOverview(params));
  if(error)return <ErrorBlock error={error} onRetry={reload}/>;if(loading&&!data)return <LoadingBlock/>;if(!data)return null;
  const s=data.summary;
  return <div className="space-y-5">
    <div className="admin-metric-grid">
      <MetricCard label="有效提问" value={fmt(s.questions)} detail={`前置请求 ${fmt(s.requests)} · 通过 ${fmt(s.allowed)} · 限速/拒绝 ${fmt(s.rejected)}`} tone="accent" icon={<MessageCircle className="h-4 w-4"/>}/>
      <MetricCard label="额度消耗点数" value={fmt(s.quota_cost)} detail="后置成功计费的模型权重合计" icon={<WalletCards className="h-4 w-4"/>}/>
      <MetricCard label="活跃提问用户" value={fmt(s.active_users)} detail={`人均 ${fmt(s.avg_questions_per_active,1)} 次 · 日均活跃约 ${fmt(s.avg_daily_active,2)}`} icon={<Users className="h-4 w-4"/>}/>
      <MetricCard label="平均可信区间耗时" value={ms(s.avg_dialogue_ms)} detail={`配对样本 ${fmt(s.paired_samples)} · 只包含无歧义样本`} icon={<Activity className="h-4 w-4"/>}/>
    </div>
    <div className="admin-two-col">
      <Panel title="每日有效提问趋势" subtitle="统计期内的有效计费成功次数">
        <Sparkline points={data.trend.map(d=>({value:d.questions,label:`${d.date}: ${d.questions} 次`}))} color="var(--accent)"/>
      </Panel>
      <Panel title="模型使用占比" subtitle="按有效提问次数统计">
        <BarDistribution items={data.models.slice(0,6).map(m=>({label:m.model,value:m.questions}))}/>
      </Panel>
    </div>
    <div className="admin-two-col">
      <Panel title="模型表现概览" subtitle="按提问量排序，查看使用人数与额度消耗">
        {data.models.length===0?<EmptyBlock text="本期还没有确认计费的提问"/>:<div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>模型</th><th className="num">有效提问</th><th className="num">使用人数</th><th className="num">消耗点数</th><th className="num">占比</th></tr></thead><tbody>{data.models.slice(0,8).map(m=><tr key={m.model}><td><code>{m.model}</code></td><td className="num">{fmt(m.questions)}</td><td className="num">{fmt(m.users)}</td><td className="num">{fmt(m.quota_cost)}</td><td className="num">{pct(m.share,1)}</td></tr>)}</tbody></table></div>}
      </Panel>
      <Panel title="新用户使用留存" subtitle="按统计起始日/注册后次日、7 日、30 日观察，仅含完整观察期">
        <div className="admin-retention-grid">{Object.entries(data.retention).map(([key,r])=><div key={key}><span>{key.replace('d',' 日留存').toUpperCase()}</span><strong>{r.rate==null?'—':pct(r.rate,1)}</strong><small>样本 {fmt(r.cohort)} 人</small></div>)}</div>
        <div className="admin-callout small"><p>当前持有套餐但统计期没有有效提问的账户：<strong>{fmt(s.active_package_users_without_usage)}</strong> 个。该数字用于运营提醒，不代表异常。</p></div>
      </Panel>
    </div>
    <p className="admin-footnote">统计周期 {data.period.start} 至 {data.period.end} · {data.since_note} · 更新于 {dateTime(data.generated_at)}</p>
  </div>;
}
function UsageModelsPanel({params}:{params:{start_date:string;end_date:string}}) {
  const {data,loading,error,reload}=useAdminAsync(`models-${params.start_date}-${params.end_date}`,()=>adminApiService.getUsageModels(params));
  const { key: sortKey, dir, toggleSort } = useTableSort('questions', 'desc');
  if(error)return <ErrorBlock error={error} onRetry={reload}/>;if(loading&&!data)return <LoadingBlock/>;if(!data)return null;
  const rows = sortRows(data.items, sortKey, dir);
  return <div className="space-y-5">
    <Panel title="模型使用分布" subtitle="点击表头排序；使用次数、用户规模与额度消耗分开查看">
      {data.items.length===0?<EmptyBlock text="本期暂无模型使用数据"/>:<><BarDistribution items={data.items.slice(0,8).map(m=>({label:m.model,value:m.questions}))}/><div className="admin-table-wrap"><table className="admin-table"><thead><tr><SortableTh label="模型" sortKey="model" activeKey={sortKey} dir={dir} onSort={toggleSort}/><SortableTh label="有效提问" sortKey="questions" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><SortableTh label="提问占比" sortKey="question_share" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><SortableTh label="使用人数" sortKey="users" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><SortableTh label="额度消耗" sortKey="quota_cost" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><SortableTh label="限速/拒绝" sortKey="rejected" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><SortableTh label="可信配对样本" sortKey="paired_samples" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><SortableTh label="平均区间" sortKey="avg_dialogue_ms" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/></tr></thead><tbody>{rows.map(m=><tr key={m.model}><td><code>{m.model}</code></td><td className="num">{fmt(m.questions)}</td><td className="num">{pct(m.question_share,1)}</td><td className="num">{fmt(m.users)}</td><td className="num">{fmt(m.quota_cost)}</td><td className="num">{fmt(m.rejected)}</td><td className="num">{fmt(m.paired_samples)}</td><td className="num">{ms(m.avg_dialogue_ms)}</td></tr>)}</tbody></table></div></>}
    </Panel>
  </div>;
}
function UsageUsersPanel({params}:{params:{start_date:string;end_date:string}}) {
  const [q,setQ]=useState(''); const [search,setSearch]=useState(''); const [page,setPage]=useState(1); const [sort,setSort]=useState('questions'); const [order,setOrder]=useState<'asc'|'desc'>('desc'); const [selected,setSelected]=useState<UsageUserRow|null>(null);
  const {data,loading,error,reload}=useAdminAsync<{total:number;page:number;items:UsageUserRow[];period:{start:string;end:string}}>(`users-${params.start_date}-${params.end_date}-${search}-${page}-${sort}-${order}`,()=>adminApiService.getUsageUsers({...params,q:search||undefined,page,page_size:30,sort,order}));
  const toggleUserSort=(key:string)=>{ if(sort===key) setOrder(current=>current==='asc'?'desc':'asc'); else { setSort(key); setOrder('desc'); } setPage(1); };
  return <>
    <Panel title="用户对话使用明细" subtitle="不显示聊天内容；支持按用户名、邮箱或用户编号查找" actions={<Button size="sm" variant="flat" onPress={reload}>刷新</Button>}>
      <div className="admin-filter-bar"><Input size="sm" aria-label="搜索用户" placeholder="用户名、邮箱或用户ID" startContent={<Search className="h-4 w-4"/>} value={q} onValueChange={v=>setQ(v)} onKeyDown={e=>{if(e.key==='Enter'){setPage(1);setSearch(q.trim());}}} className="max-w-sm"/><Button size="sm" variant="flat" onPress={()=>{setPage(1);setSearch(q.trim());}}>搜索</Button><Select size="sm" aria-label="排序" className="w-40" selectedKeys={[sort]} onSelectionChange={k=>{setSort(String(Array.from(k)[0]||'questions'));setPage(1);}}><SelectItem key="questions">按有效提问</SelectItem><SelectItem key="quota_cost">按消耗点数</SelectItem><SelectItem key="requests">按请求次数</SelectItem><SelectItem key="active_days">按活跃天数</SelectItem><SelectItem key="last_ts">按最近使用</SelectItem></Select></div>
      {error?<ErrorBlock error={error} onRetry={reload}/>:loading&&!data?<LoadingBlock/>:!data?.items.length?<EmptyBlock text="没有匹配的用户用量" detail="只会列出所选区间内有请求聚合记录的用户。"/>:<div className="admin-table-wrap"><table className="admin-table"><thead><tr><SortableTh label="用户" sortKey="user_id" activeKey={sort} dir={order} onSort={toggleUserSort}/><SortableTh label="有效提问" sortKey="questions" activeKey={sort} dir={order} onSort={toggleUserSort} align="end"/><SortableTh label="额度消耗" sortKey="quota_cost" activeKey={sort} dir={order} onSort={toggleUserSort} align="end"/><SortableTh label="请求 / 拒绝" sortKey="requests" activeKey={sort} dir={order} onSort={toggleUserSort} align="end"/><SortableTh label="活跃天数" sortKey="active_days" activeKey={sort} dir={order} onSort={toggleUserSort} align="end"/><SortableTh label="最近有效使用" sortKey="last_ts" activeKey={sort} dir={order} onSort={toggleUserSort}/><th>使用模型</th><th/></tr></thead><tbody>{data.items.map(u=><tr key={u.user_id} className="clickable-row" onClick={()=>setSelected(u)}><td><strong>{u.username||'已注销或未知用户'}</strong><small className="admin-subline">#{u.user_id}{u.email?` · ${u.email}`:''}</small></td><td className="num">{fmt(u.questions)}</td><td className="num">{fmt(u.quota_cost)}</td><td className="num">{fmt(u.requests)} / {fmt(u.rejected)}</td><td className="num">{fmt(u.active_days)}</td><td>{dateTime(u.last_used_at)}</td><td>{(u.models||[]).slice(0,3).map(m=>`${m.model} ${m.questions}`).join(' · ')||'—'}</td><td><Button size="sm" variant="light" onPress={()=>setSelected(u)}>详情<ChevronRight className="h-3 w-3"/></Button></td></tr>)}</tbody></table></div>}
      {data&&<div className="admin-pager"><span>共 {fmt(data.total)} 位用户 · {data.period.start} 至 {data.period.end}</span><Button size="sm" variant="flat" isDisabled={page<=1} onPress={()=>setPage(p=>p-1)}>上一页</Button><span>{page}</span><Button size="sm" variant="flat" isDisabled={page*30>=data.total} onPress={()=>setPage(p=>p+1)}>下一页</Button></div>}
    </Panel>
    {selected&&<UsageUserDrawer user={selected} params={params} onClose={()=>setSelected(null)}/>}
  </>;
}
function UsageUserDrawer({user,params,onClose}:{user:UsageUserRow;params:{start_date:string;end_date:string};onClose:()=>void}) {
  const {data,loading,error,reload}=useAdminAsync(`user-${user.user_id}-${params.start_date}-${params.end_date}`,()=>adminApiService.getUsageUser(user.user_id,params));
  return <div className="admin-drawer-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><aside className="admin-drawer" role="dialog" aria-modal="true" aria-label="用户对话用量详情">
    <header><div><h2>{data?.user.username||user.username||'用户'} <small>#{user.user_id}</small></h2><p>{data?.user.email||user.email||'无邮箱'}</p></div><button type="button" className="admin-icon-btn" onClick={onClose} aria-label="关闭用户详情"><X className="h-4 w-4"/></button></header>
    <div className="admin-drawer-body">{error?<ErrorBlock error={error} onRetry={reload}/>:loading&&!data?<LoadingBlock/>:data&&<>
      <div className="admin-metric-grid compact"><MetricCard label="有效提问" value={fmt(data.summary.questions)}/><MetricCard label="额度消耗" value={fmt(data.summary.quota_cost)}/><MetricCard label="活跃天数" value={fmt(user.active_days)}/><MetricCard label="平均可信耗时" value={ms(data.summary.avg_dialogue_ms)}/></div>
      <p className="admin-footnote">首次记录 {dateTime(data.first_used_at)} · 最近有效使用 {dateTime(data.last_used_at)} · {data.period.start} 至 {data.period.end}</p>
      <Panel title="每日趋势" subtitle="有效提问和额度消耗"><Sparkline points={data.trend.map(d=>({value:d.questions,label:`${d.date}: ${d.questions} 次`}))}/></Panel>
      <Panel title="模型分布">{data.models.length===0?<EmptyBlock text="区间内没有有效提问"/>:<div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>模型</th><th className="num">有效提问</th><th className="num">额度消耗</th><th className="num">请求 / 拒绝</th></tr></thead><tbody>{data.models.map(m=><tr key={m.model}><td><code>{m.model}</code></td><td className="num">{fmt(m.questions)}</td><td className="num">{fmt(m.quota_cost)}</td><td className="num">{fmt(m.requests)} / {fmt(m.rejected)}</td></tr>)}</tbody></table></div>}</Panel>
      <Panel title="按日明细">{data.trend.length===0?<EmptyBlock text="无可展示日期"/>:<div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>日期</th><th className="num">请求</th><th className="num">有效提问</th><th className="num">拒绝</th><th className="num">消耗点数</th><th className="num">平均区间</th></tr></thead><tbody>{data.trend.map(d=><tr key={d.date}><td>{d.date}</td><td className="num">{fmt(d.requests)}</td><td className="num">{fmt(d.questions)}</td><td className="num">{fmt(d.rejected)}</td><td className="num">{fmt(d.quota_cost)}</td><td className="num">{ms(d.avg_dialogue_ms)}</td></tr>)}</tbody></table></div>}</Panel>
      {user.email&&<div className="admin-drawer-actions"><Button size="sm" variant="flat" onPress={()=>window.location.assign(`/star-admin/users?email=${encodeURIComponent(user.email||'')}`)}>打开用户管理</Button></div>}
    </>}</div>
  </aside></div>;
}
function UsageActivityPanel({params}:{params:{start_date:string;end_date:string}}) {
  const period=dayjs(params.end_date).diff(dayjs(params.start_date),'day')+1;
  const {data,loading,error,reload}=useAdminAsync<{summary:Record<string,number|null>;trend:Array<{date:string;questions:number;allowed:number}>;retention:Record<string,{rate:number|null;cohort:number}>}>(`activity-${params.start_date}-${params.end_date}`,async()=>{
    const overview=await adminApiService.getUsageOverview(params);
    return {summary: overview.summary as unknown as Record<string,number|null>, trend: overview.trend, retention: overview.retention};
  });
  if(error)return <ErrorBlock error={error} onRetry={reload}/>;if(loading&&!data)return <LoadingBlock/>;if(!data)return null;
  return <div className="space-y-5"><div className="admin-metric-grid"><MetricCard label="区间活跃用户" value={fmt(Number(data.summary.active_users))} detail={`统计 ${period} 天`}/><MetricCard label="日均活跃" value={fmt(Number(data.summary.avg_daily_active),2)} detail="活跃用户日出现次数 / 天数"/><MetricCard label="人均提问" value={fmt(Number(data.summary.avg_questions_per_active),1)} detail="有效提问 / 活跃用户"/><MetricCard label="套餐未使用账户" value={fmt(Number(data.summary.active_package_users_without_usage))} detail="当前持有套餐但统计期未提问"/></div>
    <Panel title="活跃用户趋势" subtitle="每日至少一次确认计费提问的用户数">
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>日期</th><th className="num">有效提问</th><th className="num">放行请求</th></tr></thead><tbody>{data.trend.map(d=><tr key={d.date}><td>{d.date}</td><td className="num">{fmt(d.questions)}</td><td className="num">{fmt(d.allowed)}</td></tr>)}</tbody></table></div>
    </Panel>
    <Panel title="次日 / 7 日 / 30 日留存" subtitle="仅显示观察期完整的新用户样本。"><div className="admin-retention-grid">{Object.entries(data.retention).map(([k,r])=><div key={k}><span>{k.toUpperCase()}</span><strong>{r.rate==null?'—':pct(r.rate,1)}</strong><small>样本 {fmt(r.cohort)} 人</small></div>)}</div></Panel>
  </div>;
}
function UsageSubscriptionsPanel({params}:{params:{start_date:string;end_date:string}}) {
  const {data,loading,error,reload}=useAdminAsync<any>(`subs-${params.start_date}-${params.end_date}`,()=>adminApiService.getUsageSubscriptions(params));
  if(error)return <ErrorBlock error={error} onRetry={reload}/>;if(loading&&!data)return <LoadingBlock/>;if(!data)return null;
  return <div className="space-y-5"><div className="admin-metric-grid"><MetricCard label="统计期使用用户" value={fmt(data.summary?.used_users)}/><MetricCard label="当前持有套餐用户" value={fmt(data.summary?.current_active_package_users)}/><MetricCard label="当前套餐未提问" value={fmt(data.summary?.current_package_without_usage)} tone="warning"/></div>
    <Panel title="高活跃用户排行" subtitle="按有效提问排序；是否持有套餐按当前快照展示">
      {!data.top_users?.length?<EmptyBlock text="统计期暂无使用记录"/>:<div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>用户</th><th className="num">有效提问</th><th className="num">额度消耗</th><th>当前套餐状态</th></tr></thead><tbody>{data.top_users.map((u:any)=><tr key={u.user_id}><td>{u.username||'未知'} <small className="admin-subline">#{u.user_id}</small></td><td className="num">{fmt(u.questions)}</td><td className="num">{fmt(u.quota_cost)}</td><td>{u.has_current_package?'当前有有效套餐':'未见有效套餐'}</td></tr>)}</tbody></table></div>}
      <p className="admin-footnote">{data.note||''}</p>
    </Panel>
  </div>;
}
