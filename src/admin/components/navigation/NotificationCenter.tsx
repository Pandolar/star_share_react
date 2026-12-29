import React from 'react';
import { Bell } from 'lucide-react';
import { cn } from '../../lib/cn';
import { Popover, PopoverContent, PopoverTrigger, SimpleTooltip } from '../../ui';

export interface AdminAlertItem {
  key: string;
  title: string;
  level: string;
}

export interface AdminTaskItem {
  id: string;
  conversation_id: number;
  status: string;
  stage: string;
  actor_name?: string;
}

interface Props {
  alerts: AdminAlertItem[];
  tasks: AdminTaskItem[];
  onNavigate: (path: string) => void;
  side?: 'right' | 'bottom';
}

export const NotificationCenter: React.FC<Props> = ({
  alerts,
  tasks,
  onNavigate,
  side = 'right',
}) => {
  const count = alerts.length + tasks.length;

  return (
    <Popover>
      <SimpleTooltip content={count > 0 ? `待关注通知（${count}）` : '通知中心'} side={side}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`通知中心，${count} 条`}
            className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--a-fg-muted)] transition-colors hover:bg-[var(--a-surface-hover)] hover:text-[var(--a-fg)]"
          >
            <Bell className="h-4 w-4" />
            {count > 0 && (
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--a-danger-solid)] ring-2 ring-[var(--a-canvas)]" />
            )}
          </button>
        </PopoverTrigger>
      </SimpleTooltip>
      <PopoverContent side={side} align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b border-[var(--a-border)] px-3.5 py-2.5">
          <span className="text-xs font-semibold text-[var(--a-fg)]">通知中心</span>
          <span className="text-[11px] text-[var(--a-fg-muted)]">{count} 条待关注</span>
        </div>
        <div className="max-h-72 overflow-y-auto p-1.5">
          {count === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--a-fg-muted)]">暂无待关注通知</div>
          ) : (
            <>
              {alerts.map((a) => (
                <button
                  key={`alert-${a.key}`}
                  type="button"
                  onClick={() => onNavigate('/star-admin/overview/performance?tab=alerts')}
                  className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-[var(--a-surface-hover)]"
                >
                  <span
                    className={cn(
                      'mt-1 h-1.5 w-1.5 shrink-0 rounded-full',
                      a.level === 'error' ? 'bg-[var(--a-danger)]' : 'bg-[var(--a-warning)]',
                    )}
                  />
                  <span className="text-[var(--a-fg)]">{a.title}</span>
                </button>
              ))}
              {tasks.map((t) => (
                <button
                  key={`task-${t.id}`}
                  type="button"
                  onClick={() => onNavigate('/star-admin/service')}
                  className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-[var(--a-surface-hover)]"
                >
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--a-primary)]" />
                  <span className="text-[var(--a-fg)]">
                    AI 助手 · {t.actor_name || '管理员'} · {t.stage}
                  </span>
                </button>
              ))}
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};
