import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert, Button, Card, CardBody, Checkbox, Chip, Code, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader,
  Select, SelectItem, Spinner, Tab, Tabs, Textarea,
} from '@heroui/react';
import { Copy, KeyRound, Layers, RefreshCw, ShieldCheck } from 'lucide-react';
import csProductApi, { CsAgentAccess, CsProduct } from '../../services/csProductApi';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { showToast } from '../../components/Toast';
import AdminConfirmDialog, { type ConfirmRequest } from '../../admin/ConfirmDialog';

type Draft = {
  id?: number; key: string; name: string; domains: string; app_key: string; dataset_id: string; dataset_key: string;
  contextUrl: string; contextSecret: string; autoRefresh: boolean;
  personaName: string; personaTone: string; personaForbidden: string; personaEscalate: string;
  overrideText: string; status: 'active' | 'disabled';
  sdk: boolean; iframe: boolean; rest: boolean;
};

const emptyDraft = (): Draft => ({
  key: '', name: '', domains: '', app_key: '', dataset_id: '', dataset_key: '',
  contextUrl: '', contextSecret: '', autoRefresh: false,
  personaName: '', personaTone: '', personaForbidden: '', personaEscalate: '',
  overrideText: '{\n  "welcome": {"message": "您好，请描述您的问题。"},\n  "entry": {"floating_bubble": "需要帮助？联系我们"}\n}',
  status: 'active', sdk: true, iframe: true, rest: true,
});

const draftOf = (product: CsProduct): Draft => ({
  id: product.id, key: product.key, name: product.name, domains: (product.domains || []).join('\n'),
  app_key: '', dataset_id: product.dataset_id || '', dataset_key: '',
  contextUrl: product.context_url || '', contextSecret: '', autoRefresh: Boolean(product.auto_refresh),
  personaName: product.persona?.name || '', personaTone: product.persona?.tone || '',
  personaForbidden: product.persona?.forbidden || '', personaEscalate: product.persona?.escalate || '',
  overrideText: JSON.stringify(product.config_override || {}, null, 2),
  status: product.status, sdk: product.embed_modes?.sdk !== false,
  iframe: product.embed_modes?.iframe !== false, rest: product.embed_modes?.rest !== false,
});

const origin = typeof window === 'undefined' ? 'https://cs.example.com' : window.location.origin;

const CopyButton: React.FC<{ text: string; label?: string }> = ({ text, label = '复制' }) => (
  <Button size="sm" variant="flat" startContent={<Copy size={14} />} onPress={() => {
    if (!navigator.clipboard) { showToast('当前浏览器环境无法复制，请使用安全连接后重试', 'error'); return; }
    void navigator.clipboard.writeText(text).then(() => showToast('已复制', 'success')).catch(() => showToast('复制失败，请重试', 'error'));
  }}>{label}</Button>
);

