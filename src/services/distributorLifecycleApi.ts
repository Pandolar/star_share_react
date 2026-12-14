import axios from 'axios';
import { storage } from '../config';

const client = axios.create({ baseURL: process.env.REACT_APP_API_BASE_URL || '', timeout: 30000 });
client.interceptors.request.use((config) => {
  const token = localStorage.getItem(storage.tokenKey || 'admin_token');
  if (token) config.headers.admin_token = token;
  return config;
});

export interface LifecycleRisk { balance: number; settlement?: { pending: number; available: number }; unresolved_cdk_stock: number; active_children: number; open_orders: number; exclusive_members: number; sites: number; }
export interface LifecycleDetail { distributor: Record<string, any>; risks: LifecycleRisk; sites: Array<Record<string, any>>; }
function unwrap<T>(response: {data: {code: number; msg?: string; data: T}}): T {
  if (response.data.code !== 20000) throw new Error(response.data.msg || '操作失败');
  return response.data.data;
}

const distributorLifecycleApi = {
  detail: async (id: number) => unwrap<LifecycleDetail>(await client.get(`/star/distributor/lifecycle?id=${id}`)),
  create: async (payload: Record<string, unknown>) => unwrap<{ distributor: Record<string, any>; site_id: number }>(await client.post('/star/distributor/lifecycle', payload)),
  action: async (id: number, action: string, payload: Record<string, unknown> = {}) => unwrap<Record<string, any>>(await client.put('/star/distributor/lifecycle', { id, action, ...payload })),
};
export default distributorLifecycleApi;
