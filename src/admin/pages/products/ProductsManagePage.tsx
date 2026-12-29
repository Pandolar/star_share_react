import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Copy, KeyRound, Layers, Plus, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import csProductApi, { type CsAgentAccess, type CsProduct } from '../../../services/csProductApi';
import {
  DataTable,
  EmptyState,
  ErrorState,
  FormField,
  InfoGrid,
  LoadingState,
  PageHeader,
  type AdminColumnMeta,
} from '../../components';
import {
  adminToast,
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Checkbox,
  CodeBlock,
  ConfirmDialog,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  type ConfirmRequest,
} from '../../ui';

type Draft = {
  id?: number;
  key: string;
  name: string;
  domains: string;
  app_key: string;
  dataset_id: string;
  dataset_key: string;
  contextUrl: string;
  contextSecret: string;
  autoRefresh: boolean;
  personaName: string;
  personaTone: string;
  personaForbidden: string;
  personaEscalate: string;
  overrideText: string;
  status: 'active' | 'disabled';
  sdk: boolean;
  iframe: boolean;
  rest: boolean;
};

interface TroubleshootingItem {
  symptom: string;
  resolution: string;
}

const TROUBLESHOOTING_ROWS: TroubleshootingItem[] = [
  {
    symptom: '缺少 X-CS-Key',
    resolution: 'SDK/iframe 的 product 参数与后台 widget_key 不匹配；重新复制接入代码',
  },
  {
    symptom: '签名校验失败',
    resolution: '产品服务端密钥与后台不一致，或刚轮换过；用一次性下发的新密钥更新',
  },
  {
    symptom: '签名已过期',
    resolution: '服务器时间偏差超过 5 分钟，校准 NTP',
  },
  {
    symptom: '来源域名未在允许列表',
    resolution: '在「允许域名」补充该站点域名，支持 *.example.com',
  },
  {
    symptom: '该产品客服已停用',
    resolution: '后台产品状态改为启用',
  },
  {
    symptom: 'AI 不回复',
    resolution: '未填写 Dify 应用 key，或该应用在 Dify 侧停用；未配置时只提供人工客服',
  },
  {
    symptom: '知识答非所问',
    resolution: '本产品 dataset_id 与 Dify 应用的检索库不一致；核对应用绑定的知识库',
  },
  {
    symptom: '坐席收不到会话',
    resolution: '工作台产品筛选选的是其它产品；切到「全部产品」或在列表筛选本产品',
  },
];

const REST_ENDPOINTS: Array<[string, string]> = [
  ['POST /star-api/cs/token', '产品后端换取 15 分钟用户令牌（需签名头）'],
  ['GET /star-api/cs/config?…', '拉取欢迎语、入口、分类；需 X-CS-Key'],
  ['GET /star-api/cs/conversation', '拉取当前用户在本产品的会话与消息（X-CS-Key + X-CS-User-Token）'],
  ['POST /star-api/cs/conversation', '创建/复用会话'],
  ['POST /star-api/cs/messages', '发送文字、图片或两者，图片通过 attachment_ids 引用'],
  ['POST /star-api/cs/attachments', '上传图片，使用产品用户令牌'],
  ['GET /star-api/cs/attachments/{id}', '读取当前会话内已发送的图片'],
  ['GET /star-api/cs/agent/v1/conversations', '产品后端按坐席凭据读取当前产品会话'],
];

const emptyDraft = (): Draft => ({
  key: '',
  name: '',
  domains: '',
  app_key: '',
  dataset_id: '',
  dataset_key: '',
  contextUrl: '',
  contextSecret: '',
  autoRefresh: false,
  personaName: '',
  personaTone: '',
  personaForbidden: '',
  personaEscalate: '',
  overrideText:
    '{\n  "welcome": {"message": "您好，请描述您的问题。"},\n  "entry": {"floating_bubble": "需要帮助？联系我们"}\n}',
  status: 'active',
  sdk: true,
  iframe: true,
  rest: true,
});

const draftOf = (product: CsProduct): Draft => ({
  id: product.id,
  key: product.key,
  name: product.name,
  domains: (product.domains || []).join('\n'),
  app_key: '',
  dataset_id: product.dataset_id || '',
  dataset_key: '',
  contextUrl: product.context_url || '',
  contextSecret: '',
  autoRefresh: Boolean(product.auto_refresh),
  personaName: product.persona?.name || '',
  personaTone: product.persona?.tone || '',
  personaForbidden: product.persona?.forbidden || '',
  personaEscalate: product.persona?.escalate || '',
  overrideText: JSON.stringify(product.config_override || {}, null, 2),
  status: product.status,
  sdk: product.embed_modes?.sdk !== false,
  iframe: product.embed_modes?.iframe !== false,
  rest: product.embed_modes?.rest !== false,
});