const Docs: React.FC<{ product: CsProduct }> = ({ product }) => {
  const key = product.key;
  const widget = product.widget_key || '<尚未生成 widget_key>';
  const sdk = `<script src="${origin}/embed.js" data-cs-product="${key}" defer></script>\n<script>\n  CS.init({\n    product: '${key}',\n    tokenProvider: async () => (await fetch('/api/cs-token')).text(),\n    user: { id: '123', name: '张三' }\n  });\n</script>`;
  const iframe = `<iframe id="cs-chat" src="${origin}/embed/chat?product=${key}" style="width:380px;height:560px;border:0"></iframe>\n<script>\n  const frame = document.querySelector('#cs-chat');\n  frame.src += '&parent_origin=' + encodeURIComponent(window.location.origin);\n  frame.addEventListener('load', () => frame.contentWindow.postMessage({ type: 'cs:token', token }, '${origin}'));\n</script>`;
  const signNode = `import crypto from 'node:crypto';\n\nconst key = '${key}';\nconst secret = process.env.CS_TOKEN_SECRET; // 后台创建/轮换时展示一次\nconst ts = Math.floor(Date.now() / 1000);\nconst signature = crypto.createHmac('sha256', secret)\n  .update(\`\${key}\\n\${ts}\\n\${userId}\`)\n  .digest('base64url');\n\nawait fetch('${origin}/star-api/cs/token', {\n  method: 'POST',\n  headers: { 'Content-Type': 'application/json', 'X-CS-Key': '${widget}', 'X-CS-Timestamp': String(ts), 'X-CS-Signature': signature },\n  body: JSON.stringify({ user_id: userId }),\n});`;
  const signPython = `import base64, hashlib, hmac, time, requests\n\nkey = '${key}'\nsecret = os.environ['CS_TOKEN_SECRET']\nts = int(time.time())\nmessage = f'{key}\\n{ts}\\n{user_id}'.encode()\nsignature = base64.urlsafe_b64encode(hmac.new(secret.encode(), message, hashlib.sha256).digest()).rstrip(b'=').decode()\n\nrequests.post('${origin}/star-api/cs/token', json={'user_id': user_id},\n              headers={'X-CS-Key': '${widget}', 'X-CS-Timestamp': str(ts), 'X-CS-Signature': signature}, timeout=10)`;
  return <Tabs aria-label="接入文档" variant="underlined">
    <Tab key="sdk" title="SDK 气泡（推荐）"><div className="space-y-3">
      <p className="text-sm text-default-600">在任意页面引入一行脚本即可出现右下角气泡；已登录用户由产品后端签发 token。未配置 <Code>tokenProvider</Code> 时按匿名处理（若产品允许）。</p>
      <p className="text-sm text-default-600">如需客服展示该用户的订阅/积分/订单，签发 token 时一并提交 <Code>external_context</Code>（签名版本 2），详见仓库 <Code>docs/cs-product-integration.md</Code>。</p>
      <pre className="overflow-x-auto rounded-lg bg-default-100 p-3 text-xs">{sdk}</pre>
      <div className="flex gap-2"><CopyButton text={sdk} /><CopyButton text={widget} label="复制 widget_key" /></div>
      <p className="text-xs text-default-500">可选事件：<Code>CS.on('unread', n =&gt; ...)</Code>、<Code>CS.open()</Code>、<Code>CS.close()</Code>、<Code>CS.refreshToken()</Code>。</p>
    </div></Tab>
    <Tab key="iframe" title="iframe"><div className="space-y-3">
      <p className="text-sm text-default-600">不方便加载第三方脚本时直接嵌 iframe；示例会显式绑定父页面 origin，并只向客服页面 origin 发送 <Code>postMessage</Code> 登录令牌。</p>
      <pre className="overflow-x-auto rounded-lg bg-default-100 p-3 text-xs">{iframe}</pre>
      <CopyButton text={iframe} />
    </div></Tab>
    <Tab key="token" title="服务端换 token"><div className="space-y-3">
      <p className="text-sm text-default-600">签名 = HMAC-SHA256(产品密钥, <Code>{'key\\n时间戳\\nuser_id'}</Code>)，时间戳允许 ±5 分钟。返回的 token 15 分钟有效，过期用同样方式再换。</p>
      <pre className="overflow-x-auto rounded-lg bg-default-100 p-3 text-xs">{signNode}</pre>
      <CopyButton text={signNode} />
      <details><summary className="cursor-pointer text-sm">Python 示例</summary><pre className="mt-2 overflow-x-auto rounded-lg bg-default-100 p-3 text-xs">{signPython}</pre></details>
    </div></Tab>
    <Tab key="rest" title="REST 接口"><div className="space-y-2 text-sm">
      {[
        ['POST /star-api/cs/token', '产品后端换取 15 分钟用户令牌（需签名头）'],
        ['GET /star-api/cs/config?…', '拉取欢迎语、入口、分类；需 X-CS-Key'],
        ['GET /star-api/cs/conversation', '拉取当前用户在本产品的会话与消息（X-CS-Key + X-CS-User-Token）'],
        ['POST /star-api/cs/conversation', '创建/复用会话'],
        ['POST /star-api/cs/messages', '发送文字、图片或两者，图片通过 attachment_ids 引用'],
        ['POST /star-api/cs/attachments', '上传图片，使用产品用户令牌'],
        ['GET /star-api/cs/attachments/{id}', '读取当前会话内已发送的图片'],
        ['GET /star-api/cs/agent/v1/conversations', '产品后端按坐席凭据读取当前产品会话'],
      ].map(([path, desc]) => <div key={path} className="flex flex-wrap items-baseline gap-2 rounded border border-divider p-2"><Code>{path}</Code><span className="text-default-600">{desc}</span></div>)}
      <p className="text-xs text-default-500">产品用户令牌和坐席凭据分开使用；坐席凭据只放在产品后端。完整协议见 <Code>docs/cs-product-integration.md</Code>。</p>
    </div></Tab>
    <Tab key="help" title="排查与运营"><div className="space-y-3 text-sm">
      <table className="w-full text-left"><thead className="bg-default-100"><tr><th className="px-2 py-1">现象</th><th className="px-2 py-1">原因与处理</th></tr></thead><tbody>
        {[
          ['缺少 X-CS-Key', 'SDK/iframe 的 product 参数与后台 widget_key 不匹配；重新复制接入代码'],
          ['签名校验失败', '产品服务端密钥与后台不一致，或刚轮换过；用一次性下发的新密钥更新'],
          ['签名已过期', '服务器时间偏差超过 5 分钟，校准 NTP'],
          ['来源域名未在允许列表', '在「允许域名」补充该站点域名，支持 *.example.com'],
          ['该产品客服已停用', '后台产品状态改为启用'],
          ['AI 不回复', '未填写 Dify 应用 key，或该应用在 Dify 侧停用；未配置时只提供人工客服'],
          ['知识答非所问', '本产品 dataset_id 与 Dify 应用的检索库不一致；核对应用绑定的知识库'],
          ['坐席收不到会话', '工作台产品筛选选的是其它产品；切到「全部产品」或在列表筛选本产品'],
        ].map(([a, b]) => <tr key={a} className="border-t border-divider"><td className="px-2 py-1 align-top">{a}</td><td className="px-2 py-1 align-top text-default-600">{b}</td></tr>)}
      </tbody></table>
      <Alert color="primary" variant="flat" title="新产品上线清单" description="① 后台创建产品并设置允许域名；② 在 Dify 建独立应用与知识库，把 app_key / dataset_id / dataset_key 填回产品；③ 知识管理选择该产品，从默认产品复制通用知识再补充产品知识；④ 审核通过后同步；⑤ 用 SDK 接入并在工作台确认能收到会话。" />
    </div></Tab>
  </Tabs>;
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
  const [agentAccess, setAgentAccess] = useState<(CsAgentAccess & { product: CsProduct }) | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setRows((await csProductApi.list()).data); }
    catch (caught) { setError(caught instanceof Error ? caught.message : '暂时无法获取产品列表，请重试。'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    if (!editor || busy) return;
    let override: Record<string, unknown> = {};
    try { override = editor.overrideText.trim() ? JSON.parse(editor.overrideText) : {}; }
    catch { showToast('配置覆盖不是合法 JSON', 'warning'); return; }
    const payload: Record<string, unknown> = {
      key: editor.key.trim().toLowerCase(), name: editor.name.trim(),
      domains: editor.domains.split(/[\n,]/).map((item) => item.trim()).filter(Boolean),
      dataset_id: editor.dataset_id.trim() || null,
      persona: { name: editor.personaName, tone: editor.personaTone, forbidden: editor.personaForbidden, escalate: editor.personaEscalate },
      config_override: override, status: editor.status,
      embed_modes: { sdk: editor.sdk, iframe: editor.iframe, rest: editor.rest },
      context_url: editor.contextUrl.trim() || null, auto_refresh: editor.autoRefresh,
    };
    if (editor.app_key.trim()) payload.app_key = editor.app_key.trim();
    if (editor.dataset_key.trim()) payload.dataset_key = editor.dataset_key.trim();
    if (editor.contextSecret.trim()) payload.context_secret = editor.contextSecret.trim();
    setBusy(true);
    try {
      if (editor.id) await csProductApi.update({ ...payload, id: editor.id } as never);
      else {
        const created = await csProductApi.create(payload as never);
        if (created.data.token_secret_once) setSecret({ value: created.data.token_secret_once, name: created.data.name });
      }
      setEditor(null); await load(); showToast('产品已保存', 'success');
    } catch { showToast('保存产品失败，请核对配置后重试', 'error'); }
    finally { setBusy(false); }
  };

  const rotate = async (row: CsProduct, action: 'widget_key' | 'token_secret') => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await csProductApi.rotate(row.id, action);
      await load();
      if (result.data.token_secret_once) setSecret({ value: result.data.token_secret_once, name: row.name });
      showToast('轮换完成', 'success');
    } catch { showToast('轮换失败，请刷新产品状态后重试', 'error'); }
    finally { setBusy(false); }
  };
  const confirmRotate = (row: CsProduct, action: 'widget_key' | 'token_secret') => {
    const widget = action === 'widget_key';
    setConfirmRequest({
      title: widget ? '轮换组件标识' : '轮换签名密钥',
      description: widget ? '轮换 widget_key 后，旧接入代码会立即失效。继续？' : '轮换密钥后，产品服务端旧签名会立即失效。继续？',
      confirmLabel: '确认轮换', danger: true, onConfirm: () => rotate(row, action),
    });
  };
  const openAgentAccess = async (product: CsProduct) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await csProductApi.agentAccess(product.id);
      setAgentAccess({ ...result.data, product });
    } catch { showToast('读取坐席凭据失败，请重试', 'error'); }
    finally { setBusy(false); }
  };

  const saveAgentAccess = async (action: 'rotate' | 'revoke') => {
    if (!agentAccess || busy) return;
    setBusy(true);
    try {
      const result = await csProductApi.updateAgentAccess(agentAccess.product.id, action, action === 'rotate' ? agentAccess.scopes : undefined);
      setAgentAccess({ ...result.data, product: agentAccess.product });
      showToast(action === 'rotate' ? '坐席凭据已生成，请立即保存' : '坐席凭据已撤销', 'success');
    } catch { showToast(action === 'rotate' ? '生成坐席凭据失败，请重试' : '撤销坐席凭据失败，请重试', 'error'); }
    finally { setBusy(false); }
  };

  const loadSourceItems = async (productId: number) => {
    const request = ++sourceRequest.current;
    setSourceItems([]); setPicked({}); setSourceLoading(true); setSourceError('');
    try {
      const result = await csProductApi.knowledge('published', productId);
      if (request === sourceRequest.current) setSourceItems(result.data);
    } catch (caught) {
      if (request === sourceRequest.current) setSourceError(caught instanceof Error ? caught.message : '请稍后重试。');
    } finally {
      if (request === sourceRequest.current) setSourceLoading(false);
    }
  };

  const openCopy = (row: CsProduct) => {
    setTarget(row.id); setCopyOpen(true); void loadSourceItems(source);
  };

  const copy = async () => {
    if (!target || busy || sourceLoading || sourceError) return;
    const ids = Object.keys(picked).filter((id) => picked[Number(id)]).map(Number);
    if (!ids.length) { showToast('请先选择要复制的知识', 'warning'); return; }
    setBusy(true);
    try {
      const result = await csProductApi.copyKnowledge({ source_product_id: source, target_product_id: target, candidate_ids: ids });
      showToast(`已复制 ${result.data.copied} 条到目标产品（独立副本）`, 'success');
      setCopyOpen(false); await load();
    } catch (caught) { showToast(caught instanceof Error ? caught.message : '复制失败', 'error'); }
    finally { setBusy(false); }
  };

  return <main className="admin-panel space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">客服产品接入</h1>
        <p className="mt-1 text-sm text-default-500">一套客服后端服务多个产品；会话与知识按产品隔离，默认产品沿用现有配置与知识库。</p>
      </div>
      <div className="flex gap-2">
        <Button variant="flat" startContent={<RefreshCw size={16} />} isLoading={loading} isDisabled={busy || loading} onPress={() => void load()}>刷新产品</Button>
        <Button color="primary" isDisabled={!canManage || busy} onPress={() => setEditor(emptyDraft())}>新建产品</Button>
      </div>
    </header>
    {error && <Alert color="danger" title="产品列表加载失败" description={error} />}
    {!canManage && <Alert color="warning" variant="flat" title="只读" description="需要「客服知识管理」权限才能创建或修改产品。" />}

    {loading ? <Spinner label="正在加载产品…" /> : rows.map((product) => <Card key={product.key} shadow="none" className="border border-divider">
      <CardBody className="gap-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{product.name}</h2>
            <Chip size="sm" variant="flat" color={product.is_default ? 'default' : product.status === 'active' ? 'success' : 'warning'}>{product.is_default ? '默认产品' : product.status === 'active' ? '启用中' : '已停用'}</Chip>
            <Code>{product.key}</Code>
            {product.usage && <span className="text-xs text-default-500">会话 {product.usage.conversations} · 知识 {product.usage.knowledge} · 待审 {product.usage.pending}</span>}
            {!product.is_default && !product.has_app_key && <Chip size="sm" color="warning" variant="flat">未配置 Dify 应用（AI 关闭）</Chip>}
            {!product.is_default && !product.dataset_id && <Chip size="sm" color="warning" variant="flat">未配置知识库</Chip>}
          </div>
          {!product.is_default && <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="flat" startContent={<Layers size={14} />} isDisabled={!canManage || busy} onPress={() => openCopy(product)}>从其他产品复制知识</Button>
            <Button size="sm" variant="light" isDisabled={!canManage || busy} onPress={() => setEditor(draftOf(product))}>编辑</Button>
          </div>}
        </div>

        <div className="grid gap-2 text-sm sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded border border-divider p-2"><p className="text-xs text-default-500">组件标识 widget_key</p><p className="break-all font-mono text-xs">{product.widget_key || '—'}</p></div>
          <div className="rounded border border-divider p-2"><p className="text-xs text-default-500">知识库 dataset_id</p><p className="break-all font-mono text-xs">{product.dataset_id || '—'}</p></div>
          <div className="rounded border border-divider p-2"><p className="text-xs text-default-500">允许域名</p><p className="break-all text-xs">{product.is_default ? '跟随全局站点配置' : (product.domains.length ? product.domains.join('、') : '未限制（不建议）')}</p></div>
          <div className="rounded border border-divider p-2"><p className="text-xs text-default-500">密钥状态</p><p className="text-xs">Dify 应用 {product.has_app_key ? '已配置' : '未配置'} · 知识库 {product.has_dataset_key ? '已配置' : '未配置'} · 签名密钥 {product.has_token_secret ? '已配置' : '—'}</p></div>
        </div>

        {!product.is_default && <div className="flex flex-wrap gap-2">
          <CopyButton text={product.widget_key || ''} label="复制 widget_key" />
          <Button size="sm" variant="flat" startContent={<KeyRound size={14} />} isDisabled={!canManage || busy} onPress={() => confirmRotate(product, 'widget_key')}>轮换 widget_key</Button>
          <Button size="sm" variant="flat" color="danger" startContent={<ShieldCheck size={14} />} isDisabled={!canManage || busy} onPress={() => confirmRotate(product, 'token_secret')}>轮换签名密钥</Button>
          <Button size="sm" variant="light" isDisabled={!canManage || busy} onPress={() => setEditor({ ...draftOf(product), status: product.status === 'active' ? 'disabled' : 'active' })}>{product.status === 'active' ? '停用产品' : '启用产品'}</Button>
        </div>}

        {!product.is_default && <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="flat" startContent={<ShieldCheck size={14} />} isDisabled={!canManage || busy} onPress={() => void openAgentAccess(product)}>第三方坐席凭据</Button>
        </div>}
        <Docs product={product} />
      </CardBody>
    </Card>)}
    {!loading && !error && !rows.length && <Alert color="warning" title="暂无客服产品" description="请先创建产品，或在全局客服配置中启用默认产品。" />}

    <Modal isOpen={Boolean(editor)} onClose={() => !busy && setEditor(null)} size="4xl" scrollBehavior="inside">
      <ModalContent><ModalHeader>{editor?.id ? `编辑产品 · ${editor.name}` : '新建客服产品'}</ModalHeader>
        <ModalBody className="gap-3">{editor && <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="产品标识 key" value={editor.key} isDisabled={Boolean(editor.id)} onValueChange={(value) => setEditor({ ...editor, key: value.toLowerCase() })} description="小写字母开头，2-32 位；接入代码与权限都引用它" />
            <Input label="产品名称" value={editor.name} onValueChange={(value) => setEditor({ ...editor, name: value })} />
          </div>
          <Textarea label="允许域名" minRows={2} value={editor.domains} onValueChange={(value) => setEditor({ ...editor, domains: value })} description="每行一个，可写 *.example.com；留空表示不限制（不推荐）" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Dify 应用 key" type="password" placeholder={editor.id ? '留空表示不修改' : 'app-...'} value={editor.app_key} onValueChange={(value) => setEditor({ ...editor, app_key: value })} description="每个产品独立应用，绑定自己的知识库" />
            <Input label="Dify 知识库 ID" value={editor.dataset_id} onValueChange={(value) => setEditor({ ...editor, dataset_id: value })} />
          </div>
          <Input label="Dify 知识库 key" type="password" placeholder={editor.id ? '留空表示不修改' : 'dataset-...'} value={editor.dataset_key} onValueChange={(value) => setEditor({ ...editor, dataset_key: value })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="上下文拉取地址（可选）" placeholder="https://product.example.com/internal/cs/context" value={editor.contextUrl} onValueChange={(value) => setEditor({ ...editor, contextUrl: value })} description="产品提供只读接口时填写；留空则只接受推送" />
            <Input label="上下文拉取密钥" type="password" placeholder={editor.id ? '留空表示不修改' : '与 token 密钥分开'} value={editor.contextSecret} onValueChange={(value) => setEditor({ ...editor, contextSecret: value })} />
          </div>
          <Checkbox isSelected={editor.autoRefresh} onValueChange={(value) => setEditor({ ...editor, autoRefresh: value })}>快照过期时，AI 回答前自动拉取最新上下文</Checkbox>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="人设称呼" placeholder="例如：NiceCode 小助手" value={editor.personaName} onValueChange={(value) => setEditor({ ...editor, personaName: value })} />
            <Input label="语气" placeholder="简洁、专业" value={editor.personaTone} onValueChange={(value) => setEditor({ ...editor, personaTone: value })} />
            <Input label="禁止事项" placeholder="不承诺未上线功能" value={editor.personaForbidden} onValueChange={(value) => setEditor({ ...editor, personaForbidden: value })} />
            <Input label="升级条件" placeholder="涉及退款/账号安全立即转人工" value={editor.personaEscalate} onValueChange={(value) => setEditor({ ...editor, personaEscalate: value })} />
          </div>
          <Textarea label="配置覆盖（JSON）" minRows={6} value={editor.overrideText} onValueChange={(value) => setEditor({ ...editor, overrideText: value })} description="深合并到全局默认配置；数组整体替换。可覆盖 welcome / entry / categories / limits / attachments / sla" />
          <div className="flex flex-wrap gap-4">
            <Checkbox isSelected={editor.sdk} onValueChange={(value) => setEditor({ ...editor, sdk: value })}>允许 SDK 接入</Checkbox>
            <Checkbox isSelected={editor.iframe} onValueChange={(value) => setEditor({ ...editor, iframe: value })}>允许 iframe 接入</Checkbox>
            <Checkbox isSelected={editor.rest} onValueChange={(value) => setEditor({ ...editor, rest: value })}>允许 REST 接入</Checkbox>
            <Checkbox isSelected={editor.status === 'active'} onValueChange={(value) => setEditor({ ...editor, status: value ? 'active' : 'disabled' })}>启用产品</Checkbox>
          </div>
          <Alert color="primary" variant="flat" title="保存后如何接入" description="保存后，卡片里的接入文档会自动带上本产品的 key 与 widget_key；签名密钥仅在创建或轮换时可复制，请立即保存到产品服务端。" />
        </>}</ModalBody>
        <ModalFooter><Button variant="light" isDisabled={busy} onPress={() => setEditor(null)}>取消</Button><Button color="primary" isLoading={busy} isDisabled={busy || !canManage} onPress={() => void save()}>保存</Button></ModalFooter></ModalContent>
    </Modal>

    <Modal isOpen={Boolean(agentAccess)} onClose={() => !busy && !confirmRequest && setAgentAccess(null)} size="lg">
      <ModalContent><ModalHeader>第三方坐席凭据 · {agentAccess?.product.name}</ModalHeader>
        <ModalBody className="gap-3">{agentAccess && <>
          <Alert color={agentAccess.configured ? 'primary' : 'warning'} variant="flat" title={agentAccess.configured ? '已配置独立坐席凭据' : '尚未配置'} description="该凭据只允许访问当前产品的坐席 API；不会复用组件或签名密钥。" />
          <div><p className="mb-2 text-sm font-medium">权限范围</p><div className="flex flex-wrap gap-3">
            {(['read', 'reply', 'manage'] as const).map((scope) => <Checkbox key={scope} isDisabled={busy} isSelected={agentAccess.scopes.includes(scope)} onValueChange={(selected) => setAgentAccess((current) => current ? { ...current, scopes: selected ? Array.from(new Set([...current.scopes, scope])) : current.scopes.filter((item) => item !== scope) } : current)}>{scope}</Checkbox>)}
          </div></div>
          {!agentAccess.scopes.length && <Alert color="warning" variant="flat" title="请选择至少一个权限范围" />}
          {agentAccess.token_once && <><Alert color="warning" title="令牌仅可在本次复制" description="请立即复制到第三方服务；关闭后只能重新轮换。" /><CopyButton text={agentAccess.token_once} label="复制坐席令牌" /></>}
        </>}</ModalBody>
        <ModalFooter>
          <Button variant="light" isDisabled={busy} onPress={() => setAgentAccess(null)}>关闭</Button>
          {agentAccess?.configured && <Button color="danger" variant="flat" isDisabled={busy || !canManage} onPress={() => setConfirmRequest({
            title: '撤销坐席凭据', description: '撤销后该产品的第三方坐席凭据将立即失效。继续？',
            confirmLabel: '确认撤销', danger: true, onConfirm: () => saveAgentAccess('revoke'),
          })}>撤销</Button>}
          <Button color="primary" isLoading={busy} isDisabled={busy || !canManage || !agentAccess?.scopes.length} onPress={() => void saveAgentAccess('rotate')}>{agentAccess?.configured ? '轮换令牌' : '生成令牌'}</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>

    <Modal isOpen={Boolean(secret) && !confirmRequest} onClose={() => setSecret(null)} size="lg">
      <ModalContent><ModalHeader>签名密钥（仅本次可复制）</ModalHeader>
        <ModalBody className="gap-3">
          <Alert color="warning" title="立即复制并保存" description={`这是「${secret?.name}」的签名密钥，关闭后无法再次复制；丢失只能轮换。轮换时旧密钥会立即失效。`} />
          {secret && <CopyButton text={secret.value} label="复制密钥" />}
        </ModalBody>
        <ModalFooter><Button color="primary" onPress={() => setSecret(null)}>我已保存</Button></ModalFooter></ModalContent>
    </Modal>

    <Modal isOpen={copyOpen} onClose={() => !busy && setCopyOpen(false)} size="3xl" scrollBehavior="inside">
      <ModalContent><ModalHeader>复制知识到本产品</ModalHeader>
        <ModalBody className="gap-3">
          <Alert color="primary" variant="flat" title="复制是独立的" description="复制后会生成目标产品自己的知识条目，后续两边分别维护；源产品更新不会自动同步。" />
          <div className="flex flex-wrap items-end gap-2">
            <Select label="源产品" className="max-w-xs" isDisabled={busy} selectedKeys={[String(source)]} onSelectionChange={(keys) => { const value = Number(Array.from(keys)[0] || 0); setSource(value); void loadSourceItems(value); }}>
              {rows.map((row) => <SelectItem key={String(row.id)}>{row.name}</SelectItem>)}
            </Select>
            <span className="text-sm text-default-500">已选 {Object.values(picked).filter(Boolean).length} 条</span>
          </div>
          <div className="max-h-80 space-y-1 overflow-y-auto">
            {sourceItems.map((item) => <Checkbox key={String(item.id)} className="flex max-w-full items-start gap-2 rounded border border-divider p-2 text-sm" isDisabled={busy} isSelected={Boolean(picked[Number(item.id)])} onValueChange={(value) => setPicked((current) => ({ ...current, [Number(item.id)]: value }))}>
              {String(item.question)}<span className="ml-2 text-xs text-default-400">{String(item.status)}</span>
            </Checkbox>)}
            {sourceLoading ? <Spinner size="sm" label="正在加载源产品的知识…" /> : sourceError ? <Alert color="danger" title="源产品知识加载失败" description={sourceError} endContent={<Button size="sm" variant="flat" onPress={() => void loadSourceItems(source)}>重试</Button>} /> : !sourceItems.length && <p className="p-3 text-center text-sm text-default-500">源产品暂无可复制知识。</p>}
          </div>
        </ModalBody>
        <ModalFooter><Button variant="light" isDisabled={busy} onPress={() => setCopyOpen(false)}>取消</Button><Button color="primary" isLoading={busy} isDisabled={busy || sourceLoading || !!sourceError || !Object.values(picked).some(Boolean)} onPress={() => void copy()}>复制已选</Button></ModalFooter></ModalContent>
    </Modal>
    <AdminConfirmDialog request={confirmRequest} onClose={() => setConfirmRequest(null)} />
  </main>;
}
