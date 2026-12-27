export type PerformanceRange = { start?: string; end?: string };
export interface Aggregate { requests:number; success:number; failure:number; rejected:number; unknown:number; success_rate:number|null; failure_rate:number|null; rejection_rate:number|null; avg_ms:number|null; p50_ms:number|null; p95_ms:number|null; p99_ms:number|null; max_ms:number|null; extra:Record<string,number>; value_sum?:number; samples?:number; }
export interface PerformanceAlert { key:string; level:'warning'|'error'|string; title:string; detail:string; value?:number|null; acknowledged?:boolean; ack_by?:string; ack_at?:string; }
export interface PerformanceAlertEvent { key:string; action:'opened'|'recovered'; level?:string|null; title:string; detail:string; at:string; }
export interface ConversationAggregate extends Aggregate { paired_count:number; ambiguous_count:number; missing_count:number; coverage:number|null; }
export interface PerformanceSummaryData { period:{start:string;end:string}; metrics:{api:Aggregate; login:Aggregate; limit:Aggregate; conversation:ConversationAggregate; logins:Array<Aggregate & {provider:string}>; limits:Record<string,Aggregate>}; alerts:PerformanceAlert[]; runtime:Record<string,any>; generated_at:string; }
export interface PerformanceTrendItem { time:string; requests:number; success:number; failure:number; rejected:number; avg_ms:number|null; p95_ms:number|null; }
export interface PerformanceEndpoint extends Aggregate { route:string; method:string; }
export interface PerformanceSettings { api_seconds:number; resource_seconds:number; flush_seconds:number; alert_enabled:boolean; failure_rate_threshold:number; login_drop_pp:number; limit_p95_ms:number; ai_failure_rate:number; cooldown_seconds:number; external_alert:boolean; retention:Record<string,number>; }
