import React, { useMemo } from 'react';
import { Plus, Trash2, Wifi } from 'lucide-react';
import { FormField } from '../../../components';
import { Alert, Button, Input } from '../../../ui';

interface NodeEntry {
  url: string;
  weight: number;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

const parseNodes = (value: string): NodeEntry[] =>
  String(value || '')
    .split(/[,，\n]+/)
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((raw) => {
      const [url, weight] = raw.split('|', 2);
      const parsedWeight = Number(weight);
      return {
        url: url.trim(),
        weight: Number.isFinite(parsedWeight) ? Math.max(0, Math.trunc(parsedWeight)) : 0,
      };
    });

export const SpeedTestNodesEditor: React.FC<Props> = ({ value, onChange, disabled }) => {
  const nodes = useMemo(() => parseNodes(value), [value]);

  const emit = (next: NodeEntry[]) =>
    onChange(
      next
        .map((node) =>
          node.url.trim()
            ? node.weight > 0
              ? `${node.url.trim()}|${node.weight}`
              : node.url.trim()
            : '|0',
        )
        .join(','),
    );

  const update = (index: number, patch: Partial<NodeEntry>) =>
    emit(nodes.map((node, i) => (i === index ? { ...node, ...patch } : node)));

  return (
    <div className="space-y-3">
      <Alert tone="info" title="测速节点选择规则">
        <span className="inline-flex items-center gap-1.5">
          <Wifi className="h-3.5 w-3.5 shrink-0 text-[var(--a-primary-text)]" />
          权重大于0的是主节点，会优先并行测速并按权重/延迟选择；权重为0的是备用节点，仅在所有主节点不可用时测速。
        </span>
      </Alert>

      {nodes.map((node, index) => (
        <div
          key={index}
          className="grid items-start gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface-subtle)] p-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto]"
        >
          <FormField
            label={`节点 ${index + 1}`}
            error={!node.url.trim() ? '节点地址不能为空' : undefined}
            hint="可填写域名或 http(s) URL，测速请求会访问 /u/ping"
          >
            <Input
              placeholder="例如 node.example.com"
              value={node.url}
              onChange={(e) => update(index, { url: e.target.value })}
              disabled={disabled}
            />
          </FormField>
          <FormField label="主节点权重" hint={node.weight > 0 ? '主节点' : '备用节点'}>
            <Input
              type="number"
              min={0}
              step={1}
              value={node.weight}
              onChange={(e) => {
                const num = Number(e.target.value);
                update(index, { weight: Math.max(0, Math.trunc(Number.isFinite(num) ? num : 0)) });
              }}
              disabled={disabled}
            />
          </FormField>
          <div className="pt-5">
            <Button
              size="iconSm"
              variant="ghost"
              aria-label={`删除节点 ${index + 1}`}
              onClick={() => emit(nodes.filter((_, i) => i !== index))}
              disabled={disabled}
              className="text-[var(--a-danger)] hover:bg-[var(--a-danger-soft)] hover:text-[var(--a-danger)]"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ))}

      {nodes.length === 0 && (
        <Alert tone="warning" title="尚未配置测速节点">
          未配置时用户测速页面无法选择访问节点。
        </Alert>
      )}

      <Button
        size="sm"
        variant="secondary"
        onClick={() => emit([...nodes, { url: '', weight: 0 }])}
        disabled={disabled}
      >
        <Plus className="h-3.5 w-3.5" />
        新增节点
      </Button>
    </div>
  );
};
