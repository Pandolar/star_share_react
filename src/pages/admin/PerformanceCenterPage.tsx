import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, Input, Select, SelectItem, Switch } from '@heroui/react';
import { Activity, AlertTriangle, Check, ChevronRight, Clock3, Gauge, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import adminApiService from '../../services/adminApi';
import { useAdminAsync } from '../../admin/useAdminAsync';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import type { PerformanceAlert, PerformanceAlertEvent, PerformanceEndpoint, PerformanceSettings, PerformanceSummaryData, PerformanceTrendItem } from '../../types/performance';
import { AdminCenterTabs, AdminPageTitle, EmptyBlock, ErrorBlock, LoadingBlock, MetricCard, Panel, SegmentedTabs, SortableTh, Sparkline, bytes, dateTime, fmt, ms, pct, sortRows, useTableSort } from '../../admin/ui';

type RangeKey = '15m'|'1h'|'6h'|'24h'|'7d'|'30d';
const RANGES:{key:RangeKey;label:string;minutes:number}[] = [
  {key:'15m',label:'近 15 分钟',minutes:15},{key:'1h',label:'近 1 小时',minutes:60},{key:'6h',label:'近 6 小时',minutes:360},
  {key:'24h',label:'近 24 小时',minutes:1440},{key:'7d',label:'近 7 天',minutes:10080},{key:'30d',label:'近 30 天',minutes:43200},
];
const TABS = [
  {key:'summary',label:'健康总览'},{key:'endpoints',label:'接口分析'},{key:'login',label:'登录质量'},{key:'limits',label:'限速与计费'},
  {key:'conversations',label:'对话耗时'},{key:'resources',label:'系统与资源'},{key:'jobs',label:'定时任务'},{key:'business',label:'业务链路'},{key:'alerts',label:'告警'},{key:'settings',label:'采集设置'},
];

export default function PerformanceCenterPage() {
  const { can } = useAdminAuth();
  const [params,setParams]=useSearchParams();
  const tab=params.get('tab') || 'summary';
  const [range,setRange]=useState<RangeKey>('1h');
  const [auto,setAuto]=useState(true);
  const [clock,setClock]=useState(0);
  const [refreshKey,setRefreshKey]=useState(0);
  const setTab=(next:string)=>{ const p=new URLSearchParams(params); p.set('tab',next); setParams(p,{replace:true}); };
  const rangeMinutes=RANGES.find(r=>r.key===range)?.minutes || 60;
  const endAt = new Date();
  const start = new Date(endAt.getTime() - rangeMinutes * 60000).toISOString();
  const end = endAt.toISOString();
  const {data: autoSettings}=useAdminAsync('performance-auto-refresh',()=>adminApiService.getPerformanceSettings(),auto);
  const refreshSeconds=Math.max(2,Number(autoSettings?.config.api_seconds||5));
  const periodKey=`${range}-${clock}-${refreshKey}`;
  useEffect(()=>{ if(!auto) return; const timer=window.setInterval(()=>{if(!document.hidden) setClock(v=>v+1);},refreshSeconds*1000); return ()=>window.clearInterval(timer); },[auto,refreshSeconds]);
  const readableTabs=TABS;
  return <div className="admin-page space-y-5">
    <AdminCenterTabs value="performance" items={[{key:'performance',label:'性能数据中心',path:'/star-admin/overview/performance'},{key:'operations',label:'运营数据中心',path:'/star-admin/overview/operations'}]} />
    <AdminPageTitle title="性能数据中心" description="实时掌握应用、接口、登录、限速计费与对话链路健康；指标由低开销批量聚合产生。" actions={<>
      <Select aria-label="时间范围" size="sm" className="w-36" selectedKeys={[range]} onSelectionChange={keys=>setRange(String(Array.from(keys)[0]||'1h') as RangeKey)} disallowEmptySelection>{RANGES.map(r=><SelectItem key={r.key}>{r.label}</SelectItem>)}</Select>
      <label className="admin-auto-refresh"><Switch size="sm" isSelected={auto} onValueChange={setAuto} aria-label="自动刷新"/> 自动刷新</label>
      <Button size="sm" variant="flat" startContent={<RefreshCw className="h-4 w-4"/>} onPress={()=>setRefreshKey(v=>v+1)}>刷新</Button>
    </>}/>
    <SegmentedTabs ariaLabel="性能分析页签" value={tab} onChange={setTab} items={readableTabs}/>
    {tab==='summary' && <SummaryPanel periodKey={periodKey} start={start} end={end} canDiagnosis={can('performance.diagnosis.read')} onOpenEndpoint={tab=>setTab(tab)}/>}
    {tab==='endpoints' && <EndpointsPanel periodKey={periodKey} start={start} end={end}/>}
    {tab==='login' && <LoginPanel periodKey={periodKey} start={start} end={end}/>}
    {tab==='limits' && <LimitsPanel periodKey={periodKey} start={start} end={end}/>}
    {tab==='conversations' && <ConversationsPanel periodKey={periodKey} start={start} end={end}/>}
    {tab==='resources' && <ResourcesPanel periodKey={periodKey} start={start} end={end}/>}
    {tab==='jobs' && <JobsPanel periodKey={periodKey} start={start} end={end}/>}
    {tab==='business' && <BusinessPanel periodKey={periodKey} start={start} end={end}/>}
    {tab==='alerts' && <AlertsPanel periodKey={periodKey} onOpenTab={setTab}/>}
    {tab==='settings' && <SettingsPanel/>}
  </div>;
}
function SummaryPanel({periodKey,start,end,canDiagnosis,onOpenEndpoint}:{periodKey:string;start:string;end:string;canDiagnosis:boolean;onOpenEndpoint:(tab:string)=>void}) {
  const { data: summary, error, reload }=useAdminAsync<PerformanceSummaryData>(`summary-${periodKey}`,()=>adminApiService.getPerformanceSummary({start,end}));
  const { data: trend }=useAdminAsync<{group:string;series:PerformanceTrendItem[]}>(`trend-${periodKey}`,()=>adminApiService.getPerformanceTrends({group:'api',start,end}));
  const { data: endpoints }=useAdminAsync(`top-end-${periodKey}`,()=>adminApiService.getPerformanceEndpoints({start,end,sort:'failure_rate',page_size:8,page:1}));
  const [chart,setChart]=useState<'requests'|'p95_ms'|'failure'>('requests');
  if (error) return <ErrorBlock error={error} onRetry={reload}/>;
  if (!summary) return <LoadingBlock/>;
  const a=summary.metrics.api, login=summary.metrics.login, limits=summary.metrics.limits, conv=summary.metrics.conversation;
  const series=trend?.series||[];
  const alerts=summary.alerts||[];
  return <div className="space-y-5">
    {alerts.length>0 && <div className="admin-alert-strip" role="status"><AlertTriangle className="h-4 w-4"/><div>{alerts.slice(0,3).map(al=><span key={al.key}><strong>{al.title}</strong>：{al.detail}</span>)}</div><button type="button" className="admin-link" onClick={()=>onOpenEndpoint('alerts')}>查看全部 →</button></div>}
    <div className="admin-metric-grid">
      <MetricCard label="请求 / 秒" value={fmt(a.requests/rangeSeconds(summary.period),2)} detail={`窗口请求 ${fmt(a.requests)} · 在途 ${fmt(summary.runtime?.inflight||0)}`} icon={<Activity className="h-4 w-4"/>}/>
      <MetricCard label="技术成功率" value={pct(a.success_rate)} tone={(a.failure_rate||0)>(summary.alerts?.length?0.02:0.01)?'warning':'good'} detail={`技术失败 ${fmt(a.failure)} · 业务拒绝 ${fmt(a.rejected)} · 未分类 ${fmt(a.unknown)}`} icon={<ShieldCheck className="h-4 w-4"/>}/>
      <MetricCard label="用户登录成功率" value={pct(login.requests ? login.success/login.requests : null)} tone={(login.requests ? login.success/login.requests : 1)<0.9?'warning':'good'} detail={`窗口登录 ${fmt(login.requests)} 次 · 拒绝 ${fmt(login.rejected)}`} icon={<Check className="h-4 w-4"/>}/>
      <MetricCard label="限速前置 P95" value={ms(limits.front?.p95_ms)} tone={(limits.front?.p95_ms||0)>100?'warning':'neutral'} detail={`均值 ${ms(limits.front?.avg_ms)} · 后置 P95 ${ms(limits.back?.p95_ms)}`} icon={<Gauge className="h-4 w-4"/>}/>
      <MetricCard label="平均对话区间耗时" value={ms(conv.avg_ms)} detail={`P95 ${ms(conv.p95_ms)} · 可信配对覆盖率 ${pct(conv.coverage,1)}`} tone={conv.coverage==null?'warning':'accent'} icon={<Clock3 className="h-4 w-4"/>}/>
    </div>
    <div className="admin-two-col">
      <Panel title="请求性能趋势" subtitle="5 分钟聚合 · 图表展示全站 API 请求" actions={<SegmentedTabs value={chart} onChange={k=>setChart(k as typeof chart)} items={[{key:'requests',label:'请求量'},{key:'p95_ms',label:'P95 延迟'},{key:'failure',label:'技术失败'}]}/>}>
        <Sparkline color={chart==='failure'?'var(--warning)':'var(--accent)'} points={series.map(p=>({value:p[chart],label:dateTime(p.time)}))} empty="窗口内暂无聚合数据，可能刚刚启用采集或首页尚未到刷新周期"/>
        <p className="admin-footnote">生成于 {dateTime(summary.generated_at)}。粒度与耗时均来自受控聚合桶，不保存原始请求。</p>
      </Panel>
      <Panel title="系统运行概况" subtitle="应用当前进程与采集质量">
        <div className="admin-kv-grid">
          <div><span>运行版本</span><strong>{String(summary.runtime?.version || 'unknown')}</strong></div>
          <div><span>进程已运行</span><strong>{summary.runtime?.uptime_seconds!=null?formatUptime(Number(summary.runtime.uptime_seconds)):'—'}</strong></div>
          <div><span>采集丢弃</span><strong>{fmt(Number(summary.runtime?.dropped||0))}</strong></div>
          <div><span>落库失败次数</span><strong>{fmt(Number(summary.runtime?.flush_failures||0))}</strong></div>
          <div><span>最近落库</span><strong>{dateTime(summary.runtime?.last_flush as string)}</strong></div>
          <div><span>未落库批次</span><strong>{fmt(Number(summary.runtime?.pending_batches||0))}</strong></div>
        </div>
        <p className="admin-footnote">只展示应用可见容器资源、MySQL 连接池和 Redis 调用；不接入宿主机采集。</p>
      </Panel>
    </div>
    <div className="admin-two-col">
      <Panel title="最需要关注的接口" subtitle="按技术失败率排序，样本不足时请结合请求量判断" actions={<button type="button" className="admin-link" onClick={()=>onOpenEndpoint('endpoints')}>全部接口 →</button>}>
        {!endpoints?.items.length ? <EmptyBlock text="还没有接口性能样本"/> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>接口</th><th className="num">请求</th><th className="num">技术失败率</th><th className="num">业务拒绝</th><th className="num">P95</th></tr></thead><tbody>{endpoints.items.map(e=><tr key={`${e.method}-${e.route}`}><td><span className="admin-method-tag">{e.method}</span><code>{e.route}</code></td><td className="num">{fmt(e.requests)}</td><td className="num"><span className={(e.failure_rate||0)>.01?'text-danger':'text-success'}>{pct(e.failure_rate)}</span></td><td className="num">{pct(e.rejection_rate)}</td><td className="num">{ms(e.p95_ms)}</td></tr>)}</tbody></table></div>}
      </Panel>
      <Panel title="登录渠道" subtitle="密码、微信、扫码与实际登录分别观察">
        {summary.metrics.logins.length===0 ? <EmptyBlock text="窗口内暂无登录记录"/> : <div className="admin-list-rows">{summary.metrics.logins.map(l=><div key={l.provider} className="admin-list-row"><span className="admin-provider-dot"/><div><strong>{loginLabel(l.provider)}</strong><small>{fmt(l.requests)} 次 · 失败/拒绝 {fmt(l.rejected+l.failure)}</small></div><div><b>{pct(l.success_rate)}</b><small>{ms(l.avg_ms)}</small></div></div>)}</div>}
      </Panel>
    </div>
    <Panel title="限速与对话摘要" subtitle="按阶段观察限速检查与后端可确认样本的对话区间">
      <div className="admin-metric-grid compact">
        <MetricCard label="前置限速 P95" value={ms(limits.front?.p95_ms)} detail={`请求 ${fmt(limits.front?.requests)} · 拒绝 ${fmt(limits.front?.rejected)}`}/>
        <MetricCard label="后置计费 P95" value={ms(limits.back?.p95_ms)} detail={`请求 ${fmt(limits.back?.requests)} · 缺前置 ${fmt(limits.back?.extra?.missing_pre)}`}/>
        <MetricCard label="可信对话平均" value={ms(conv.avg_ms)} detail={`样本 ${fmt(conv.paired_count)} · 歧义 ${fmt(conv.ambiguous_count)} · 缺失 ${fmt(conv.missing_count)}`}/>
        <MetricCard label="链路覆盖率" value={pct(conv.coverage,1)} tone={(conv.coverage||0)>=.9?'good':'warning'} detail="仅无并发歧义的单轮配对进入均值"/>
      </div>
    </Panel>
  </div>;
}
function EndpointsPanel({periodKey,start,end}:{periodKey:string;start:string;end:string}) {
  const [sort,setSort]=useState('failure_rate'); const [order,setOrder]=useState<'asc'|'desc'>('desc'); const [only,setOnly]=useState(''); const [q,setQ]=useState(''); const [method,setMethod]=useState('ALL'); const [page,setPage]=useState(1);
  const [selected,setSelected]=useState<PerformanceEndpoint|null>(null);
  const {data,loading,error,reload}=useAdminAsync(`endpoints-${periodKey}-${sort}-${order}-${only}-${q}-${page}`,()=>adminApiService.getPerformanceEndpoints({start,end,sort,order,only:only||undefined,q:q||undefined,page,page_size:30}));
  const rows=(data?.items||[]).filter(r=>method==='ALL'||r.method===method);
  const toggleSort=(key:string)=>{ if(sort===key) setOrder(current=>current==='asc'?'desc':'asc'); else { setSort(key); setOrder(key==='route'?'asc':'desc'); } setPage(1); };
  return <>
    <Panel title="接口性能排行" subtitle="点击表头即可排序，支持按路由名称搜索和查看单接口诊断；比例指标需结合样本量阅读。" actions={<Button size="sm" variant="flat" startContent={<RefreshCw className="h-4 w-4"/>} onPress={reload}>刷新</Button>}>
      <div className="admin-filter-bar">
        <Input size="sm" placeholder="搜索路由，例如 /u/login 或 /star/cs" aria-label="搜索接口" startContent={<Search className="h-4 w-4"/>} value={q} onValueChange={v=>{setQ(v);setPage(1);}} className="max-w-sm"/>
        <Select size="sm" aria-label="快捷视角" className="w-40" selectedKeys={[only||'all']} onSelectionChange={k=>{const v=String(Array.from(k)[0]);setOnly(v==='all'?'':v);setPage(1);}}><SelectItem key="all">全部接口</SelectItem><SelectItem key="impact">影响最大</SelectItem><SelectItem key="slow">最慢接口</SelectItem></Select>
        <Select size="sm" aria-label="请求方法" className="w-32" selectedKeys={[method]} onSelectionChange={k=>setMethod(String(Array.from(k)[0]||'ALL'))}>{['ALL','GET','POST','PUT','DELETE','PATCH'].map(v=><SelectItem key={v}>{v==='ALL'?'全部方法':v}</SelectItem>)}</Select>
        <span className="text-xs text-default-400">点击表头切换升序 / 降序</span>
      </div>
      {error ? <ErrorBlock error={error} onRetry={reload}/> : loading && !data ? <LoadingBlock/> : !rows.length ? <EmptyBlock text="没有匹配的接口数据" detail="可切换更长时间范围或调整筛选条件。"/> :
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>接口</th>
        <SortableTh label="请求" sortKey="requests" activeKey={sort} dir={order} onSort={toggleSort} align="end"/>
        <SortableTh label="技术失败" sortKey="failure" activeKey={sort} dir={order} onSort={toggleSort} align="end"/>
        <SortableTh label="失败率" sortKey="failure_rate" activeKey={sort} dir={order} onSort={toggleSort} align="end"/>
        <SortableTh label="业务拒绝数" sortKey="rejected" activeKey={sort} dir={order} onSort={toggleSort} align="end"/>
        <SortableTh label="平均" sortKey="avg_ms" activeKey={sort} dir={order} onSort={toggleSort} align="end"/>
        <SortableTh label="P95" sortKey="p95_ms" activeKey={sort} dir={order} onSort={toggleSort} align="end"/>
        <SortableTh label="P99" sortKey="p99_ms" activeKey={sort} dir={order} onSort={toggleSort} align="end"/>
        <SortableTh label="最大" sortKey="max_ms" activeKey={sort} dir={order} onSort={toggleSort} align="end"/><th/></tr></thead><tbody>{rows.map(r=><tr key={`${r.method}-${r.route}`} className="clickable-row" onClick={()=>setSelected(r)}><td><span className="admin-method-tag">{r.method}</span><code>{r.route}</code></td><td className="num">{fmt(r.requests)}</td><td className="num">{fmt(r.failure)}</td><td className="num"><span className={(r.failure_rate||0)>.01?'text-danger':'text-success'}>{pct(r.failure_rate)}</span></td><td className="num">{fmt(r.rejected)}</td><td className="num">{ms(r.avg_ms)}</td><td className="num">{ms(r.p95_ms)}</td><td className="num">{ms(r.p99_ms)}</td><td className="num">{ms(r.max_ms)}</td><td className="num"><ChevronRight className="ml-auto h-4 w-4 text-default-400"/></td></tr>)}</tbody></table></div>}
      {data && <div className="admin-pager"><span>共 {fmt(data.total)} 个接口</span><Button size="sm" variant="flat" isDisabled={page<=1} onPress={()=>setPage(p=>p-1)}>上一页</Button><span>{page}</span><Button size="sm" variant="flat" isDisabled={page*30>=data.total} onPress={()=>setPage(p=>p+1)}>下一页</Button></div>}
    </Panel>
    {selected && <EndpointDrawer endpoint={selected} start={start} end={end} onClose={()=>setSelected(null)}/>}
  </>;
}
function EndpointDrawer({endpoint,start,end,onClose}:{endpoint:PerformanceEndpoint;start:string;end:string;onClose:()=>void}) {
  const {data,loading,error,reload}=useAdminAsync(`end-detail-${endpoint.route}-${endpoint.method}-${start}-${end}`,()=>adminApiService.getPerformanceEndpoint({route:endpoint.route,method:endpoint.method,start,end}));
  useEffect(()=>{const fn=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};window.addEventListener('keydown',fn);return ()=>window.removeEventListener('keydown',fn);},[onClose]);
  return <div className="admin-drawer-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><aside className="admin-drawer" role="dialog" aria-modal="true" aria-label="接口性能诊断">
    <header><div><span className="admin-method-tag">{endpoint.method}</span><h2><code>{endpoint.route}</code></h2></div><button type="button" className="admin-icon-btn" onClick={onClose} aria-label="关闭诊断"><X className="h-4 w-4"/></button></header>
    <div className="admin-drawer-body">{error?<ErrorBlock error={error} onRetry={reload}/>:loading&&!data?<LoadingBlock/>:data&&<>
      <div className="admin-metric-grid compact"><MetricCard label="请求数" value={fmt(data.requests)}/><MetricCard label="技术失败率" value={pct(data.failure_rate)} tone={(data.failure_rate||0)>.01?'bad':'good'}/><MetricCard label="P95" value={ms(data.p95_ms)}/><MetricCard label="P99" value={ms(data.p99_ms)}/></div>
      <Panel title="趋势" subtitle="请求量随窗口变化"><Sparkline points={data.series.map(p=>({value:p.requests,label:dateTime(p.time)}))}/></Panel>
      <Panel title="拒绝/异常分类" subtitle="仅统计受控原因标签，不展示参数或正文">{data.errors.length===0?<EmptyBlock text="窗口内没有可分类异常"/>:<div className="admin-list-rows">{data.errors.map(e=><div className="admin-list-row" key={e.reason}><strong>{e.reason}</strong><div><b>{fmt(e.count)}</b></div></div>)}</div>}</Panel>
      <p className="admin-footnote">诊断仅展示该接口的聚合趋势与分类，低样本比例可能波动，不显示用户身份或请求内容。</p>
    </>}</div>
  </aside></div>;
}
function LoginPanel({periodKey,start,end}:{periodKey:string;start:string;end:string}) {
  const {data,loading,error,reload}=useAdminAsync(`login-${periodKey}`,()=>adminApiService.getPerformanceLogin({start,end}));
  const {key:sortKey,dir,toggleSort}=useTableSort('requests','desc');
  if(error)return <ErrorBlock error={error} onRetry={reload}/>;if(loading&&!data)return <LoadingBlock/>;if(!data)return null;
  const rows=sortRows(data.items,sortKey,dir);
  return <div className="space-y-5">
    <div className="admin-metric-grid">{(data.items.length?data.items:[{provider:'all',...data.total}]).map(p=><MetricCard key={p.provider} label={p.provider==='all'?'全部登录':loginLabel(p.provider)} value={pct(p.success_rate)} tone={(p.success_rate||1)>=.9?'good':'warning'} detail={`尝试 ${fmt(p.requests)} · 业务拒绝 ${fmt(p.rejected)} · 技术失败 ${fmt(p.failure)}`} icon={<Check className="h-4 w-4"/>}/>)}</div>
    <Panel title="登录结果明细" subtitle="登录成功只统计最终完成的请求；扫码状态轮询不单独计作一次登录。">
      {data.items.length===0?<EmptyBlock text="窗口内暂无登录统计" detail="请确认登录路由正在被访问，或切换到更长的时间范围。"/>:<div className="admin-table-wrap"><table className="admin-table"><thead><tr><SortableTh label="登录方式" sortKey="provider" activeKey={sortKey} dir={dir} onSort={toggleSort}/><SortableTh label="请求" sortKey="requests" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><SortableTh label="成功率" sortKey="success_rate" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><SortableTh label="拒绝" sortKey="rejected" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><SortableTh label="技术失败" sortKey="failure" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><SortableTh label="平均耗时" sortKey="avg_ms" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><SortableTh label="P95" sortKey="p95_ms" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><th>失败分类</th></tr></thead><tbody>{rows.map(p=><tr key={p.provider}><td>{loginLabel(p.provider)}</td><td className="num">{fmt(p.requests)}</td><td className="num">{pct(p.success_rate)}</td><td className="num">{fmt(p.rejected)}</td><td className="num">{fmt(p.failure)}</td><td className="num">{ms(p.avg_ms)}</td><td className="num">{ms(p.p95_ms)}</td><td>{formatExtra(p.extra)||'—'}</td></tr>)}</tbody></table></div>}
      <p className="admin-footnote">密码错误等用户输入问题属于业务拒绝，不会把系统健康状态误判为技术故障；异常增加可在原因分布中定位。</p>
    </Panel>
  </div>;
}
function LimitsPanel({periodKey,start,end}:{periodKey:string;start:string;end:string}) {
  const {data,loading,error,reload}=useAdminAsync(`limits-${periodKey}`,()=>adminApiService.getPerformanceLimits({start,end}));
  if(error)return <ErrorBlock error={error} onRetry={reload}/>;if(loading&&!data)return <LoadingBlock/>;if(!data)return null;
  const front=data.phases.front, back=data.phases.back;
  return <div className="space-y-5">
    <div className="admin-metric-grid compact">
      <MetricCard label="前置限速平均 / P95" value={ms(front?.avg_ms)} detail={`P95 ${ms(front?.p95_ms)} · ${fmt(front?.requests)} 次 · 放行 ${pct(front?.success_rate)}`} icon={<Gauge className="h-4 w-4"/>}/>
      <MetricCard label="后置计费平均 / P95" value={ms(back?.avg_ms)} detail={`P95 ${ms(back?.p95_ms)} · ${fmt(back?.requests)} 次 · 成功 ${pct(back?.success_rate)}`} icon={<Clock3 className="h-4 w-4"/>}/>
      <MetricCard label="有效提问确认" value={fmt(back?.value_sum)} detail={`仅后置成功计费累计额度消耗`} icon={<Check className="h-4 w-4"/>}/>
      <MetricCard label="缺失前置记录" value={fmt(back?.extra?.missing_pre)} tone={(back?.extra?.missing_pre||0)>0?'warning':'neutral'} detail="缺失会显示为未确认，不计入有效提问"/>
    </div>
    <Panel title="按模型耗时" subtitle="每个模型独立观察前置检查与后置处理的耗时和拒绝">
      {data.models.length===0?<EmptyBlock text="窗口内暂无模型限速记录"/>:<div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>阶段</th><th>模型</th><th className="num">请求</th><th className="num">成功</th><th className="num">拒绝</th><th className="num">平均</th><th className="num">P95</th><th className="num">P99</th><th>原因分类</th></tr></thead><tbody>{data.models.map(m=><tr key={`${m.phase}-${m.model}`}><td>{m.phase==='front'?'前置':'后置'}</td><td><code>{m.model}</code></td><td className="num">{fmt(m.requests)}</td><td className="num">{fmt(m.success)}</td><td className="num">{fmt(m.rejected)}</td><td className="num">{ms(m.avg_ms)}</td><td className="num">{ms(m.p95_ms)}</td><td className="num">{ms(m.p99_ms)}</td><td>{formatExtra(m.extra)||'—'}</td></tr>)}</tbody></table></div>}
    </Panel>
    <Panel title="阶段耗时拆分" subtitle="当前按前后置整体统计，分阶段细分由子记录按模型粒度汇总">
      {data.stages.length===0?<EmptyBlock text="暂无阶段细项，主要耗时指标仍可在上方查看"/>:<div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>阶段</th><th className="num">次数</th><th className="num">平均耗时</th><th className="num">P95</th></tr></thead><tbody>{data.stages.map(s=><tr key={s.stage}><td><code>{s.stage}</code></td><td className="num">{fmt(s.requests)}</td><td className="num">{ms(s.avg_ms)}</td><td className="num">{ms(s.p95_ms)}</td></tr>)}</tbody></table></div>}
      <p className="admin-footnote">平均与 P95 使用微秒级计时和可合并分桶；配置读取、黑名单或模型规则拦截属于业务结果，会与程序异常分开统计。</p>
    </Panel>
  </div>;
}
function ConversationsPanel({periodKey,start,end}:{periodKey:string;start:string;end:string}) {
  const {data,loading,error,reload}=useAdminAsync(`conv-${periodKey}`,()=>adminApiService.getPerformanceConversations({start,end}));
  if(error)return <ErrorBlock error={error} onRetry={reload}/>;if(loading&&!data)return <LoadingBlock/>;if(!data)return null;
  const t=data.total; const paired=t.paired_count||0; const gap=(t.ambiguous_count||0)+(t.missing_count||0);
  return <div className="space-y-5">
    <div className="admin-metric-grid compact"><MetricCard label="平均对话区间耗时" value={ms(t.avg_ms)} detail="后置进入时间 − 前置放行时间" tone={paired?'accent':'warning'}/><MetricCard label="P95 / P99" value={`${ms(t.p95_ms)} / ${ms(t.p99_ms)}`} detail={`可信样本 ${fmt(paired)}`}/><MetricCard label="配对覆盖率" value={pct(t.coverage,1)} tone={(t.coverage||0)>=.9?'good':'warning'} detail={`歧义 ${fmt(t.ambiguous_count)} · 缺失 ${fmt(t.missing_count)}`}/><MetricCard label="观察请求 / 缺口" value={fmt(t.requests)} detail={`已配对 ${fmt(paired)} · 未纳入可信均值 ${fmt(gap)}`}/></div>
    <Panel title="模型对话耗时排行" subtitle="不修改对话网关，仅采用 Star 后端可确认的无歧义单轮配对；并发无法确认的样本不计入均值。">
      {data.items.length===0?<EmptyBlock text="尚未形成可确认的对话前后置配对" detail="需要对话实际调用前置检查与后置计费；缺失和并发歧义会在记录后显示。"/>:<div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>模型</th><th className="num">配对样本</th><th className="num">平均区间</th><th className="num">P50</th><th className="num">P95</th><th className="num">P99</th><th className="num">覆盖率</th><th>未纳入分类</th></tr></thead><tbody>{data.items.map(m=><tr key={m.model}><td><code>{m.model}</code></td><td className="num">{fmt(m.paired_count)}</td><td className="num">{ms(m.avg_ms)}</td><td className="num">{ms(m.p50_ms)}</td><td className="num">{ms(m.p95_ms)}</td><td className="num">{ms(m.p99_ms)}</td><td className="num">{pct(m.coverage,1)}</td><td>{formatExtra(m.extra)||'—'}</td></tr>)}</tbody></table></div>}
      <div className="admin-callout"><strong>口径说明</strong><p>对话区间 = 后置进入耗时 − 前置放行耗时；包含模型请求及网关、网络区间。由于不修改网关且没有稳定单轮标识，同一用户/模型/会话并行时标记为歧义，不猜测配对。该数字是可确认样本的估算值，不代表全部模型推理时间，也不包含首字时间。</p></div>
    </Panel>
  </div>;
}
const RESOURCE_META:Record<string,{label:string;unit?:string}> = {
  'app.cpu_percent_x100':{label:'应用进程 CPU',unit:'percent'},'app.memory_bytes':{label:'应用进程内存',unit:'bytes'},
  'app.load1_x100':{label:'应用可见负载',unit:'plain'},'app.disk_used_percent_x100':{label:'应用可见磁盘使用率',unit:'percent'},
  'container.cpu_percent_x100':{label:'当前容器 CPU',unit:'percent'},'container.memory_bytes':{label:'容器内存使用',unit:'bytes'},
  'container.memory_limit_bytes':{label:'容器内存上限',unit:'bytes'},'mysql.pool.used':{label:'MySQL 连接池已用',unit:'plain'},
  'mysql.pool.idle':{label:'MySQL 连接池空闲',unit:'plain'},'mysql.pool.size':{label:'MySQL 连接池大小',unit:'plain'},
  'mysql.pool.overflow':{label:'MySQL 连接池溢出',unit:'plain'},'redis.ping_us':{label:'Redis ping',unit:'us'},
  'redis.memory_bytes':{label:'Redis 已用内存',unit:'bytes'},'redis.keyspace_hits_delta':{label:'Redis 采样区间命中',unit:'plain'},
  'redis.keyspace_misses_delta':{label:'Redis 采样区间未命中',unit:'plain'},
};
function ResourcesPanel({periodKey,start,end}:{periodKey:string;start:string;end:string}) {
  const {data,loading,error,reload}=useAdminAsync(`resources-${periodKey}`,()=>adminApiService.getPerformanceResources({start,end}));
  if(error)return <ErrorBlock error={error} onRetry={reload}/>;if(loading&&!data)return <LoadingBlock/>;if(!data)return null;
  const metrics=Object.entries(data.metrics).filter(([key])=>key!=='dependencies');
  const deps=(data.metrics.dependencies as unknown as Array<Record<string,any>> | undefined)||[];
  const value=(key:string,m:{value:number;unit:string})=>{ const meta=RESOURCE_META[key]; const unit=meta?.unit || m.unit; if(unit==='bytes'||key.endsWith('_bytes'))return bytes(m.value); if(unit==='percent'||unit==='percent100')return `${Number(m.value).toFixed(2)}%`; if(unit==='us')return ms(m.value/1000); if(key==='app.load1_x100')return (m.value).toFixed(2); return fmt(m.value,2); };
  return <div className="space-y-5">
    <Panel title="应用与当前容器" subtitle="仅使用当前应用可见的进程、cgroup、连接池和 Redis 信息，不部署宿主机采集服务。">
      {metrics.length===0?<EmptyBlock text="尚未收集到资源样本" detail="资源采样每 15 秒执行一次，首次落库后可能稍晚可见。"/>:<div className="admin-metric-grid"><MetricCard label="应用进程 CPU" value={value('app.cpu_percent_x100',data.metrics['app.cpu_percent_x100']||{value:NaN,unit:''})} detail={data.metrics['app.cpu_percent_x100']?dateTime(data.metrics['app.cpu_percent_x100'].at):'暂不可用'}/><MetricCard label="应用内存" value={value('app.memory_bytes',data.metrics['app.memory_bytes']||{value:NaN,unit:''})} detail={data.metrics['app.memory_bytes']?dateTime(data.metrics['app.memory_bytes'].at):'读取不可用'}/><MetricCard label="容器内存使用" value={value('container.memory_bytes',data.metrics['container.memory_bytes']||{value:NaN,unit:''})} detail={data.metrics['container.memory_limit_bytes']?`上限 ${bytes(data.metrics['container.memory_limit_bytes'].value)}`:'未暴露上限'}/><MetricCard label="Redis 内存" value={value('redis.memory_bytes',data.metrics['redis.memory_bytes']||{value:NaN,unit:''})} detail="来自现有 Redis connection info"/><MetricCard label="MySQL 连接池" value={data.metrics['mysql.pool.used']?fmt(data.metrics['mysql.pool.used'].value):'—'} detail={data.metrics['mysql.pool.size']?`池上限 ${fmt(data.metrics['mysql.pool.size'].value)} · 溢出 ${fmt(data.metrics['mysql.pool.overflow']?.value||0)}`:''}/></div>}
      <div className="admin-resource-list">{metrics.filter(([k])=>!['app.cpu_percent_x100','app.memory_bytes','container.memory_bytes','redis.memory_bytes','mysql.pool.used'].includes(k)).map(([k,m])=><div key={k}><span>{RESOURCE_META[k]?.label||k}</span><strong>{value(k,m)}</strong><small>{dateTime(m.at)}</small></div>)}</div>
      <p className="admin-footnote">容器指标来自当前运行容器的 cgroup。未部署的宿主机采集、网络 IO 等数据不会伪造显示。</p>
    </Panel>
    <Panel title="依赖调用" subtitle="数据库 SQL 与 Redis 命令的延迟和失败统计">
      {deps.length===0?<EmptyBlock text="暂无依赖调用聚合"/>:<div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>依赖</th><th>操作</th><th className="num">请求</th><th className="num">技术失败</th><th className="num">失败率</th><th className="num">平均</th><th className="num">P95</th></tr></thead><tbody>{deps.map(d=><tr key={`${d.name}-${d.operation}`}><td>{d.name==='mysql'?'MySQL':d.name==='redis'?'Redis':d.name}</td><td><code>{d.operation}</code></td><td className="num">{fmt(d.requests)}</td><td className="num">{fmt(d.failure)}</td><td className="num">{pct(d.failure_rate)}</td><td className="num">{ms(d.avg_ms)}</td><td className="num">{ms(d.p95_ms)}</td></tr>)}</tbody></table></div>}
    </Panel>
  </div>;
}
function JobsPanel({periodKey,start,end}:{periodKey:string;start:string;end:string}) {
  const {data,loading,error,reload}=useAdminAsync(`jobs-${periodKey}`,()=>adminApiService.getPerformanceJobs({start,end}));
  const {key:sortKey,dir,toggleSort}=useTableSort('failure','desc');
  if(error)return <ErrorBlock error={error} onRetry={reload}/>;if(loading&&!data)return <LoadingBlock/>;if(!data)return null;
  const rows=sortRows(data.items,sortKey,dir);
  return <Panel title="定时任务健康" subtitle="每项任务的实际执行次数、失败、错过及并发跳过；点击表头排序">
    {data.items.length===0?<EmptyBlock text="暂无任务执行样本"/>:<div className="admin-table-wrap"><table className="admin-table"><thead><tr><SortableTh label="任务标识" sortKey="job_id" activeKey={sortKey} dir={dir} onSort={toggleSort}/><SortableTh label="执行" sortKey="count" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><SortableTh label="成功" sortKey="success" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><SortableTh label="失败" sortKey="failure" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><SortableTh label="错过/跳过" sortKey="skipped" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><SortableTh label="平均耗时" sortKey="avg_ms" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><SortableTh label="P95" sortKey="p95_ms" activeKey={sortKey} dir={dir} onSort={toggleSort} align="end"/><th>最近更新</th></tr></thead><tbody>{rows.map(j=><tr key={j.job_id}><td><code>{j.job_id}</code></td><td className="num">{fmt(j.count)}</td><td className="num">{fmt(j.success)}</td><td className="num"><span className={j.failure?'text-danger':''}>{fmt(j.failure)}</span></td><td className="num">{fmt(j.skipped)}</td><td className="num">{ms(j.avg_ms)}</td><td className="num">{ms(j.p95_ms)}</td><td>{dateTime(j.last_at)}</td></tr>)}</tbody></table></div>}
    <p className="admin-footnote">任务指标每 5 秒随批量汇总落库；错过执行说明调度延迟或任务阻塞，请结合运行日志与应用资源排查。</p>
  </Panel>;
}
function BusinessPanel({periodKey,start,end}:{periodKey:string;start:string;end:string}) {
  const {data,loading,error,reload}=useAdminAsync(`biz-${periodKey}`,()=>adminApiService.getPerformanceBusiness({start,end}));
  if(error)return <ErrorBlock error={error} onRetry={reload}/>;if(loading&&!data)return <LoadingBlock/>;if(!data)return null;
  return <div className="space-y-5"><div className="admin-metric-grid">{data.chains.map(c=><MetricCard key={c.name} label={`${c.name}链路请求`} value={fmt(c.requests)} detail={`成功率 ${pct(c.success_rate)} · 技术失败 ${fmt(c.failure)} · P95 ${ms(c.p95_ms)}`} tone={(c.failure_rate||0)>.01?'warning':'neutral'}/>)}</div>
    <Panel title="业务链路可用性" subtitle="按主要用户请求前缀归类，支付与兑换的具体业务结果仍以订单中心作为最终依据。">
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>链路</th><th className="num">请求</th><th className="num">成功</th><th className="num">业务拒绝</th><th className="num">技术失败</th><th className="num">成功率</th><th className="num">平均</th><th className="num">P95</th></tr></thead><tbody>{data.chains.map(c=><tr key={c.name}><td>{c.name}</td><td className="num">{fmt(c.requests)}</td><td className="num">{fmt(c.success)}</td><td className="num">{fmt(c.rejected)}</td><td className="num">{fmt(c.failure)}</td><td className="num">{pct(c.success_rate)}</td><td className="num">{ms(c.avg_ms)}</td><td className="num">{ms(c.p95_ms)}</td></tr>)}</tbody></table></div>
      <p className="admin-footnote">AI 客服任务在现有后台也有独立数据；本页主要观察 HTTP 层成功率。支付到账金额、退款和客服正文不会写入性能聚合。</p>
    </Panel>
  </div>;
}
function AlertsPanel({periodKey,onOpenTab}:{periodKey:string;onOpenTab:(tab:string)=>void}) {
  const {data,loading,error,reload}=useAdminAsync<{alerts:PerformanceAlert[];history?:PerformanceAlertEvent[]}>(periodKey,()=>adminApiService.getPerformanceAlerts(),true);
  const [busy,setBusy]=useState(''); const [message,setMessage]=useState('');
  const act=async(alert:PerformanceAlert, action:'ack'|'silence')=>{ setBusy(alert.key); setMessage(''); try{ await adminApiService.alertAction({key:alert.key,action,seconds:action==='silence'?900:undefined}); setMessage(action==='ack'?'已确认该告警':'已静默该告警 15 分钟'); reload(); }catch(e){setMessage(e instanceof Error?e.message:'操作失败');}finally{setBusy('');} };
  if(error)return <ErrorBlock error={error} onRetry={reload}/>;if(loading&&!data)return <LoadingBlock/>;if(!data)return null;
  return <div className="space-y-4">
    <div className="admin-callout"><strong>确认与静默仅用于协同值班</strong><p>告警来自最近 1 小时的聚合指标；确认和静默写入 Redis 临时状态，不会更改业务数据或关闭采集。</p></div>
    {message&&<div className="admin-toast-inline" role="status">{message}</div>}
    {data.alerts.length===0?<EmptyBlock text="目前没有触发中的性能告警" detail="请继续保持观察；临时阈值可在采集设置中调整。"/>:data.alerts.map(a=><div key={a.key} className={`admin-alert-card is-${a.level}`}><div><AlertTriangle className="h-5 w-5"/><div><h3>{a.title} <button type="button" className="admin-link" onClick={()=>{ const target=a.key.startsWith('limit')?'limits':a.key==='conversation_missing'?'conversations':a.key.startsWith('login')?'login':'endpoints'; onOpenTab(target); }}>查看分析 →</button></h3><p>{a.detail}</p><small>{a.acknowledged?`${a.ack_by||'管理员'} 已确认 · ${dateTime(a.ack_at)}`:'尚未确认'}</small></div></div><div className="admin-alert-actions"><Button size="sm" variant="flat" isLoading={busy===a.key} onPress={()=>void act(a,'ack')} isDisabled={Boolean(a.acknowledged)}>确认</Button><Button size="sm" variant="light" isLoading={busy===a.key} onPress={()=>void act(a,'silence')} isDisabled={Boolean(a.acknowledged)}>静默 15 分钟</Button></div></div>)}
    {data.history && data.history.length>0 && <Panel title="最近告警事件" subtitle="仅记录状态变化，不在每次评估时重复刷通知"><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>时间</th><th>状态</th><th>告警</th><th>说明</th></tr></thead><tbody>{data.history.slice(0,12).map((h,i)=><tr key={h.key+h.at+i}><td>{dateTime(h.at)}</td><td>{h.action==='recovered'?'已恢复':'已触发'}</td><td>{h.title}</td><td>{h.detail}</td></tr>)}</tbody></table></div></Panel>}
  </div>;
}
function SettingsPanel() {
  const {data,loading,error,reload}=useAdminAsync<{config:PerformanceSettings}>('settings',()=>adminApiService.getPerformanceSettings());
  const [form,setForm]=useState<PerformanceSettings|null>(null); const [saving,setSaving]=useState(false); const [message,setMessage]=useState('');
  useEffect(()=>{if(data?.config)setForm(data.config);},[data]);
  if(error)return <ErrorBlock error={error} onRetry={reload}/>;if(loading&&!form)return <LoadingBlock/>;if(!form)return null;
  const field=(key:'api_seconds'|'resource_seconds'|'flush_seconds'|'cooldown_seconds'|'limit_p95_ms', label:string,min:number,max:number)=><label className="admin-input-field"><span>{label}</span><Input type="number" size="sm" min={min} max={max} value={String(form[key])} onValueChange={v=>{const n=Number(v);if(Number.isFinite(n))setForm({...form,[key]:n});}}/></label>;
  const rate=(key:'failure_rate_threshold'|'ai_failure_rate', label:string)=><label className="admin-input-field"><span>{label}</span><Input type="number" size="sm" min={0} max={100} value={String(form[key])} onValueChange={v=>{const n=Number(v);if(Number.isFinite(n))setForm({...form,[key]:n});}}/></label>;
  const save=async()=>{setSaving(true);setMessage('');try{const res=await adminApiService.savePerformanceSettings(form);setForm(res.config);setMessage('采集与告警设置已保存，将在后续业务周期生效。');}catch(e){setMessage(e instanceof Error?e.message:'保存失败');}finally{setSaving(false);}};
  return <Panel title="采集、留存与告警阈值" subtitle="只影响性能统计系统，不改变业务请求行为；保存需具备独立配置权限。" actions={<Button color="primary" size="sm" isLoading={saving} onPress={()=>void save()}>保存设置</Button>}>
    <div className="admin-form-grid">{field('api_seconds','API 指标刷新秒数 (2-60)',2,60)}{field('resource_seconds','资源采样间隔秒数 (5-300)',5,300)}{field('flush_seconds','聚合落库间隔秒数 (2-60)',2,60)}{field('cooldown_seconds','告警冷却秒数 (30-3600)',30,3600)}{rate('failure_rate_threshold','技术失败率告警阈值 (0-1)')}{rate('ai_failure_rate','AI 失败率告警阈值 (0-1)')}{field('limit_p95_ms','前置限速 P95 阈值 ms (5-10000)',5,10000)}
    <label className="admin-check-field"><Switch size="sm" isSelected={form.alert_enabled} onValueChange={v=>setForm({...form,alert_enabled:v})}/> 启用站内告警</label><label className="admin-check-field"><Switch size="sm" isSelected={form.external_alert} onValueChange={v=>setForm({...form,external_alert:v})}/> 严重告警外发（可选，默认关闭）</label></div>
    <div className="admin-callout"><strong>留存量</strong><p>1 分钟聚合保留 1 天，5 分钟聚合保留 7 天，小时聚合保留 90 天，日聚合保留 365 天。原始请求不保存，不在普通业务请求中同步写数据库。</p></div>
    {message&&<div className="admin-toast-inline" role="status">{message}</div>}
  </Panel>;
}
function rangeSeconds(period:{start:string;end:string}) { const msDiff=new Date(period.end).getTime()-new Date(period.start).getTime(); return Math.max(1,msDiff/1000); }
function formatUptime(seconds:number){ const d=Math.floor(seconds/86400),h=Math.floor(seconds%86400/3600),m=Math.floor(seconds%3600/60); return d?`${d} 天 ${h} 小时`:`${h} 小时 ${m} 分`; }
function loginLabel(provider:string){ return ({password:'账号密码',wechat:'微信授权',qr:'扫码登录',admin:'管理员登录',distributor:'分销商登录',all:'全部'})[provider]||provider; }
function formatExtra(extra?:Record<string,number>){ if(!extra)return ''; return Object.entries(extra).filter(([k])=>!k.startsWith('_')).sort((a,b)=>b[1]-a[1]).slice(0,4).map(([k,v])=>v>0?`${k} ${fmt(v)}`:null).filter(Boolean).join(' · '); }
