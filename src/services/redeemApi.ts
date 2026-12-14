import config from '../config';
import { getCookie } from '../utils/cookies';
export const PENDING_REDEEM_CODE_KEY = 'pending_redeem_cdk';

interface ApiResponse<T> {
  code: number;
  msg: string;
  data: T;
}

export interface RedeemPreview {
  package_name: string;
  period_text: string;
  expires_at?: string | null;
}

export const redeemPreviewApi = {
  preview: async (cdk: string): Promise<ApiResponse<RedeemPreview>> => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), config.api.timeout);
    try {
      const response = await fetch('/u/redeem/preview', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          xuserid: getCookie('xuserid') || '',
          xtoken: getCookie('xtoken') || '',
          xy_uuid_token: getCookie('xy_uuid_token') || '',
        },
        body: JSON.stringify({ cdk }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(response.status === 401 ? '登录状态已失效，请重新登录' : `HTTP Error: ${response.status}`);
      return await response.json() as ApiResponse<RedeemPreview>;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw new Error('请求超时');
      throw error instanceof Error ? error : new Error('网络错误');
    } finally {
      window.clearTimeout(timeoutId);
    }
  },
};
