import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Spinner, Tab, Tabs } from '@heroui/react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, ChevronsUpDown, RefreshCw } from 'lucide-react';

export const fmt = (value: number | null | undefined, digits=0) => value == null || Number.isNaN(value) ? '—' : new Intl.NumberFormat('zh-CN',{maximumFractionDigits:digits,minimumFractionDigits:0}).format(value);
export const pct = (value: number | null | undefined, digits=2) => value == null ? '—' : `${(value*100).toFixed(digits)}%`;
export const ms = (value: number | null | undefined) => value == null ? '—' : value >= 1000 ? `${(value/1000).toFixed(2)} s` : `${value.toFixed(value < 10 ? 1 : 0)} ms`;
export const bytes = (value: number | null | undefined) => {
  if (value == null) return '—';
  const units = ['B','KB','MB','GB','TB']; let n = value; let i=0; while(n >= 1024 && i<units.length-1){n/=1024;i++;} return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
};
export const dateTime = (value?: string|null) => {
  if (!value) return '—'; const d = new Date(value); if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZone:'Asia/Shanghai'}).format(d);
};

export const AdminPageTitle: React.FC<{title:string; description?:string; actions?:React.ReactNode; icon?:React.ReactNode}> = ({title,description,actions,icon}) => (
  <div className="admin-page-head">
    <div className="min-w-0"><h1 className="admin-page-title">{icon}{title}</h1>{description && <p className="admin-page-desc">{description}</p>}</div>
    {actions && <div className="admin-page-actions">{actions}</div>}
  </div>
);

export const Panel: React.FC<{title?:React.ReactNode; subtitle?:string; actions?:React.ReactNode; children:React.ReactNode; className?:string}> = ({title,subtitle,actions,children,className=''}) => (
  <section className={`admin-panel ${className}`}>
    {(title || actions) && <div className="admin-panel-head"><div><h2 className="admin-panel-title">{title}</h2>{subtitle && <p className="admin-panel-subtitle">{subtitle}</p>}</div>{actions && <div className="admin-panel-actions">{actions}</div>}</div>}
    <div className="admin-panel-body">{children}</div>
  </section>
);

export const MetricCard: React.FC<{label:string; value:React.ReactNode; detail?:React.ReactNode; tone?:'neutral'|'good'|'warning'|'bad'|'accent'; icon?:React.ReactNode}> = ({label,value,detail,tone='neutral',icon}) => (
  <div className={`admin-metric-card tone-${tone}`}><div className="admin-metric-top"><span>{label}</span>{icon}</div><strong>{value}</strong>{detail && <small>{detail}</small>}</div>
);

export const LoadingBlock: React.FC<{label?:string}> = ({label='正在加载数据…'}) => <div className="admin-state-block" role="status"><Spinner size="sm" color="primary"/><span>{label}</span></div>;
export const EmptyBlock: React.FC<{text:string; detail?:string}> = ({text,detail}) => <div className="admin-state-block"><CheckCircle2 className="h-5 w-5 opacity-50"/><div><strong>{text}</strong>{detail && <p>{detail}</p>}</div></div>;
export const ErrorBlock: React.FC<{error:string; onRetry?:()=>void}> = ({error,onRetry}) => <div className="admin-state-block is-error"><AlertTriangle className="h-5 w-5"/><div><strong>加载失败</strong><p>{error}</p></div>{onRetry && <Button size="sm" variant="flat" startContent={<RefreshCw className="h-3.5 w-3.5"/>} onPress={onRetry}>重试</Button>}</div>;
/** 后台统一的状态标签：同一尺寸，按语义取色。 */
export const StatusChip: React.FC<{ tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'accent'; children: React.ReactNode; className?: string }> = ({ tone = 'neutral', children, className = '' }) => (
  <span className={`admin-chip tone-${tone} ${className}`}>{children}</span>
);