const origin = typeof window === 'undefined' ? 'https://cs.example.com' : window.location.origin;

const InlineCode: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <code className="rounded border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-1.5 py-0.5 font-mono text-[12px] text-[var(--a-fg)]">
    {children}
  </code>
);

const CopyButton: React.FC<{ text: string; label?: string; size?: 'xs' | 'sm' }> = ({
  text,
  label = '复制',
  size = 'xs',
}) => (
  <Button
    size={size}
    variant="secondary"
    onClick={() => {
      if (!navigator.clipboard) {
        adminToast.error('当前浏览器环境无法复制，请使用安全连接后重试');
        return;
      }
      void navigator.clipboard
        .writeText(text)
        .then(() => adminToast.success('已复制'))
        .catch(() => adminToast.error('复制失败，请重试'));
    }}
  >
    <Copy className="h-3.5 w-3.5" />
    {label}
  </Button>
);

const ProductIntegrationDocs: React.FC<{ product: CsProduct }> = ({ product }) => {
  const key = product.key;
  const widget = product.widget_key || '<尚未生成 widget_key>';

  const sdk = `<script src="${origin}/embed.js" data-cs-product="${key}" defer></script>\n<script>\n  CS.init({\n    product: '${key}',\n    tokenProvider: async () => (await fetch('/api/cs-token')).text(),\n    user: { id: '123', name: '张三' }\n  });\n</script>`;

  const iframe = `<iframe id="cs-chat" src="${origin}/embed/chat?product=${key}" style="width:380px;height:560px;border:0"></iframe>\n<script>\n  const frame = document.querySelector('#cs-chat');\n  frame.src += '&parent_origin=' + encodeURIComponent(window.location.origin);\n  frame.addEventListener('load', () => frame.contentWindow.postMessage({ type: 'cs:token', token }, '${origin}'));\n</script>`;

  const signNode = `import crypto from 'node:crypto';\n\nconst key = '${key}';\nconst secret = process.env.CS_TOKEN_SECRET; // 后台创建/轮换时展示一次\nconst ts = Math.floor(Date.now() / 1000);\nconst signature = crypto.createHmac('sha256', secret)\n  .update(\`\${key}\\n\${ts}\\n\${userId}\`)\n  .digest('base64url');\n\nawait fetch('${origin}/star-api/cs/token', {\n  method: 'POST',\n  headers: { 'Content-Type': 'application/json', 'X-CS-Key': '${widget}', 'X-CS-Timestamp': String(ts), 'X-CS-Signature': signature },\n  body: JSON.stringify({ user_id: userId }),\n});`;

  const signPython = `import base64, hashlib, hmac, time, requests\n\nkey = '${key}'\nsecret = os.environ['CS_TOKEN_SECRET']\nts = int(time.time())\nmessage = f'{key}\\n{ts}\\n{user_id}'.encode()\nsignature = base64.urlsafe_b64encode(hmac.new(secret.encode(), message, hashlib.sha256).digest()).rstrip(b'=').decode()\n\nrequests.post('${origin}/star-api/cs/token', json={'user_id': user_id},\n              headers={'X-CS-Key': '${widget}', 'X-CS-Timestamp': str(ts), 'X-CS-Signature': signature}, timeout=10)`;

  const troubleshootingColumns = useMemo<ColumnDef<TroubleshootingItem, unknown>[]>(
    () => [
      {
        id: 'symptom',
        header: '现象',
        size: 200,
        meta: { label: '现象' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="font-medium text-[var(--a-fg)]">{row.original.symptom}</span>
        ),
      },
      {
        id: 'resolution',
        header: '原因与处理',
        meta: { label: '原因与处理' } as AdminColumnMeta,
        cell: ({ row }) => (
          <span className="text-[13px] text-[var(--a-fg-muted)]">{row.original.resolution}</span>
        ),
      },
    ],
    [],
  );

  return (
    <Tabs defaultValue="sdk">
      <TabsList aria-label="接入文档">
        <TabsTrigger value="sdk">SDK 气泡（推荐）</TabsTrigger>
        <TabsTrigger value="iframe">iframe</TabsTrigger>
        <TabsTrigger value="token">服务端换 token</TabsTrigger>
        <TabsTrigger value="rest">REST 接口</TabsTrigger>
        <TabsTrigger value="help">排查与运营</TabsTrigger>
      </TabsList>

      <TabsContent value="sdk" className="space-y-3">
        <p className="text-[13px] leading-relaxed text-[var(--a-fg-muted)]">
          在任意页面引入一行脚本即可出现右下角气泡；已登录用户由产品后端签发 token。未配置{' '}
          <InlineCode>tokenProvider</InlineCode> 时按匿名处理（若产品允许）。
        </p>
        <p className="text-[13px] leading-relaxed text-[var(--a-fg-muted)]">
          如需客服展示该用户的订阅/积分/订单，签发 token 时一并提交{' '}
          <InlineCode>external_context</InlineCode>（签名版本 2），详见仓库{' '}
          <InlineCode>docs/cs-product-integration.md</InlineCode>。
        </p>
        <CodeBlock
          code={sdk}
          language="html"
          title="index.html · SDK 嵌入代码"
          extraActions={<CopyButton text={widget} label="复制 widget_key" />}
        />
        <p className="text-xs text-[var(--a-fg-subtle)]">
          可选事件：<InlineCode>{"CS.on('unread', n => ...)"}</InlineCode>、
          <InlineCode>CS.open()</InlineCode>、<InlineCode>CS.close()</InlineCode>、
          <InlineCode>CS.refreshToken()</InlineCode>。
        </p>
      </TabsContent>

      <TabsContent value="iframe" className="space-y-3">
        <p className="text-[13px] leading-relaxed text-[var(--a-fg-muted)]">
          不方便加载第三方脚本时直接嵌 iframe；示例会显式绑定父页面 origin，并只向客服页面 origin
          发送 <InlineCode>postMessage</InlineCode> 登录令牌。
        </p>
        <CodeBlock code={iframe} language="html" title="iframe 嵌入代码" />
      </TabsContent>

      <TabsContent value="token" className="space-y-3">
        <p className="text-[13px] leading-relaxed text-[var(--a-fg-muted)]">
          签名 = HMAC-SHA256(产品密钥, <InlineCode>{'key\\n时间戳\\nuser_id'}</InlineCode>
          )，时间戳允许 ±5 分钟。返回的 token 15 分钟有效，过期用同样方式再换。
        </p>
        <CodeBlock code={signNode} language="typescript" title="Node.js 签名换取 Token" />
        <details className="rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3">
          <summary className="cursor-pointer text-[13px] font-medium text-[var(--a-fg)]">
            Python 示例
          </summary>
          <div className="mt-2.5">
            <CodeBlock code={signPython} language="python" title="Python 签名换取 Token" />
          </div>
        </details>
      </TabsContent>

      <TabsContent value="rest" className="space-y-2.5 text-[13px]">
        <div className="space-y-2">
          {REST_ENDPOINTS.map(([path, desc]) => (
            <div
              key={path}
              className="flex flex-wrap items-baseline gap-2 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3 py-2"
            >
              <InlineCode>{path}</InlineCode>
              <span className="text-[var(--a-fg-muted)]">{desc}</span>
            </div>
          ))}
        </div>
        <p className="text-xs text-[var(--a-fg-subtle)]">
          产品用户令牌和坐席凭据分开使用；坐席凭据只放在产品后端。完整协议见{' '}
          <InlineCode>docs/cs-product-integration.md</InlineCode>。
        </p>
      </TabsContent>

      <TabsContent value="help" className="space-y-3.5">
        <div className="overflow-hidden rounded-lg border border-[var(--a-border)]">
          <DataTable
            columns={troubleshootingColumns}
            data={TROUBLESHOOTING_ROWS}
            heightMode="auto"
            stickyHeader={false}
            getRowId={(row) => row.symptom}
          />
        </div>
        <Alert tone="info" title="新产品上线清单">
          ① 后台创建产品并设置允许域名；② 在 Dify 建独立应用与知识库，把 app_key / dataset_id /
          dataset_key 填回产品；③ 知识管理选择该产品，从默认产品复制通用知识再补充产品知识；④
          审核通过后同步；⑤ 用 SDK 接入并在工作台确认能收到会话。
        </Alert>
      </TabsContent>
    </Tabs>
  );
};

