import axios from 'axios';
import type { AxiosInstance } from 'axios';
import { storage } from '../config';
import type { Withdrawal, WalletResponse } from './walletApi';

export type WithdrawalStatus = 'pending' | 'processing' | 'paid' | 'rejected';
export interface AdminWithdrawalQuery { status?: WithdrawalStatus | ''; distributor_id?: number; current_page?: number; page_size?: number; }
export interface WithdrawalPage { rows: Withdrawal[]; total: number; }
const api: AxiosInstance = axios.create({ baseURL: process.env.REACT_APP_API_BASE_URL || '', timeout: 30000, headers: { 'Content-Type': 'application/json' } });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem(storage.tokenKey || 'admin_token');
  if (token) config.headers.admin_token = token;
  return config;
});
const checked = <T,>(response: WalletResponse<T>): WalletResponse<T> => {
  if (response.code !== 20000) throw new Error(response.msg || '操作失败');
  return response;
};
export const adminWalletApi = {
  list: async (params: AdminWithdrawalQuery = {}) => checked(await api.get<WalletResponse<Withdrawal[]>>('/star/withdrawals', { params }).then((response) => response.data)),
  update: async (data: { id: number; status: Exclude<WithdrawalStatus, 'pending'>; reject_reason?: string; payment_reference?: string }) => checked(await api.put<WalletResponse<Withdrawal>>('/star/withdrawals', data).then((response) => response.data)),
};
export default adminWalletApi;
