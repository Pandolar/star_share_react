import axios from 'axios';

export interface Withdrawal { id:number; distributor_id:number; amount:string; recipient_type:'alipay'|'wechat'; recipient_snapshot:Record<string,string>; status:'pending'|'processing'|'paid'|'rejected'; request_key:string; reject_reason?:string|null; payment_reference?:string|null; paid_at?:string|null; created_at?:string|null; }
export interface WalletSummary { available:string; transferable:string; pending:string; paid:string; transferred:string; earned_net:string; sub_share:string; balance:string; can_withdraw:boolean; can_transfer:boolean; min_amount:string; is_sub:boolean; }
export interface WalletResponse<T=any> { code:number; msg?:string; data?:T; total?:number; }
const api = axios.create({ baseURL:'/star/distributor', headers:{'Content-Type':'application/json'} });
api.interceptors.request.use((config) => { const token=localStorage.getItem('dtoken'); if(token) config.headers.dtoken=token; return config; });
export const walletApi = {
  wallet: async () => (await api.get<WalletResponse<WalletSummary>>('/wallet')).data,
  transfer: async (data:{amount:string|number; request_key:string}) => (await api.post<WalletResponse<any>>('/transfer',data)).data,
  list: async (params: {status?:string; current_page?:number; page_size?:number} = {}) => (await api.get<WalletResponse<Withdrawal[]>>('/withdrawals',{params})).data,
  create: async (data:{amount:string|number; recipient_type:'alipay'|'wechat'; recipient:Record<string,string>; request_key:string}) => (await api.post<WalletResponse<Withdrawal>>('/withdrawals',data)).data,
};
export default walletApi;