export default function ProductsManagePage() {
  const { can } = useAdminAuth();
  const canManage = can('customer_service.knowledge.manage');

  const [rows, setRows] = useState<CsProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editor, setEditor] = useState<Draft | null>(null);
  const [secret, setSecret] = useState<{ value: string; name: string } | null>(null);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);

  const [source, setSource] = useState<number>(0);
  const [target, setTarget] = useState<number | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [sourceItems, setSourceItems] = useState<Array<Record<string, unknown>>>([]);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState('');
  const sourceRequest = useRef(0);
  const [picked, setPicked] = useState<Record<number, boolean>>({});
  const [agentAccess, setAgentAccess] = useState<(CsAgentAccess & { product: CsProduct }) | null>(
    null,
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setRows((await csProductApi.list()).data);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '暂时无法获取产品列表，请重试。');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!editor || busy) return;
    let override: Record<string, unknown>;
    try {
      override = editor.overrideText.trim() ? JSON.parse(editor.overrideText) : {};
    } catch {
      adminToast.warning('配置覆盖不是合法 JSON');
      return;
    }

    const payload: Record<string, unknown> = {
      key: editor.key.trim().toLowerCase(),
      name: editor.name.trim(),
      domains: editor.domains
        .split(/[\n,]/)
        .map((item) => item.trim())
        .filter(Boolean),
      dataset_id: editor.dataset_id.trim() || null,
      persona: {
        name: editor.personaName,
        tone: editor.personaTone,
        forbidden: editor.personaForbidden,
        escalate: editor.personaEscalate,
      },
      config_override: override,
      status: editor.status,
      embed_modes: { sdk: editor.sdk, iframe: editor.iframe, rest: editor.rest },
      context_url: editor.contextUrl.trim() || null,
      auto_refresh: editor.autoRefresh,
    };
    if (editor.app_key.trim()) payload.app_key = editor.app_key.trim();
    if (editor.dataset_key.trim()) payload.dataset_key = editor.dataset_key.trim();
    if (editor.contextSecret.trim()) payload.context_secret = editor.contextSecret.trim();

    setBusy(true);
    try {
      if (editor.id) {
        await csProductApi.update({ ...payload, id: editor.id } as never);
      } else {
        const created = await csProductApi.create(payload as never);
        if (created.data.token_secret_once) {
          setSecret({ value: created.data.token_secret_once, name: created.data.name });
        }
      }
      setEditor(null);
      await load();
      adminToast.success('产品已保存');
    } catch {
      adminToast.error('保存产品失败，请核对配置后重试');
    } finally {
      setBusy(false);
    }
  };

  const rotate = async (row: CsProduct, action: 'widget_key' | 'token_secret') => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await csProductApi.rotate(row.id, action);
      await load();
      if (result.data.token_secret_once) {
        setSecret({ value: result.data.token_secret_once, name: row.name });
      }
      adminToast.success('轮换完成');
    } catch {
      adminToast.error('轮换失败，请刷新产品状态后重试');
    } finally {
      setBusy(false);
    }
  };

  const confirmRotate = (row: CsProduct, action: 'widget_key' | 'token_secret') => {
    const widget = action === 'widget_key';
    setConfirmRequest({
      title: widget ? '轮换组件标识' : '轮换签名密钥',
      description: widget
        ? '轮换 widget_key 后，旧接入代码会立即失效。继续？'
        : '轮换密钥后，产品服务端旧签名会立即失效。继续？',
      confirmLabel: '确认轮换',
      danger: true,
      onConfirm: () => rotate(row, action),
    });
  };

  const openAgentAccess = async (product: CsProduct) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await csProductApi.agentAccess(product.id);
      setAgentAccess({ ...result.data, product });
    } catch {
      adminToast.error('读取坐席凭据失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  const saveAgentAccess = async (action: 'rotate' | 'revoke') => {
    if (!agentAccess || busy) return;
    setBusy(true);
    try {
      const result = await csProductApi.updateAgentAccess(
        agentAccess.product.id,
        action,
        action === 'rotate' ? agentAccess.scopes : undefined,
      );
      setAgentAccess({ ...result.data, product: agentAccess.product });
      adminToast.success(action === 'rotate' ? '坐席凭据已生成，请立即保存' : '坐席凭据已撤销');
    } catch {
      adminToast.error(
        action === 'rotate' ? '生成坐席凭据失败，请重试' : '撤销坐席凭据失败，请重试',
      );
    } finally {
      setBusy(false);
    }
  };

  const loadSourceItems = async (productId: number) => {
    const request = ++sourceRequest.current;
    setSourceItems([]);
    setPicked({});
    setSourceLoading(true);
    setSourceError('');
    try {
      const result = await csProductApi.knowledge('published', productId);
      if (request === sourceRequest.current) setSourceItems(result.data);
    } catch (caught) {
      if (request === sourceRequest.current) {
        setSourceError(caught instanceof Error ? caught.message : '请稍后重试。');
      }
    } finally {
      if (request === sourceRequest.current) setSourceLoading(false);
    }
  };

  const openCopy = (row: CsProduct) => {
    setTarget(row.id);
    setCopyOpen(true);
    void loadSourceItems(source);
  };

  const copy = async () => {
    if (!target || busy || sourceLoading || sourceError) return;
    const ids = Object.keys(picked)
      .filter((id) => picked[Number(id)])
      .map(Number);
    if (!ids.length) {
      adminToast.warning('请先选择要复制的知识');
      return;
    }
    setBusy(true);
    try {
      const result = await csProductApi.copyKnowledge({
        source_product_id: source,
        target_product_id: target,
        candidate_ids: ids,
      });
      adminToast.success(`已复制 ${result.data.copied} 条到目标产品（独立副本）`);
      setCopyOpen(false);
      await load();
    } catch (caught) {
      adminToast.error(caught instanceof Error ? caught.message : '复制失败');
    } finally {
      setBusy(false);
    }
  };

  const pickedCount = Object.values(picked).filter(Boolean).length;

  return (
    <div className="flex flex-col">
      <PageHeader
        title="客服产品接入"
        count={rows.length}
        description="一套客服后端服务多个产品；会话与知识按产品隔离，默认产品沿用现有配置与知识库。"
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || loading}
              onClick={() => void load()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              刷新产品
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!canManage || busy}
              onClick={() => setEditor(emptyDraft())}
            >
              <Plus className="h-3.5 w-3.5" />
              新建产品
            </Button>
          </>
        }
      />

      <div className="space-y-5 px-4 pb-6 md:px-6">
        {error && <ErrorState message={error} onRetry={() => void load()} />}
        {!canManage && (
          <Alert tone="warning" title="只读">
            需要「客服知识管理」权限才能创建或修改产品。
          </Alert>
        )}

        {loading ? (
          <LoadingState label="正在加载产品…" />
        ) : rows.length > 0 ? (
          <div className="space-y-5">
            {rows.map((product) => (
              <Card key={product.key}>
                <CardHeader>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[16px] font-semibold text-[var(--a-fg)]">
                      {product.name}
                    </h2>
                    <Badge
                      tone={
                        product.is_default
                          ? 'neutral'
                          : product.status === 'active'
                            ? 'success'
                            : 'danger'
                      }
                      dot={!product.is_default}
                    >
                      {product.is_default
                        ? '默认产品'
                        : product.status === 'active'
                          ? '启用中'
                          : '已停用'}
                    </Badge>
                    <InlineCode>{product.key}</InlineCode>
                    {product.usage && (
                      <span className="text-xs tabular-nums text-[var(--a-fg-muted)]">
                        会话 {product.usage.conversations} · 知识 {product.usage.knowledge} · 待审{' '}
                        {product.usage.pending}
                      </span>
                    )}
                    {!product.is_default && !product.has_app_key && (
                      <Badge tone="warning">未配置 Dify 应用（AI 关闭）</Badge>
                    )}
                    {!product.is_default && !product.dataset_id && (
                      <Badge tone="warning">未配置知识库</Badge>
                    )}
                  </div>

                  {!product.is_default && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="xs"
                        variant="secondary"
                        disabled={!canManage || busy}
                        onClick={() => openCopy(product)}
                      >
                        <Layers className="h-3.5 w-3.5" />
                        从其他产品复制知识
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={!canManage || busy}
                        onClick={() => setEditor(draftOf(product))}
                      >
                        编辑
                      </Button>
                    </div>
                  )}
                </CardHeader>

                <CardContent className="space-y-4">
                  <InfoGrid
                    items={[
                      {
                        label: '组件标识 widget_key',
                        value: product.widget_key || '—',
                        mono: true,
                      },
                      {
                        label: '知识库 dataset_id',
                        value: product.dataset_id || '—',
                        mono: true,
                      },
                      {
                        label: '允许域名',
                        value: product.is_default
                          ? '跟随全局站点配置'
                          : product.domains.length
                            ? product.domains.join('、')
                            : '未限制（不建议）',
                      },
                      {
                        label: '密钥状态',
                        value: `Dify 应用 ${product.has_app_key ? '已配置' : '未配置'} · 知识库 ${product.has_dataset_key ? '已配置' : '未配置'} · 签名密钥 ${product.has_token_secret ? '已配置' : '—'}`,
                      },
                    ]}
                  />

                  {!product.is_default && (
                    <div className="flex flex-wrap items-center gap-2">
                      <CopyButton text={product.widget_key || ''} label="复制 widget_key" />
                      <Button
                        size="xs"
                        variant="secondary"
                        disabled={!canManage || busy}
                        onClick={() => confirmRotate(product, 'widget_key')}
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        轮换 widget_key
                      </Button>
                      <Button
                        size="xs"
                        variant="dangerSoft"
                        disabled={!canManage || busy}
                        onClick={() => confirmRotate(product, 'token_secret')}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        轮换签名密钥
                      </Button>
                      <Button
                        size="xs"
                        variant="secondary"
                        disabled={!canManage || busy}
                        onClick={() => void openAgentAccess(product)}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        第三方坐席凭据
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        disabled={!canManage || busy}
                        onClick={() =>
                          setEditor({
                            ...draftOf(product),
                            status: product.status === 'active' ? 'disabled' : 'active',
                          })
                        }
                      >
                        {product.status === 'active' ? '停用产品' : '启用产品'}
                      </Button>
                    </div>
                  )}

                  <ProductIntegrationDocs product={product} />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          !error && (
            <div className="py-12">
              <EmptyState
                title="暂无客服产品"
                description="请先创建产品，或在全局客服配置中启用默认产品。"
              />
            </div>
          )
        )}
      </div>

      {/* Create / Edit Product Dialog */}
      <Dialog
        open={Boolean(editor)}
        onOpenChange={(open) => {
          if (!open && !busy) setEditor(null);
        }}
      >
        <DialogContent size="xl">
          <DialogHeader>
            <DialogTitle>{editor?.id ? `编辑产品 · ${editor.name}` : '新建客服产品'}</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-4">
            {editor && (
              <>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <FormField
                    label="产品标识 key"
                    htmlFor="prod-key"
                    hint="小写字母开头，2-32 位；接入代码与权限都引用它"
                  >
                    <Input
                      id="prod-key"
                      disabled={Boolean(editor.id)}
                      value={editor.key}
                      onChange={(e) =>
                        setEditor({ ...editor, key: e.target.value.toLowerCase() })
                      }
                    />
                  </FormField>

                  <FormField label="产品名称" htmlFor="prod-name">
                    <Input
                      id="prod-name"
                      value={editor.name}
                      onChange={(e) => setEditor({ ...editor, name: e.target.value })}
                    />
                  </FormField>
                </div>

                <FormField
                  label="允许域名"
                  htmlFor="prod-domains"
                  hint="每行一个，可写 *.example.com；留空表示不限制（不推荐）"
                >
                  <Textarea
                    id="prod-domains"
                    rows={2}
                    value={editor.domains}
                    onChange={(e) => setEditor({ ...editor, domains: e.target.value })}
                  />
                </FormField>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <FormField
                    label="Dify 应用 key"
                    htmlFor="prod-app-key"
                    hint="每个产品独立应用，绑定自己的知识库"
                  >
                    <Input
                      id="prod-app-key"
                      masked
                      placeholder={editor.id ? '留空表示不修改' : 'app-...'}
                      value={editor.app_key}
                      onChange={(e) => setEditor({ ...editor, app_key: e.target.value })}
                    />
                  </FormField>

                  <FormField label="Dify 知识库 ID" htmlFor="prod-dataset-id">
                    <Input
                      id="prod-dataset-id"
                      value={editor.dataset_id}
                      onChange={(e) => setEditor({ ...editor, dataset_id: e.target.value })}
                    />
                  </FormField>
                </div>

                <FormField label="Dify 知识库 key" htmlFor="prod-dataset-key">
                  <Input
                    id="prod-dataset-key"
                    masked
                    placeholder={editor.id ? '留空表示不修改' : 'dataset-...'}
                    value={editor.dataset_key}
                    onChange={(e) => setEditor({ ...editor, dataset_key: e.target.value })}
                  />
                </FormField>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <FormField
                    label="上下文拉取地址（可选）"
                    htmlFor="prod-ctx-url"
                    hint="产品提供只读接口时填写；留空则只接受推送"
                  >
                    <Input
                      id="prod-ctx-url"
                      placeholder="https://product.example.com/internal/cs/context"
                      value={editor.contextUrl}
                      onChange={(e) => setEditor({ ...editor, contextUrl: e.target.value })}
                    />
                  </FormField>

                  <FormField label="上下文拉取密钥" htmlFor="prod-ctx-secret">
                    <Input
                      id="prod-ctx-secret"
                      masked
                      placeholder={editor.id ? '留空表示不修改' : '与 token 密钥分开'}
                      value={editor.contextSecret}
                      onChange={(e) => setEditor({ ...editor, contextSecret: e.target.value })}
                    />
                  </FormField>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
                  <Checkbox
                    checked={editor.autoRefresh}
                    onCheckedChange={(checked) =>
                      setEditor({ ...editor, autoRefresh: checked === true })
                    }
                  />
                  <span>快照过期时，AI 回答前自动拉取最新上下文</span>
                </label>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <FormField label="人设称呼" htmlFor="prod-persona-name">
                    <Input
                      id="prod-persona-name"
                      placeholder="例如：NiceCode 小助手"
                      value={editor.personaName}
                      onChange={(e) => setEditor({ ...editor, personaName: e.target.value })}
                    />
                  </FormField>

                  <FormField label="语气" htmlFor="prod-persona-tone">
                    <Input
                      id="prod-persona-tone"
                      placeholder="简洁、专业"
                      value={editor.personaTone}
                      onChange={(e) => setEditor({ ...editor, personaTone: e.target.value })}
                    />
                  </FormField>

                  <FormField label="禁止事项" htmlFor="prod-persona-forbidden">
                    <Input
                      id="prod-persona-forbidden"
                      placeholder="不承诺未上线功能"
                      value={editor.personaForbidden}
                      onChange={(e) => setEditor({ ...editor, personaForbidden: e.target.value })}
                    />
                  </FormField>

                  <FormField label="升级条件" htmlFor="prod-persona-escalate">
                    <Input
                      id="prod-persona-escalate"
                      placeholder="涉及退款/账号安全立即转人工"
                      value={editor.personaEscalate}
                      onChange={(e) => setEditor({ ...editor, personaEscalate: e.target.value })}
                    />
                  </FormField>
                </div>

                <FormField
                  label="配置覆盖（JSON）"
                  htmlFor="prod-override"
                  hint="深合并到全局默认配置；数组整体替换。可覆盖 welcome / entry / categories / limits / attachments / sla"
                >
                  <Textarea
                    id="prod-override"
                    rows={6}
                    className="font-mono text-xs"
                    value={editor.overrideText}
                    onChange={(e) => setEditor({ ...editor, overrideText: e.target.value })}
                  />
                </FormField>

                <div className="flex flex-wrap gap-5 pt-1">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
                    <Checkbox
                      checked={editor.sdk}
                      onCheckedChange={(checked) => setEditor({ ...editor, sdk: checked === true })}
                    />
                    <span>允许 SDK 接入</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
                    <Checkbox
                      checked={editor.iframe}
                      onCheckedChange={(checked) =>
                        setEditor({ ...editor, iframe: checked === true })
                      }
                    />
                    <span>允许 iframe 接入</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
                    <Checkbox
                      checked={editor.rest}
                      onCheckedChange={(checked) =>
                        setEditor({ ...editor, rest: checked === true })
                      }
                    />
                    <span>允许 REST 接入</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]">
                    <Checkbox
                      checked={editor.status === 'active'}
                      onCheckedChange={(checked) =>
                        setEditor({ ...editor, status: checked === true ? 'active' : 'disabled' })
                      }
                    />
                    <span>启用产品</span>
                  </label>
                </div>

                <Alert tone="info" title="保存后如何接入">
                  保存后，卡片里的接入文档会自动带上本产品的 key 与
                  widget_key；签名密钥仅在创建或轮换时可复制，请立即保存到产品服务端。
                </Alert>
              </>
            )}
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" disabled={busy} onClick={() => setEditor(null)}>
              取消
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={busy || !canManage}
              onClick={() => void save()}
            >
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Third-Party Agent Access Dialog */}
      <Dialog
        open={Boolean(agentAccess)}
        onOpenChange={(open) => {
          if (!open && !busy && !confirmRequest) setAgentAccess(null);
        }}
      >
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>第三方坐席凭据 · {agentAccess?.product.name}</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-4">
            {agentAccess && (
              <>
                <Alert
                  tone={agentAccess.configured ? 'info' : 'warning'}
                  title={agentAccess.configured ? '已配置独立坐席凭据' : '尚未配置'}
                >
                  该凭据只允许访问当前产品的坐席 API；不会复用组件或签名密钥。
                </Alert>

                <div>
                  <p className="mb-2 text-xs font-medium text-[var(--a-fg-muted)]">权限范围</p>
                  <div className="flex flex-wrap gap-4">
                    {(['read', 'reply', 'manage'] as const).map((scope) => (
                      <label
                        key={scope}
                        className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-[var(--a-fg)]"
                      >
                        <Checkbox
                          disabled={busy}
                          checked={agentAccess.scopes.includes(scope)}
                          onCheckedChange={(selected) =>
                            setAgentAccess((current) =>
                              current
                                ? {
                                    ...current,
                                    scopes:
                                      selected === true
                                        ? Array.from(new Set([...current.scopes, scope]))
                                        : current.scopes.filter((item) => item !== scope),
                                  }
                                : current,
                            )
                          }
                        />
                        <span className="font-mono">{scope}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {!agentAccess.scopes.length && (
                  <Alert tone="warning" title="请选择至少一个权限范围" />
                )}

                {agentAccess.token_once && (
                  <div className="space-y-3">
                    <Alert tone="warning" title="令牌仅可在本次复制">
                      请立即复制到第三方服务；关闭后只能重新轮换。
                    </Alert>
                    <CodeBlock
                      code={agentAccess.token_once}
                      language="bash"
                      title="第三方坐席令牌（仅本次展示）"
                      showLineNumbers={false}
                    />
                  </div>
                )}
              </>
            )}
          </DialogBody>
          <DialogFooter className="justify-between">
            <div>
              {agentAccess?.configured && (
                <Button
                  variant="dangerSoft"
                  disabled={busy || !canManage}
                  onClick={() =>
                    setConfirmRequest({
                      title: '撤销坐席凭据',
                      description: '撤销后该产品的第三方坐席凭据将立即失效。继续？',
                      confirmLabel: '确认撤销',
                      danger: true,
                      onConfirm: () => saveAgentAccess('revoke'),
                    })
                  }
                >
                  撤销
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" disabled={busy} onClick={() => setAgentAccess(null)}>
                关闭
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={busy || !canManage || !agentAccess?.scopes.length}
                onClick={() => void saveAgentAccess('rotate')}
              >
                {agentAccess?.configured ? '轮换令牌' : '生成令牌'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* One-Time Signing Secret Dialog */}
      <Dialog
        open={Boolean(secret) && !confirmRequest}
        onOpenChange={(open) => {
          if (!open) setSecret(null);
        }}
      >
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>签名密钥（仅本次可复制）</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-3.5">
            <Alert tone="warning" title="立即复制并保存">
              这是「{secret?.name}」的签名密钥，关闭后无法再次复制；丢失只能轮换。轮换时旧密钥会立即失效。
            </Alert>
            {secret && (
              <CodeBlock
                code={secret.value}
                language="bash"
                title={`${secret.name} · CS_TOKEN_SECRET`}
                showLineNumbers={false}
              />
            )}
          </DialogBody>
          <DialogFooter>
            <Button variant="primary" onClick={() => setSecret(null)}>
              我已保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Copy Knowledge Dialog */}
      <Dialog
        open={copyOpen}
        onOpenChange={(open) => {
          if (!open && !busy) setCopyOpen(false);
        }}
      >
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>复制知识到本产品</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <Alert tone="info" title="复制是独立的">
              复制后会生成目标产品自己的知识条目，后续两边分别维护；源产品更新不会自动同步。
            </Alert>

            <div className="flex flex-wrap items-end justify-between gap-3">
              <FormField label="源产品" htmlFor="copy-source-product" className="w-64">
                <Select
                  value={String(source)}
                  disabled={busy}
                  onValueChange={(value) => {
                    const parsed = Number(value || 0);
                    setSource(parsed);
                    void loadSourceItems(parsed);
                  }}
                >
                  <SelectTrigger id="copy-source-product" aria-label="源产品">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {rows.map((row) => (
                      <SelectItem key={String(row.id)} value={String(row.id)}>
                        {row.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              <div className="flex items-center gap-2 text-xs text-[var(--a-fg-muted)]">
                <span className="tabular-nums">已选 {pickedCount} 条</span>
                {sourceItems.length > 0 && (
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      if (pickedCount === sourceItems.length) {
                        setPicked({});
                      } else {
                        const all: Record<number, boolean> = {};
                        sourceItems.forEach((item) => {
                          all[Number(item.id)] = true;
                        });
                        setPicked(all);
                      }
                    }}
                  >
                    {pickedCount === sourceItems.length ? '取消全选' : '全选'}
                  </Button>
                )}
              </div>
            </div>

            <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
              {sourceLoading ? (
                <LoadingState label="正在加载源产品的知识…" />
              ) : sourceError ? (
                <ErrorState
                  message={`源产品知识加载失败：${sourceError}`}
                  onRetry={() => void loadSourceItems(source)}
                />
              ) : sourceItems.length === 0 ? (
                <div className="py-8">
                  <EmptyState title="源产品暂无可复制知识" />
                </div>
              ) : (
                sourceItems.map((item) => {
                  const id = Number(item.id);
                  return (
                    <label
                      key={String(item.id)}
                      className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--a-border)] bg-[var(--a-surface-subtle)] px-3 py-2 text-[13px] transition-colors hover:border-[var(--a-border-strong)]"
                    >
                      <Checkbox
                        className="mt-0.5"
                        disabled={busy}
                        checked={Boolean(picked[id])}
                        onCheckedChange={(checked) =>
                          setPicked((current) => ({ ...current, [id]: checked === true }))
                        }
                      />
                      <span className="min-w-0 flex-1 text-[var(--a-fg)]">
                        {String(item.question)}
                      </span>
                      <Badge tone="neutral">{String(item.status)}</Badge>
                    </label>
                  );
                })
              )}
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" disabled={busy} onClick={() => setCopyOpen(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={busy || sourceLoading || Boolean(sourceError) || pickedCount === 0}
              onClick={() => void copy()}
            >
              复制已选
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog request={confirmRequest} onClose={() => setConfirmRequest(null)} />
    </div>
  );
}
