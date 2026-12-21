import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useWhiteLabel } from '../../contexts/WhiteLabelContext';
import { siteIdentity } from '../../utils/siteBrand';

type NodeInfo = {
    url: string;
    weight: number;
    isPrimary: boolean;
};

type SpeedTestResult = {
    node: string;
    weight: number;
    isPrimary: boolean;
    success: boolean;
    durationMs: number;
    status: 'pending' | 'success' | 'fail';
};

const SPEEDTEST_TIMEOUT_MS = 3000;
const ticketFragment = /^#ns-ticket=([\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})$/i;
// The live speed list may include other hosts. Only our NS endpoints can receive login tickets.
const trustedNode = /^(?:https:\/\/)?(node[1-8]\.nice188\.com|node[15]\.niceaigc\.net|node1\.niceaigc\.vip)\/?$/i;

const ShareSpeedTestPage: React.FC = () => {
    const [statusText, setStatusText] = useState<string>('正在获取可用节点...');
    const [errorText, setErrorText] = useState<string>('');
    const [results, setResults] = useState<SpeedTestResult[]>([]);
    const [nodes, setNodes] = useState<NodeInfo[]>([]);
    const hasRedirectedRef = useRef<boolean>(false);
    const autoTimerRef = useRef<number | undefined>(undefined);
    const location = useLocation();
    const site = useWhiteLabel();
    const ticket = siteIdentity(site) === 'self' && ['nice188.com', 'niceaigc.net'].includes(window.location.hostname)
        ? ticketFragment.exec(location.hash)?.[1] : undefined;
    const [attempt, setAttempt] = useState(0);

    const go = React.useCallback((node: string, fallback = false) => {
        if (hasRedirectedRef.current) return;
        let destination: string;
        if (ticket) {
            const host = trustedNode.exec(node)?.[1];
            if (!host) return;
            destination = `https://${host}/service-api/chat/select-car/callback?ticket=${ticket}&isPlus=1`;
        } else {
            destination = `${toHttpsUrl(node).replace(/\/$/, '')}/${fallback ? '' : 'home'}`;
        }
        hasRedirectedRef.current = true;
        window.clearTimeout(autoTimerRef.current);
        window.location.replace(destination);
    }, [ticket]);

    useEffect(() => {
        // Keep the ticket only in this router location, not in the address bar or storage.
        if (location.hash.startsWith('#ns-ticket=')) {
            window.history.replaceState(window.history.state, '', location.pathname + location.search);
        }
        let active = true;
        hasRedirectedRef.current = false;
        setErrorText('');
        setResults([]);
        const fetchNodesAndTest = async () => {
            try {
                setStatusText('正在获取可用节点...');
                const resp = await fetch('/u/get_speedtest_url', { credentials: 'include' });
                if (!resp.ok) {
                    throw new Error(`获取节点失败: ${resp.status}`);
                }
                const data = await resp.json();
                if (!active) return;
                const available = normalizeNodes(extractRawNodes(data?.data));
                const fetchedNodes = ticket ? available.filter(node => trustedNode.test(node.url)) : available;

                if (fetchedNodes.length === 0) {
                    throw new Error('未获取到任何节点');
                }
                setNodes(fetchedNodes);

                const primaryNodes = fetchedNodes.filter((node) => node.isPrimary);
                const backupNodes = fetchedNodes.filter((node) => !node.isPrimary);
                const nodesToProbe = primaryNodes.length > 0 ? primaryNodes : fetchedNodes;

                setStatusText('正在并行测试节点速度...');

                setResults(createPendingResults(nodesToProbe));

                const runTests = async (targets: NodeInfo[]) => Promise.all(
                    targets.map((nodeInfo) =>
                        testNode(nodeInfo).then((result) => {
                            if (active) setResults(prev => prev.map(row => row.node === result.node ? result : row));
                            return result;
                        })
                    )
                );

                const primaryResults = await runTests(nodesToProbe);
                if (!active || hasRedirectedRef.current) return;
                const primarySuccessful = primaryResults.filter((result) => result.success);

                let selectionPool = primarySuccessful;

                if (primarySuccessful.length === 0 && primaryNodes.length > 0 && backupNodes.length > 0) {
                    setResults((prev) => ([
                        ...prev,
                        ...createPendingResults(backupNodes),
                    ]));

                    const backupResults = await runTests(backupNodes);
                    if (!active || hasRedirectedRef.current) return;
                    const backupSuccessful = backupResults.filter((result) => result.success);

                    if (backupSuccessful.length > 0) {
                        selectionPool = backupSuccessful;
                    }
                }

                if (selectionPool.length === 0) {
                    if (ticket) {
                        setStatusText('暂时没有可用线路');
                        setErrorText('所有节点测速失败，尚未发送登录票据。');
                    } else {
                        setStatusText('所有测速节点均不可用，正在随机尝试打开一个节点...');
                        go(fetchedNodes[Math.floor(Math.random() * fetchedNodes.length)].url, true);
                    }
                    return;
                }

                if (selectionPool.length === 1) {
                    setStatusText('正在跳转至可用节点…');
                    go(selectionPool[0].node);
                    return;
                }

                // 按 weight/latency 加权随机：weight=0 的备用节点用 1/latency，保证备用池内也能按速度选
                const scoredNodes = selectionPool.map((result) => ({
                    ...result,
                    score: Math.max(result.weight, 1) / Math.max(result.durationMs, 1)
                }));

                const totalScore = scoredNodes.reduce((sum, n) => sum + n.score, 0);
                let rand = Math.random() * totalScore;
                let pick = scoredNodes[scoredNodes.length - 1];
                for (const candidate of scoredNodes) {
                    rand -= candidate.score;
                    if (rand <= 0) { pick = candidate; break; }
                }

                setStatusText('测速完成，2秒后自动跳转至优选节点…');

                autoTimerRef.current = window.setTimeout(() => go(pick.node), 2000);
            } catch (err: unknown) {
                if (!active) return;
                setErrorText(err instanceof Error ? err.message : '测速过程发生错误');
                setStatusText('无法完成测速');
            }
        };

        fetchNodesAndTest();
        return () => {
            active = false;
            window.clearTimeout(autoTimerRef.current);
        };
    }, [attempt, go, location, ticket]);

    return (
        <div className="min-h-screen bg-white flex flex-col items-center justify-center px-4">
            <div className="w-full max-w-md">
                <div className="flex flex-col items-center text-center">
                    {!errorText && <Spinner />}
                    <h1 className="mt-4 text-xl font-semibold text-default-900">优选最佳线路中</h1>
                    <p className="mt-2 text-sm text-default-600">{statusText}</p>
                    <p className="mt-1 text-xs text-default-500">{nodes.length > 0 ? `共 ${nodes.length} 个节点` : ''}</p>
                    {errorText && (
                        <div role="alert" className="mt-3 text-red-600 text-sm">{errorText}
                            <button className="ml-2 text-blue-600 underline" onClick={() => setAttempt(n => n + 1)}>重新测速</button>
                        </div>
                    )}

                    {results.length > 0 && (
                        <div className="mt-6 w-full">
                            <ul className="divide-y divide-default-100 rounded-lg border border-default-100 overflow-hidden">
                                {results.map((r, i) => (
                                    <li key={`${r.node}`} className="flex items-center justify-between px-3 py-2 bg-white">
                                        <div className="text-left">
                                            <div className="text-sm font-medium text-default-900 truncate">{`节点${i + 1}`}</div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <div className="text-xs tabular-nums text-default-700 min-w-[88px] text-right">
                                                {r.status === 'pending'
                                                    ? '测试中…'
                                                    : (r.success ? `${(r.durationMs / 1000).toFixed(3)} 秒` : '不可用')}
                                            </div>
                                            <button
                                                className="px-2 py-1 text-xs rounded border border-default-200 hover:bg-default-50 text-blue-600 disabled:text-default-400 disabled:border-default-100"
                                                disabled={Boolean(ticket) && !r.success}
                                                onClick={() => go(r.node)}
                                                aria-label={`直达节点${i + 1}`}
                                            >
                                                直达
                                            </button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                            {!errorText && <p className="mt-3 text-xs text-default-500">测速成功后自动跳转至优选节点</p>}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

function toHttpsUrl(node: string): string {
    const hasProtocol = /^https?:\/\//i.test(node);
    const url = hasProtocol ? node : `https://${node}`;
    return url;
}

function normalizeNodes(rawNodes: unknown[]): NodeInfo[] {
    return rawNodes
        .map((item) => parseNodeInfo(item))
        .filter((item): item is NodeInfo => Boolean(item?.url));
}

function extractRawNodes(rawData: unknown): unknown[] {
    if (Array.isArray(rawData)) {
        return rawData.flatMap((item) => splitRawNodeItem(item));
    }

    return splitRawNodeItem(rawData);
}

function splitRawNodeItem(item: unknown): unknown[] {
    if (typeof item !== 'string') {
        return item == null ? [] : [item];
    }

    const trimmed = item.trim();
    if (!trimmed) {
        return [];
    }

    // 兼容后端直接返回逗号/换行拼接的节点字符串。
    return trimmed
        .split(/[\n,，]+/)
        .map((part) => part.trim())
        .filter(Boolean);
}

function parseNodeInfo(item: unknown): NodeInfo | null {
    if (typeof item === 'string') {
        return createNodeInfoFromRaw(item);
    }

    if (!item || typeof item !== 'object') {
        return null;
    }

    const record = item as Record<string, unknown>;
    const rawUrl = typeof record.url === 'string'
        ? record.url
        : (typeof record.node === 'string'
            ? record.node
            : (typeof record.host === 'string' ? record.host : ''));
    const explicitPrimary = parsePrimaryFlag(record);
    const explicitWeight = parseNodeWeight(record, explicitPrimary);

    return createNodeInfoFromRaw(rawUrl, {
        explicitWeight,
        explicitPrimary,
    });
}

function createNodeInfoFromRaw(
    rawUrl: string,
    options?: {
        explicitWeight?: number;
        explicitPrimary?: boolean;
    }
): NodeInfo | null {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
        return null;
    }

    const [urlPart, inlineWeightPart] = trimmed.split('|', 2);
    const normalizedUrl = urlPart.trim();
    if (!normalizedUrl) {
        return null;
    }

    const inlineWeight = parseNumericWeight(inlineWeightPart);
    const hasExplicitInlineWeight = typeof inlineWeight === 'number';
    const hasExplicitObjectWeight = typeof options?.explicitWeight === 'number';
    const weight = hasExplicitInlineWeight ? inlineWeight : (hasExplicitObjectWeight ? options!.explicitWeight! : 0);
    const explicitPrimary = options?.explicitPrimary;
    const isPrimary = typeof explicitPrimary === 'boolean'
        ? explicitPrimary
        : ((hasExplicitInlineWeight || hasExplicitObjectWeight) && weight > 0);

    return {
        url: normalizedUrl,
        weight,
        isPrimary,
    };
}

function parseNodeWeight(record: Record<string, unknown>, explicitPrimary?: boolean): number | undefined {
    const manualWeight = parseManualWeight(record);
    if (typeof manualWeight === 'number') {
        return manualWeight;
    }

    // 后端统一协议：显式返回 is_primary 时，weight 才作为最终权重使用。
    if (typeof explicitPrimary === 'boolean') {
        return parseNumericWeight(record.weight);
    }

    return undefined;
}

function parseManualWeight(record: Record<string, unknown>): number | undefined {
    const manualWeightKeys = [
        'manual_weight',
        'manualWeight',
        'priority_weight',
        'priorityWeight',
        'custom_weight',
        'customWeight',
    ];

    for (const key of manualWeightKeys) {
        const parsed = parseNumericWeight(record[key]);
        if (typeof parsed === 'number') {
            return parsed;
        }
    }

    return undefined;
}

function parsePrimaryFlag(record: Record<string, unknown>): boolean | undefined {
    const candidates = [record.is_primary, record.isPrimary];

    for (const value of candidates) {
        if (typeof value === 'boolean') {
            return value;
        }

        if (typeof value === 'number') {
            return value !== 0;
        }

        if (typeof value === 'string') {
            const normalized = value.trim().toLowerCase();
            if (['true', '1', 'yes'].includes(normalized)) {
                return true;
            }
            if (['false', '0', 'no'].includes(normalized)) {
                return false;
            }
        }
    }

    return undefined;
}

function parseNumericWeight(value: unknown): number | undefined {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
    }

    if (typeof value === 'string' && value.trim()) {
        const parsed = Number(value.trim());
        if (Number.isFinite(parsed)) {
            return parsed;
        }
    }

    return undefined;
}

function createPendingResults(nodes: NodeInfo[]): SpeedTestResult[] {
    return nodes.map((node) => ({
        node: node.url,
        weight: node.weight,
        isPrimary: node.isPrimary,
        success: false,
        durationMs: 0,
        status: 'pending',
    }));
}

async function testNode(nodeInfo: NodeInfo): Promise<SpeedTestResult> {
    const start = performance.now();

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), SPEEDTEST_TIMEOUT_MS);

    let success = false;
    try {
        const base = toHttpsUrl(nodeInfo.url);
        const url = `${base.replace(/\/$/, '')}/u/ping`;
        const resp = await fetch(url, {
            method: 'GET',
            signal: controller.signal,
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
            redirect: 'error',
            cache: 'no-store',
            headers: {
                'Accept': 'application/json'
            }
        });

        success = resp.status === 200;
    } catch (_) {
        success = false;
    } finally {
        clearTimeout(timeout);
    }

    const end = performance.now();
    return {
        node: nodeInfo.url,
        weight: nodeInfo.weight,
        isPrimary: nodeInfo.isPrimary,
        success,
        durationMs: end - start,
        status: success ? 'success' : 'fail'
    };
}

const Spinner: React.FC = () => (
    <div className="h-10 w-10 animate-spin rounded-full border-2 border-default-200 border-t-blue-500" aria-label="loading" />
);

export default ShareSpeedTestPage;