export const Sparkline: React.FC<{points:{value:number|null; label?:string}[]; height?:number; color?:string; empty?:string}> = ({points,height=140,empty='所选时段暂无采集数据'}) => {
  const gradientId = React.useId().replace(/:/g,'');
  const values = points.map(p=>p.value).filter((v):v is number => v != null && Number.isFinite(v));
  if (!values.length) return <div className="admin-chart-empty" style={{height}}>{empty}</div>;
  const width=640; const pad=14; const max=Math.max(1,...values)*1.12; const min=Math.min(0,...values);
  const coords=points.map((p,i)=>p.value == null ? null : [pad + (points.length===1?width/2-pad:i*(width-pad*2)/(points.length-1)), height-pad - ((p.value-min)/(max-min||1))*(height-pad*2)] as [number,number]).filter(Boolean) as [number,number][];
  if (!coords.length) return <div className="admin-chart-empty" style={{height}}>{empty}</div>;
  const path = coords.map(([x,y],i)=>`${i?'L':'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const id=`spark-${gradientId}`;
  const area = `${path} L ${coords[coords.length-1][0]},${height-pad} L ${coords[0][0]},${height-pad} Z`;
  return <div className="admin-sparkline-wrap"><svg viewBox={`0 0 ${width} ${height}`} className="admin-sparkline" role="img" aria-label="趋势图">
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity=".20"/><stop offset="100%" stopColor="currentColor" stopOpacity=".02"/></linearGradient></defs>
    {[0.25,0.5,0.75].map(r=><line key={r} x1={pad} x2={width-pad} y1={pad+(height-pad*2)*r} y2={pad+(height-pad*2)*r} stroke="currentColor" strokeOpacity=".10" strokeDasharray="3 4"/>)}
    <path d={area} fill={`url(#${id})`}/><path d={path} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
    {coords.map(([x,y],i)=><circle key={i} cx={x} cy={y} r={points.length<20?2.2:1.2} fill="currentColor"><title>{points[i]?.label ? `${points[i].label}: ${points[i].value}` : String(points[i]?.value)}</title></circle>)}
  </svg><div className="admin-chart-labels"><span>{points[0]?.label || '开始'}</span><span>{points[Math.floor(points.length/2)]?.label || ''}</span><span>{points[points.length-1]?.label || '现在'}</span></div></div>;
};

export const SegmentedTabs: React.FC<{items:{key:string;label:string;count?:number}[]; value:string; onChange:(key:string)=>void; ariaLabel?:string}> = ({items,value,onChange,ariaLabel}) => (
  <Tabs
    aria-label={ariaLabel || '切换页签'}
    selectedKey={value}
    onSelectionChange={(key) => onChange(String(key))}
    variant="solid"
    color="primary"
    size="sm"
    classNames={{
      base: 'w-full',
      tabList: 'w-fit max-w-full flex-nowrap overflow-x-auto bg-default-100/80 p-1',
      tab: 'h-8 px-3 text-default-600 data-[selected=true]:text-primary-foreground',
      tabContent: 'text-[13px] font-medium',
      cursor: 'bg-primary shadow-sm',
      panel: 'hidden',
    }}
  >
    {items.map(item => (
      <Tab
        key={item.key}
        title={<span className="inline-flex items-center gap-1.5 whitespace-nowrap">{item.label}{item.count != null && <span className="rounded-full bg-default-200/80 px-1.5 text-[10px] leading-4 text-default-600">{item.count}</span>}</span>}
      />
    ))}
  </Tabs>
);

export const AdminCenterTabs: React.FC<{items:{key:string;label:string;path:string}[]; value:string}> = ({items,value}) => {
  const navigate = useNavigate();
  return (
    <Tabs
      aria-label="数据中心切换"
      selectedKey={value}
      onSelectionChange={(key) => { const item = items.find(i => i.key === String(key)); if (item) navigate(item.path); }}
      variant="solid"
      color="primary"
      size="sm"
      classNames={{ base: 'w-fit', tabList: 'bg-default-100/80 p-1', tab: 'h-8 px-4 text-default-600 data-[selected=true]:text-primary-foreground', cursor: 'bg-primary shadow-sm', panel: 'hidden' }}
    >
      {items.map(item => <Tab key={item.key} title={<span className="whitespace-nowrap font-medium">{item.label}</span>} />)}
    </Tabs>
  );
};

export type SortDirection = 'asc' | 'desc';
export const useTableSort = (initialKey: string, initialDir: SortDirection = 'desc') => {
  const [state, setState] = useState<{ key: string; dir: SortDirection }>({ key: initialKey, dir: initialDir });
  const toggleSort = (key: string) => setState(current => current.key === key
    ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
    : { key, dir: ['route', 'model', 'name', 'provider', 'job_id', 'stage', 'date', 'phase'].includes(key) ? 'asc' : 'desc' });
  return { ...state, toggleSort };
};

export const sortRows = <T,>(rows: T[], key: string | null, dir: SortDirection, value?: (row: T) => string | number | null | undefined): T[] => {
  if (!key) return rows;
  const get = value || ((row: T) => (row as Record<string, unknown>)[key] as string | number | null | undefined);
  return [...rows].sort((a, b) => {
    const left = get(a); const right = get(b);
    if (left == null && right == null) return 0;
    if (left == null) return 1;
    if (right == null) return -1;
    const result = typeof left === 'number' && typeof right === 'number'
      ? left - right
      : String(left).localeCompare(String(right), 'zh-CN', { numeric: true, sensitivity: 'base' });
    return dir === 'asc' ? result : -result;
  });
};

export const SortableTh: React.FC<{
  label: React.ReactNode;
  sortKey: string;
  activeKey: string | null;
  dir: SortDirection;
  onSort: (key: string) => void;
  className?: string;
  align?: 'start' | 'end';
}> = ({ label, sortKey, activeKey, dir, onSort, className = '', align = 'start' }) => {
  const active = activeKey === sortKey;
  const Icon = !active ? ChevronsUpDown : dir === 'asc' ? ChevronUp : ChevronDown;
  return (
    <th className={`${align === 'end' ? 'num ' : ''}${className}`} aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className={`admin-sort-btn ${active ? 'is-active' : ''}`} onClick={() => onSort(sortKey)}>
        <span>{label}</span><Icon className="h-3.5 w-3.5" aria-hidden="true"/>
      </button>
    </th>
  );
};

export const BarDistribution: React.FC<{items:{label:string;value:number;color?:string}[]}> = ({items}) => {
  const total = items.reduce((s,i)=>s+i.value,0);
  if (!total) return <div className="admin-chart-empty" style={{height:100}}>暂无分布数据</div>;
  return <div className="admin-bars">{items.map((item,i)=><div className="admin-bar-row" key={item.label}><span>{item.label}</span><div className="admin-bar-track"><div className="admin-bar-fill" style={{width:`${Math.max(1.5,item.value/total*100)}%`, background:`var(--c${(i%6)+1})`}}/></div><strong>{fmt(item.value)}</strong><small>{pct(item.value/total,1)}</small></div>)}</div>;
};
