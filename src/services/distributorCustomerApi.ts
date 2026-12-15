import axios from 'axios';
import type { SpreadQuote } from '../types/site';

export interface Customer { id:number; username?:string; email?:string; tel?:string; status:number; membership_type:string; registration_site_id?:number; site_name?:string; created_at?:string; orders_count:number; paid_total?:string; paid_count?:number; redeemed_count?:number; last_paid_at?:string; packages:Array<{id:number;package_name?:string;status:string;way:string;created_at?:string;expires_at?:string|null}> }
export interface CustomerResult { items:Customer[]; summary:{customers:number;active:number;today?:number;paid_customers?:number;redeemed_customers?:number}; total:number }
export interface SellerOrder { id:number; order_id:string; user_id?:number|null; username?:string; package_name?:string; status:string; amount:string; payment_method?:string; kind:'cash'|'cdk'; cdk_id?:number; site_id?:number; site_name?:string; created_at?:string; paid_at?:string; income?:string; quote?:SpreadQuote|null; sub_income?:string|null }
export interface OrderResult { items:SellerOrder[]; summary:{orders:number;cash:number;cdk:number;cash_amount?:string}; total:number }

const api = axios.create({baseURL:'/star/distributor',headers:{'Content-Type':'application/json'},timeout:30000});
api.interceptors.request.use(config => { const token=localStorage.getItem('dtoken'); if(token) config.headers.dtoken=token; return config; });
const unwrap = <T,>(response:{data:{code:number;data:T;msg?:string}}):T => { if(response.data.code !== 20000) throw new Error(response.data.msg || '请求失败'); return response.data.data; };
export const distributorCustomerApi = {
  async list(params:Record<string,unknown>={}) { return unwrap<CustomerResult>(await api.get('/customers',{params})); },
  async detail(id:number) { return unwrap<CustomerResult>(await api.get('/customers',{params:{id}})); },
  async orders(params:Record<string,unknown>={}) { return unwrap<OrderResult>(await api.get('/orders',{params})); },
};
const adminApi = axios.create({baseURL:'',headers:{'Content-Type':'application/json'},timeout:30000});
adminApi.interceptors.request.use(config => { const token=localStorage.getItem('admin_token'); if(token) config.headers.admin_token=token; return config; });
export const adminDistributorCustomerApi = {
  async list(params:Record<string,unknown>={}) { return unwrap<CustomerResult>(await adminApi.get('/star/distributor-customers',{params})); },
  async orders(params:Record<string,unknown>={}) { return unwrap<OrderResult>(await adminApi.get('/star/distributor-orders',{params})); },
};
