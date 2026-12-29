import React, { useMemo, useState } from 'react';
import { Highlight, themes, type Language, type PrismTheme } from 'prism-react-renderer';
import { Check, Copy, FileCode2 } from 'lucide-react';
import { cn } from '../lib/cn';
import { useAdminUIStore } from '../stores/useAdminUIStore';
import { adminToast } from './toaster';

const LANGUAGE_LABELS: Record<string, string> = {
  html: 'HTML',
  markup: 'HTML',
  xml: 'XML',
  js: 'JavaScript',
  javascript: 'JavaScript',
  ts: 'TypeScript',
  typescript: 'TypeScript',
  tsx: 'TSX',
  jsx: 'JSX',
  json: 'JSON',
  python: 'Python',
  py: 'Python',
  bash: 'Shell',
  sh: 'Shell',
  shell: 'Shell',
  css: 'CSS',
  sql: 'SQL',
};

const normalizeLanguage = (lang?: string): Language => {
  const key = (lang || 'markup').toLowerCase();
  if (key === 'html') return 'markup';
  if (key === 'js') return 'javascript';
  if (key === 'ts') return 'typescript';
  if (key === 'py') return 'python';
  if (key === 'sh' || key === 'shell') return 'bash';
  return key as Language;
};

/** Neutral charcoal dark Prism theme (zero blue tint) calibrated for Veynode dark surfaces. */
const adminDarkPrismTheme: PrismTheme = {
  ...themes.vsDark,
  plain: {
    color: '#e4e4e7',
    backgroundColor: '#141417',
  },
};

const adminLightPrismTheme: PrismTheme = {
  ...themes.github,
  plain: {
    color: '#18181b',
    backgroundColor: '#f8f8fa',
  },
};

export interface CodeBlockProps {
  code: string;
  language?: string;
  title?: string;
  showLineNumbers?: boolean;
  copyable?: boolean;
  maxHeight?: string;
  extraActions?: React.ReactNode;
  className?: string;
}

/**
 * Unified syntax-highlighted CodeBlock for Star Share Admin.
 * Powered by prism-react-renderer, automatically synced with Admin dark/light theme via Zustand,
 * with language header, optional line numbers, and one-click clipboard copy.
 */
export const CodeBlock: React.FC<CodeBlockProps> = ({
  code,
  language = 'markup',
  title,
  showLineNumbers = true,
  copyable = true,
  maxHeight,
  extraActions,
  className,
}) => {
  const dark = useAdminUIStore((state) => state.dark);
  const [copied, setCopied] = useState(false);

  const prismLang = useMemo(() => normalizeLanguage(language), [language]);
  const displayLang = LANGUAGE_LABELS[language.toLowerCase()] || language.toUpperCase();
  const trimmedCode = useMemo(() => code.replace(/\n$/, ''), [code]);

  const handleCopy = async () => {
    if (!navigator.clipboard) {
      adminToast.error('当前浏览器环境无法复制，请使用安全连接后重试');
      return;
    }
    try {
      await navigator.clipboard.writeText(trimmedCode);
      setCopied(true);
      adminToast.success('已复制代码');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      adminToast.error('复制失败，请手动选择复制');
    }
  };

  return (
    <div
      className={cn(
        'overflow-hidden rounded-lg border border-[var(--a-border,var(--admin-border))] bg-[var(--a-surface-subtle,var(--admin-surface-2))]',
        className,
      )}
    >
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--a-border,var(--admin-border))] bg-[var(--a-surface-subtle,var(--admin-surface-2))] px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[var(--a-fg-subtle,var(--admin-muted))]" />
          <span className="truncate text-[11.5px] font-medium text-[var(--a-fg-muted,var(--admin-muted))]">
            {title || displayLang}
          </span>
          {title && (
            <span className="rounded bg-[var(--a-surface-hover,rgba(128,128,128,0.12))] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-[var(--a-fg-subtle,var(--admin-muted))]">
              {displayLang}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {extraActions}
          {copyable && (
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11.5px] font-medium text-[var(--a-fg-muted,var(--admin-muted))] transition-colors hover:bg-[var(--a-surface-hover,rgba(128,128,128,0.12))] hover:text-[var(--a-fg,var(--admin-text))]"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--a-success,var(--admin-good))]" />
                  <span className="text-[var(--a-success,var(--admin-good))]">已复制</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>复制</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Highlighted Code Stage */}
      <Highlight
        theme={dark ? adminDarkPrismTheme : adminLightPrismTheme}
        code={trimmedCode}
        language={prismLang}
      >
        {({ className: hlClass, style, tokens, getLineProps, getTokenProps }) => (
          <pre
            className={cn(
              hlClass,
              'm-0 overflow-auto p-3.5 font-mono text-[12.5px] leading-[1.65] tabular-nums',
            )}
            style={{
              ...style,
              ...(maxHeight ? { maxHeight } : undefined),
            }}
          >
            {tokens.map((line, lineIndex) => {
              const { key: _lineKey, ...lineProps } = getLineProps({ line });
              void _lineKey;
              return (
                <div
                  key={lineIndex}
                  {...lineProps}
                  className={cn(lineProps.className, 'table-row')}
                >
                  {showLineNumbers && (
                    <span
                      aria-hidden="true"
                      className="table-cell select-none pr-4 text-right text-[11px] opacity-40"
                    >
                      {lineIndex + 1}
                    </span>
                  )}
                  <span className="table-cell whitespace-pre">
                    {line.map((token, tokenIndex) => {
                      const { key: _tokenKey, ...tokenProps } = getTokenProps({ token });
                      void _tokenKey;
                      return <span key={tokenIndex} {...tokenProps} />;
                    })}
                  </span>
                </div>
              );
            })}
          </pre>
        )}
      </Highlight>
    </div>
  );
};
